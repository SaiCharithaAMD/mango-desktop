package backend

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

const maxResults = 100

var forbiddenPipelineStages = map[string]bool{
	"$out":        true,
	"$merge":      true,
	"$indexStats": true,
	"$collStats":  true,
}

// ExecuteMongoQuery runs a find, countDocuments, or distinct operation.
func ExecuteMongoQuery(db *mongo.Database, plan QueryPlan) (ToolResult, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	col := db.Collection(plan.Collection)

	switch plan.Operation {
	case "find":
		return execFind(ctx, col, plan)
	case "countDocuments":
		return execCount(ctx, col, plan)
	case "distinct":
		return execDistinct(ctx, col, plan)
	default:
		return ToolResult{}, fmt.Errorf("unknown query operation: %s", plan.Operation)
	}
}

func execFind(ctx context.Context, col *mongo.Collection, plan QueryPlan) (ToolResult, error) {
	filter := bsonFromMap(plan.Filter)
	findOpts := options.Find()
	if len(plan.Projection) > 0 {
		findOpts.SetProjection(bsonFromMap(plan.Projection))
	}
	if len(plan.Sort) > 0 {
		findOpts.SetSort(sanitizeSort(plan.Sort))
	}
	limit := plan.Limit
	if limit <= 0 || limit > maxResults {
		limit = maxResults
	}
	findOpts.SetLimit(limit)

	cursor, err := col.Find(ctx, filter, findOpts)
	if err != nil {
		return ToolResult{}, err
	}
	defer cursor.Close(ctx)

	var rows []map[string]interface{}
	for cursor.Next(ctx) {
		var doc map[string]interface{}
		if err := cursor.Decode(&doc); err == nil {
			sanitizeDoc(doc)
			rows = append(rows, doc)
		}
	}
	return ToolResult{
		Operation:  "find",
		Collection: plan.Collection,
		Plan:       plan,
		Rows:       rows,
		TotalRows:  len(rows),
	}, cursor.Err()
}

func execCount(ctx context.Context, col *mongo.Collection, plan QueryPlan) (ToolResult, error) {
	filter := bsonFromMap(plan.Filter)
	n, err := col.CountDocuments(ctx, filter)
	if err != nil {
		return ToolResult{}, err
	}
	return ToolResult{
		Operation:  "countDocuments",
		Collection: plan.Collection,
		Plan:       plan,
		Count:      &n,
		TotalRows:  1,
	}, nil
}

func execDistinct(ctx context.Context, col *mongo.Collection, plan QueryPlan) (ToolResult, error) {
	if plan.Field == "" {
		return ToolResult{}, fmt.Errorf("distinct requires a field name")
	}
	filter := bsonFromMap(plan.Filter)
	vals, err := col.Distinct(ctx, plan.Field, filter)
	if err != nil {
		return ToolResult{}, err
	}

	// Convert values to strings for JSON-safety
	strVals := make([]interface{}, len(vals))
	for i, v := range vals {
		strVals[i] = fmt.Sprintf("%v", v)
	}

	return ToolResult{
		Operation:  "distinct",
		Collection: plan.Collection,
		Plan:       plan,
		Values:     strVals,
		TotalRows:  len(vals),
	}, nil
}

// ExecuteMongoAggregate runs an aggregation pipeline.
func ExecuteMongoAggregate(db *mongo.Database, plan QueryPlan) (ToolResult, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	if err := validatePipeline(plan.Pipeline); err != nil {
		return ToolResult{}, err
	}

	col := db.Collection(plan.Collection)
	pipeline := bsonPipeline(plan.Pipeline)

	cursor, err := col.Aggregate(ctx, pipeline)
	if err != nil {
		return ToolResult{}, err
	}
	defer cursor.Close(ctx)

	var rows []map[string]interface{}
	for cursor.Next(ctx) {
		var doc map[string]interface{}
		if err := cursor.Decode(&doc); err == nil {
			sanitizeDoc(doc)
			rows = append(rows, doc)
			if len(rows) >= maxResults {
				break
			}
		}
	}
	return ToolResult{
		Operation:  "aggregate",
		Collection: plan.Collection,
		Plan:       plan,
		Rows:       rows,
		TotalRows:  len(rows),
	}, cursor.Err()
}

func validatePipeline(pipeline []interface{}) error {
	for _, stage := range pipeline {
		if m, ok := stage.(map[string]interface{}); ok {
			for k := range m {
				if forbiddenPipelineStages[k] {
					return fmt.Errorf("pipeline stage %s is not allowed (read-only mode)", k)
				}
			}
		}
	}
	return nil
}

// AutoCorrectZeroResult tries to fix a plan that returned 0 results.
// Returns the corrected plan, a note about what was changed, and any error.
func AutoCorrectZeroResult(db *mongo.Database, plan QueryPlan, sessionID string) (QueryPlan, string, error) {
	// Try widening: remove the most restrictive filter condition
	if len(plan.Filter) > 1 {
		// Drop conditions one by one, try each
		for key := range plan.Filter {
			relaxed := copyMap(plan.Filter)
			delete(relaxed, key)
			relaxedPlan := plan
			relaxedPlan.Filter = relaxed

			result, err := ExecuteMongoQuery(db, relaxedPlan)
			if err == nil && result.TotalRows > 0 {
				note := fmt.Sprintf("Removed filter on '%s' to find related results", key)
				return relaxedPlan, note, nil
			}
		}
	}

	// Try removing all filters
	if len(plan.Filter) > 0 {
		openPlan := plan
		openPlan.Filter = nil
		openPlan.Limit = 5
		result, err := ExecuteMongoQuery(db, openPlan)
		if err == nil && result.TotalRows > 0 {
			return openPlan, "Removed all filters to show sample documents", nil
		}
	}

	return plan, "", nil
}

// ─── helpers ────────────────────────────────────────────────────────────────

func bsonFromMap(m map[string]interface{}) bson.D {
	if m == nil {
		return bson.D{}
	}
	// Round-trip through JSON to handle nested maps properly
	data, err := json.Marshal(m)
	if err != nil {
		return bson.D{}
	}
	var doc bson.D
	if err := bson.UnmarshalExtJSON(data, true, &doc); err != nil {
		// Fallback: convert map directly
		var d bson.D
		for k, v := range m {
			d = append(d, bson.E{Key: k, Value: v})
		}
		return d
	}
	return doc
}

func bsonPipeline(pipeline []interface{}) bson.A {
	var result bson.A
	for _, stage := range pipeline {
		data, _ := json.Marshal(stage)
		var doc bson.D
		if err := bson.UnmarshalExtJSON(data, true, &doc); err == nil {
			result = append(result, doc)
		} else {
			result = append(result, stage)
		}
	}
	return result
}

func sanitizeSort(sort map[string]interface{}) bson.D {
	var d bson.D
	for k, v := range sort {
		var dir int
		switch val := v.(type) {
		case int:
			dir = val
		case int64:
			dir = int(val)
		case float64:
			dir = int(val)
		case string:
			if strings.HasPrefix(strings.ToLower(val), "desc") || val == "-1" {
				dir = -1
			} else {
				dir = 1
			}
		default:
			dir = 1
		}
		if dir != -1 {
			dir = 1
		}
		d = append(d, bson.E{Key: k, Value: dir})
	}
	return d
}

func copyMap(m map[string]interface{}) map[string]interface{} {
	out := make(map[string]interface{}, len(m))
	for k, v := range m {
		out[k] = v
	}
	return out
}
