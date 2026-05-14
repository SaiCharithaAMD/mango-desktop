package backend

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"

	openai "github.com/sashabaranov/go-openai"
	"go.mongodb.org/mongo-driver/mongo"
)

// apimTransport injects the Ocp-Apim-Subscription-Key header required by
// Azure API Management gateways, and logs error responses so we can diagnose 4xx issues.
type apimTransport struct {
	base   http.RoundTripper
	apiKey string
}

func (t *apimTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	req = req.Clone(req.Context())
	req.Header.Set("Ocp-Apim-Subscription-Key", t.apiKey)

	resp, err := t.base.RoundTrip(req)
	if err != nil {
		return nil, err
	}

	// Log the raw body for any 4xx/5xx so we can see what the server actually says.
	if resp.StatusCode >= 400 {
		body, readErr := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if readErr == nil {
			log.Printf("[LLM] %s %s → %d: %s", req.Method, req.URL.Path, resp.StatusCode, string(body))
			// Restore the body so go-openai can parse it too
			resp.Body = io.NopCloser(bytes.NewReader(body))
		}
	}
	return resp, nil
}

const maxIterations = 12

const systemPromptTemplate = `You are an expert MongoDB query assistant. You help users explore and query MongoDB databases using natural language.

Available collections: %s

%s

## Your capabilities
You have two tools:
- MongoQuery: for find, countDocuments, and distinct operations
- MongoAggregate: for complex aggregation pipelines ($group, $match, $sort, $project, etc.)

## Query guidelines
- Always use the exact field names shown in the schema above
- For text searches, use $regex with $options: "i" for case-insensitive matching
- Prefer countDocuments for "how many" questions
- Use aggregate with $group for grouping, averages, sums
- Use distinct to find unique values for a field
- Limit results to 20 for browsing, more only when explicitly needed
- NEVER use $out, $merge, $indexStats, $collStats (read-only mode)

## When data is NOT found — follow this exact pattern:
1. If a query returns 0 results, try relaxing filters (remove one condition at a time)
2. Try searching in a different collection
3. Report what data IS available in related collections
4. Never say "no data exists" without first exploring alternatives
5. Offer specific alternative queries the user could try

## Response format
- Be concise and direct
- Use markdown formatting: **bold** for important values, tables for row data
- For counts, state the number prominently
- For lists of data, use a brief summary then offer to show more details
- Always explain what query you ran and why

%s`

// collectionContext builds the final line of the system prompt describing scope.
func collectionContext(selectedCollection, dbName string) string {
	if selectedCollection == "" {
		return fmt.Sprintf(
			`The user wants to explore the ENTIRE database "%s". `+
				`You may query ANY collection listed above. `+
				`Identify which collections are relevant to the question from the schema, `+
				`then query them to build a complete answer. `+
				`Start by querying the most likely collection first, then cross-reference others as needed.`,
			dbName,
		)
	}
	return fmt.Sprintf(
		`The user has selected collection: "%s" in database "%s". `+
			`Focus queries on that collection unless the question clearly spans other collections.`,
		selectedCollection, dbName,
	)
}

var mongoQueryTool = openai.Tool{
	Type: openai.ToolTypeFunction,
	Function: &openai.FunctionDefinition{
		Name:        "MongoQuery",
		Description: "Run a MongoDB find, countDocuments, or distinct query on a collection",
		Parameters: json.RawMessage(`{
			"type": "object",
			"properties": {
				"operation": {
					"type": "string",
					"enum": ["find", "countDocuments", "distinct"],
					"description": "The type of query to run"
				},
				"collection": {
					"type": "string",
					"description": "The collection name to query"
				},
				"filter": {
					"type": "object",
					"description": "MongoDB query filter (same syntax as db.collection.find(filter))"
				},
				"projection": {
					"type": "object",
					"description": "Fields to include/exclude (for find only)"
				},
				"sort": {
					"type": "object",
					"description": "Sort specification, e.g. {\"field\": -1}"
				},
				"limit": {
					"type": "integer",
					"description": "Max number of documents to return (default 20, max 100)"
				},
				"field": {
					"type": "string",
					"description": "Field name for distinct operation"
				}
			},
			"required": ["operation", "collection"]
		}`),
	},
}

var mongoAggregateTool = openai.Tool{
	Type: openai.ToolTypeFunction,
	Function: &openai.FunctionDefinition{
		Name:        "MongoAggregate",
		Description: "Run a MongoDB aggregation pipeline on a collection",
		Parameters: json.RawMessage(`{
			"type": "object",
			"properties": {
				"collection": {
					"type": "string",
					"description": "The collection name to aggregate"
				},
				"pipeline": {
					"type": "array",
					"description": "Array of aggregation pipeline stages",
					"items": {"type": "object"}
				}
			},
			"required": ["collection", "pipeline"]
		}`),
	},
}

// RunAgentLoop runs the LLM tool-calling loop, emitting events for each step.
// emit is called with (eventType, payload) for streaming to the frontend.
func RunAgentLoop(
	ctx context.Context,
	cfg *LLMConfig,
	userMessage string,
	collections []string,
	schemaCtx string,
	db *mongo.Database,
	selectedCollection string,
	sessionID string,
	emit func(string, interface{}),
) error {
	oaiCfg := openai.DefaultConfig(cfg.APIKey)
	if cfg.BaseURL != "" {
		oaiCfg.BaseURL = cfg.BaseURL
	}
	// Inject Ocp-Apim-Subscription-Key for Azure APIM gateways.
	// This is a no-op for standard OpenAI endpoints.
	oaiCfg.HTTPClient = &http.Client{
		Transport: &apimTransport{
			base:   http.DefaultTransport,
			apiKey: cfg.APIKey,
		},
	}
	client := openai.NewClientWithConfig(oaiCfg)

	model := cfg.Model
	if model == "" {
		model = "claude-3-5-sonnet-20241022"
	}

	dbName := db.Name()
	sysPrompt := fmt.Sprintf(systemPromptTemplate,
		strings.Join(collections, ", "),
		schemaCtx,
		collectionContext(selectedCollection, dbName),
	)

	messages := []openai.ChatCompletionMessage{
		{Role: openai.ChatMessageRoleSystem, Content: sysPrompt},
		{Role: openai.ChatMessageRoleUser, Content: userMessage},
	}

	tools := []openai.Tool{mongoQueryTool, mongoAggregateTool}

	var lastResult *ToolResult
	var correctionNote string

	for i := 0; i < maxIterations; i++ {
		req := openai.ChatCompletionRequest{
			Model:    model,
			Messages: messages,
			Tools:    tools,
			MaxTokens: 2048,
		}

		resp, err := client.CreateChatCompletion(ctx, req)
		if err != nil {
			return fmt.Errorf("LLM error: %s", formatLLMError(err))
		}

		if len(resp.Choices) == 0 {
			return fmt.Errorf("LLM returned no choices")
		}

		choice := resp.Choices[0]
		assistantMsg := choice.Message
		messages = append(messages, assistantMsg)

		// If no tool calls, we have the final answer
		if len(assistantMsg.ToolCalls) == 0 {
			answer := assistantMsg.Content
			emit("answer", map[string]interface{}{
				"text": answer,
			})
			emit("done", map[string]interface{}{
				"sessionId":      sessionID,
				"lastPlan":       planFromResult(lastResult),
				"lastResult":     lastResult,
				"correctionNote": correctionNote,
			})
			return nil
		}

		// Execute each tool call
		for _, toolCall := range assistantMsg.ToolCalls {
			result, note, err := dispatchTool(ctx, db, toolCall, sessionID, emit)
			if err != nil {
				// Emit error result and continue so the LLM can recover
				errMsg := err.Error()
				emit("tool_result", map[string]interface{}{
					"tool":  toolCall.Function.Name,
					"error": errMsg,
					"rows":  0,
				})
				messages = append(messages, openai.ChatCompletionMessage{
					Role:       openai.ChatMessageRoleTool,
					Content:    fmt.Sprintf(`{"error": %q}`, errMsg),
					ToolCallID: toolCall.ID,
				})
				continue
			}

			if note != "" {
				correctionNote = note
			}
			lastResult = result

			// Serialize result for the LLM
			resultJSON, _ := json.Marshal(result)
			messages = append(messages, openai.ChatCompletionMessage{
				Role:       openai.ChatMessageRoleTool,
				Content:    string(resultJSON),
				ToolCallID: toolCall.ID,
			})
		}
	}

	return fmt.Errorf("agent loop exceeded %d iterations without a final answer", maxIterations)
}

func dispatchTool(
	ctx context.Context,
	db *mongo.Database,
	toolCall openai.ToolCall,
	sessionID string,
	emit func(string, interface{}),
) (*ToolResult, string, error) {
	name := toolCall.Function.Name
	argsJSON := toolCall.Function.Arguments

	switch name {
	case "MongoQuery":
		var plan QueryPlan
		if err := json.Unmarshal([]byte(argsJSON), &plan); err != nil {
			return nil, "", fmt.Errorf("parse MongoQuery args: %w", err)
		}

		emit("tool_start", map[string]interface{}{
			"tool":       name,
			"collection": plan.Collection,
			"operation":  plan.Operation,
			"filter":     plan.Filter,
		})

		result, err := ExecuteMongoQuery(db, plan)
		if err != nil {
			return nil, "", err
		}

		correctionNote := ""
		if result.TotalRows == 0 {
			// Try auto-correction
			correctedPlan, note, corrErr := AutoCorrectZeroResult(db, plan, sessionID)
			if corrErr == nil && note != "" {
				correctedResult, _ := ExecuteMongoQuery(db, correctedPlan)
				if correctedResult.TotalRows > 0 {
					result = correctedResult
					correctionNote = note
				}
			}

			// If still 0, append data gap explanation to result
			if result.TotalRows == 0 {
				gap := ExplainDataGap(db, "")
				result.Error = gap
			}
		}

		scratchFile := ""
		if len(result.Rows) > 20 {
			scratchFile, _ = WriteScratchpadFile(sessionID, name, result.Rows)
			result.ScratchpadFile = scratchFile
			result.Rows = result.Rows[:20]
		}

		emit("tool_result", map[string]interface{}{
			"tool":           name,
			"collection":     plan.Collection,
			"operation":      plan.Operation,
			"rows":           result.TotalRows,
			"scratchpadFile": scratchFile,
			"correctionNote": correctionNote,
		})

		return &result, correctionNote, nil

	case "MongoAggregate":
		var plan QueryPlan
		if err := json.Unmarshal([]byte(argsJSON), &plan); err != nil {
			return nil, "", fmt.Errorf("parse MongoAggregate args: %w", err)
		}

		emit("tool_start", map[string]interface{}{
			"tool":       name,
			"collection": plan.Collection,
			"operation":  "aggregate",
			"stages":     len(plan.Pipeline),
		})

		result, err := ExecuteMongoAggregate(db, plan)
		if err != nil {
			return nil, "", err
		}

		scratchFile := ""
		if len(result.Rows) > 20 {
			scratchFile, _ = WriteScratchpadFile(sessionID, name, result.Rows)
			result.ScratchpadFile = scratchFile
			result.Rows = result.Rows[:20]
		}

		emit("tool_result", map[string]interface{}{
			"tool":           name,
			"collection":     plan.Collection,
			"operation":      "aggregate",
			"rows":           result.TotalRows,
			"scratchpadFile": scratchFile,
		})

		return &result, "", nil

	default:
		return nil, "", fmt.Errorf("unknown tool: %s", name)
	}
}

func planFromResult(r *ToolResult) *QueryPlan {
	if r == nil {
		return nil
	}
	p := r.Plan
	return &p
}

// formatLLMError extracts a clean message from openai.APIError, avoiding
// the %!s(<nil>) formatting artifact when the Message field is nil/any.
func formatLLMError(err error) string {
	var apiErr *openai.APIError
	if errors.As(err, &apiErr) {
		msg := fmt.Sprintf("%v", apiErr.Message) // use %v to safely format any type
		if msg == "" || msg == "<nil>" {
			return fmt.Sprintf("HTTP %d — check model name and API key in Settings", apiErr.HTTPStatusCode)
		}
		return fmt.Sprintf("HTTP %d: %s", apiErr.HTTPStatusCode, msg)
	}
	// Strip the raw %!s(<nil>) artifact if it slips through
	raw := err.Error()
	raw = strings.ReplaceAll(raw, "%!s(<nil>)", "(empty)")
	return raw
}
