package backend

import "go.mongodb.org/mongo-driver/mongo"

type ConnectionState struct {
	Client *mongo.Client
	URI    string
	DBName string
}

type LLMConfig struct {
	APIKey  string
	BaseURL string
	Model   string
}

type QueryPlan struct {
	Operation  string                 `json:"operation"`
	Collection string                 `json:"collection"`
	Filter     map[string]interface{} `json:"filter,omitempty"`
	Projection map[string]interface{} `json:"projection,omitempty"`
	Sort       map[string]interface{} `json:"sort,omitempty"`
	Limit      int64                  `json:"limit,omitempty"`
	Field      string                 `json:"field,omitempty"`   // for distinct
	Pipeline   []interface{}          `json:"pipeline,omitempty"` // for aggregate
}

type ToolResult struct {
	Operation      string                   `json:"operation"`
	Collection     string                   `json:"collection"`
	Plan           QueryPlan                `json:"plan"`
	Rows           []map[string]interface{} `json:"rows,omitempty"`
	Count          *int64                   `json:"count,omitempty"`
	Values         []interface{}            `json:"values,omitempty"` // for distinct
	Error          string                   `json:"error,omitempty"`
	CorrectionNote string                   `json:"correctionNote,omitempty"`
	ScratchpadFile string                   `json:"scratchpadFile,omitempty"`
	SessionID      string                   `json:"sessionId,omitempty"`
	TotalRows      int                      `json:"totalRows,omitempty"`
}

type AgentResult struct {
	Answer     string     `json:"answer"`
	LastPlan   *QueryPlan `json:"lastPlan,omitempty"`
	LastResult *ToolResult `json:"lastResult,omitempty"`
	SessionID  string     `json:"sessionId"`
}
