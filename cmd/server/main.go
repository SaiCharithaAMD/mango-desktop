// Standalone HTTP+SSE backend server for nl-mongo-agent-desktop.
// Run this independently so the desktop window stays open if the backend crashes.
// Usage: go run ./cmd/server [-port 8787]
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"sync"

	"nl-mongo-agent-desktop/backend"

	"github.com/google/uuid"
	"go.mongodb.org/mongo-driver/mongo"
)

// ─── server state ────────────────────────────────────────────────────────────

type server struct {
	connections map[string]*backend.ConnectionState
	llmSettings map[string]*backend.LLMConfig
	mu          sync.RWMutex
}

func newServer() *server {
	return &server{
		connections: make(map[string]*backend.ConnectionState),
		llmSettings: make(map[string]*backend.LLMConfig),
	}
}

func (s *server) getState(connID string) (*backend.ConnectionState, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	st, ok := s.connections[connID]
	if !ok {
		return nil, fmt.Errorf("connection not found: %s", connID)
	}
	return st, nil
}

func (s *server) getDB(connID, dbName string) (*mongo.Database, error) {
	st, err := s.getState(connID)
	if err != nil {
		return nil, err
	}
	return st.Client.Database(dbName), nil
}

// ─── helpers ─────────────────────────────────────────────────────────────────

func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func parseBody(r *http.Request, dst interface{}) error {
	defer r.Body.Close()
	return json.NewDecoder(r.Body).Decode(dst)
}

func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// ─── handlers ────────────────────────────────────────────────────────────────

// POST /connect  {"uri": "mongodb://...", "dbName": "optional"}
func (s *server) handleConnect(w http.ResponseWriter, r *http.Request) {
	var body struct {
		URI    string `json:"uri"`
		DBName string `json:"dbName"`
	}
	if err := parseBody(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid JSON: "+err.Error())
		return
	}
	client, resolvedDB, err := backend.ConnectMongo(body.URI, body.DBName)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	dbs, err := backend.ListDatabases(client)
	if err != nil {
		_ = client.Disconnect(context.Background())
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	connID := uuid.New().String()
	s.mu.Lock()
	s.connections[connID] = &backend.ConnectionState{Client: client, URI: body.URI, DBName: resolvedDB}
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"connectionId": connID,
		"dbName":       resolvedDB,
		"databases":    dbs,
	})
}

// DELETE /disconnect?connectionId=...
func (s *server) handleDisconnect(w http.ResponseWriter, r *http.Request) {
	connID := r.URL.Query().Get("connectionId")
	s.mu.Lock()
	if st, ok := s.connections[connID]; ok {
		_ = st.Client.Disconnect(context.Background())
		delete(s.connections, connID)
		delete(s.llmSettings, connID)
	}
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]string{"status": "disconnected"})
}

// GET /databases?connectionId=...
func (s *server) handleDatabases(w http.ResponseWriter, r *http.Request) {
	st, err := s.getState(r.URL.Query().Get("connectionId"))
	if err != nil {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	dbs, err := backend.ListDatabases(st.Client)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, dbs)
}

// GET /collections?connectionId=...&dbName=...
func (s *server) handleCollections(w http.ResponseWriter, r *http.Request) {
	db, err := s.getDB(r.URL.Query().Get("connectionId"), r.URL.Query().Get("dbName"))
	if err != nil {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	cols, err := backend.ListCollections(db)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, cols)
}

// GET /schema-fields?connectionId=...&dbName=...&collection=...
func (s *server) handleSchemaFields(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	db, err := s.getDB(q.Get("connectionId"), q.Get("dbName"))
	if err != nil {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	fields, err := backend.GetSchemaFields(db, q.Get("collection"), 20)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, fields)
}

// GET /sample-docs?connectionId=...&dbName=...&collection=...
func (s *server) handleSampleDocs(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	db, err := s.getDB(q.Get("connectionId"), q.Get("dbName"))
	if err != nil {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	docs, err := backend.SampleDocuments(db, q.Get("collection"), 5)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, docs)
}

// POST /settings  {"connectionId":"...","apiKey":"...","baseUrl":"...","model":"..."}
func (s *server) handleSettings(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ConnectionID string `json:"connectionId"`
		APIKey       string `json:"apiKey"`
		BaseURL      string `json:"baseUrl"`
		Model        string `json:"model"`
	}
	if err := parseBody(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	s.mu.Lock()
	s.llmSettings[body.ConnectionID] = &backend.LLMConfig{
		APIKey:  body.APIKey,
		BaseURL: body.BaseURL,
		Model:   body.Model,
	}
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]string{"status": "saved"})
}

// GET /chat/stream?connectionId=...&dbName=...&collection=...&message=...&sessionId=...
// Streams Server-Sent Events: data: {"type":"tool_start","data":{...}}\n\n
func (s *server) handleChatStream(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	connID := q.Get("connectionId")
	dbName := q.Get("dbName")
	collection := q.Get("collection")
	message := q.Get("message")
	sessionID := q.Get("sessionId")
	if sessionID == "" {
		sessionID = uuid.New().String()
	}

	st, err := s.getState(connID)
	if err != nil {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}

	s.mu.RLock()
	cfg := s.llmSettings[connID]
	s.mu.RUnlock()

	if cfg == nil {
		writeErr(w, http.StatusBadRequest, "LLM settings not configured — POST /settings first")
		return
	}

	// SSE headers
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Session-ID", sessionID)

	flusher, ok := w.(http.Flusher)
	if !ok {
		writeErr(w, http.StatusInternalServerError, "streaming not supported")
		return
	}

	sendEvent := func(v interface{}) {
		data, _ := json.Marshal(v)
		fmt.Fprintf(w, "data: %s\n\n", data)
		flusher.Flush()
	}

	db := st.Client.Database(dbName)
	cols, _ := backend.ListCollections(db)
	schemaCtx := backend.BuildSchemaContext(db, cols)

	emit := func(eventType string, payload interface{}) {
		sendEvent(map[string]interface{}{"type": eventType, "data": payload})
	}

	defer func() {
		if rec := recover(); rec != nil {
			emit("error", map[string]interface{}{
				"message":   fmt.Sprintf("internal error: %v", rec),
				"sessionId": sessionID,
			})
		}
	}()

	if err := backend.RunAgentLoop(r.Context(), cfg, message, cols, schemaCtx,
		db, collection, sessionID, emit); err != nil {
		emit("error", map[string]interface{}{"message": err.Error(), "sessionId": sessionID})
	}
}

// GET /ping?connectionId=...
func (s *server) handlePing(w http.ResponseWriter, r *http.Request) {
	st, err := s.getState(r.URL.Query().Get("connectionId"))
	if err != nil {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	if err := st.Client.Ping(r.Context(), nil); err != nil {
		writeErr(w, http.StatusServiceUnavailable, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// GET /health
func handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// ─── scratchpad ──────────────────────────────────────────────────────────────

// GET /scratchpad/sessions
func (s *server) handleScratchpadSessions(w http.ResponseWriter, r *http.Request) {
	sessions, err := backend.ListScratchpadSessions()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, sessions)
}

// GET /scratchpad/files?sessionId=...
func (s *server) handleScratchpadFiles(w http.ResponseWriter, r *http.Request) {
	files, err := backend.ListScratchpadFiles(r.URL.Query().Get("sessionId"))
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, files)
}

// GET /scratchpad/read?sessionId=...&filename=...
func (s *server) handleScratchpadRead(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	data, err := backend.ReadScratchpadFile(q.Get("sessionId"), q.Get("filename"))
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, data)
}

// ─── main ────────────────────────────────────────────────────────────────────

func main() {
	port := flag.Int("port", 8787, "HTTP port to listen on")
	flag.Parse()

	srv := newServer()

	mux := http.NewServeMux()
	mux.HandleFunc("/health", handleHealth)
	mux.HandleFunc("/connect", srv.handleConnect)
	mux.HandleFunc("/disconnect", srv.handleDisconnect)
	mux.HandleFunc("/databases", srv.handleDatabases)
	mux.HandleFunc("/collections", srv.handleCollections)
	mux.HandleFunc("/schema-fields", srv.handleSchemaFields)
	mux.HandleFunc("/sample-docs", srv.handleSampleDocs)
	mux.HandleFunc("/settings", srv.handleSettings)
	mux.HandleFunc("/chat/stream", srv.handleChatStream)
	mux.HandleFunc("/ping", srv.handlePing)
	mux.HandleFunc("/scratchpad/sessions", srv.handleScratchpadSessions)
	mux.HandleFunc("/scratchpad/files", srv.handleScratchpadFiles)
	mux.HandleFunc("/scratchpad/read", srv.handleScratchpadRead)

	addr := fmt.Sprintf(":%d", *port)
	log.Printf("[server] listening on http://localhost%s", addr)
	if err := http.ListenAndServe(addr, cors(mux)); err != nil {
		log.Fatalf("[server] fatal: %v", err)
	}
}
