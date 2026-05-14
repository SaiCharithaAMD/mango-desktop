# Mango Desktop

A natural language MongoDB query assistant — desktop app built with Go, Wails v2, and React.

Connect any MongoDB database, pick a collection (or query the entire database), and ask questions in plain English. The LLM translates them into MongoDB queries and streams results back in real time.

---

## Features

- Connect to any MongoDB URI (local or Atlas)
- Browse databases and collections in a sidebar tree
- Chat with a specific collection **or** ask questions across the entire database
- Streaming tool progress (see each query as it runs)
- Auto-correct when zero results are found
- Multiple connection tabs, multiple named chat sessions per connection
- Resizable sidebar, collapsible query steps, copyable answers

---

## Prerequisites

| Tool | Version | Install |
|------|---------|---------|
| Go | 1.22+ | https://go.dev/dl |
| Node.js | 18+ | https://nodejs.org |
| Wails CLI | v2.12+ | `go install github.com/wailsapp/wails/v2/cmd/wails@latest` |
| libwebkit2gtk | 4.1 (Ubuntu 24+) | `sudo apt install libwebkit2gtk-4.1-dev build-essential pkg-config` |

> **Ubuntu 26.04 / 24.04** ships `libwebkit2gtk-4.1`, not `4.0`. The `webkit2_41` build tag is already set in `wails.json`.

---

## Quick Start (Development)

### 1. Clone the repo

```bash
git clone https://github.com/SaiCharithaAMD/mango-desktop.git
cd mango-desktop
```

### 2. Install frontend dependencies

```bash
cd frontend && npm install && cd ..
```

### 3. Start the backend server

The backend is a standalone Go HTTP+SSE server. Run it in a dedicated terminal so the desktop window stays open if the backend restarts:

```bash
go run ./cmd/server
# Listening on http://localhost:8787
```

### 4. Start the desktop app (Wails dev mode)

In a **second terminal**:

```bash
wails dev
```

The app window opens with hot-reload for the React frontend.

> In dev mode Wails auto-starts the backend server too, but running it separately lets you restart just the backend without closing the window.

---

## Production Build

```bash
wails build -tags webkit2_41
```

Produces a single binary at `build/bin/`. Copy it anywhere — no Node, Python, or separate Go installation needed at runtime.

Optionally build the server binary alongside it:

```bash
go build -o build/bin/mango-desktop-server ./cmd/server
```

Place `mango-desktop-server` next to `mango-desktop` and the app will auto-start it on launch.

---

## Configuration

Open **Settings** (⚙ icon) inside the app and fill in:

| Field | Description |
|-------|-------------|
| Backend Server URL | Default `http://localhost:8787` — change if running server on another port |
| LLM Base URL | OpenAI-compatible endpoint (e.g. `https://api.openai.com/v1` or `https://llm-api.amd.com/api/v1`) |
| API Key | Your API key / Azure APIM subscription key |
| Model | Model name (e.g. `Claude-Sonnet-4.6`, `gpt-4o`) |

Settings are saved to `localStorage` (persists across restarts).

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│  Wails Desktop Window  (React + Tailwind)           │
│  frontend/src/                                      │
│   hooks/useMongo.ts  →  fetch()                     │
│   hooks/useChat.ts   →  EventSource (SSE)           │
└───────────────────────────┬─────────────────────────┘
                            │ HTTP + SSE
                            ▼
┌─────────────────────────────────────────────────────┐
│  Go HTTP Server  cmd/server/main.go  :8787          │
│   POST /connect          GET /collections           │
│   POST /settings         GET /schema-fields         │
│   GET  /chat/stream      DELETE /disconnect         │
│                                                     │
│  backend/                                           │
│   llm.go      ← OpenAI-compatible tool-call loop   │
│   mongo.go    ← connect, list, sample               │
│   tools.go    ← MongoQuery / MongoAggregate         │
│   schema.go   ← field discovery, data gap explain   │
│   scratchpad.go ← large result disk cache           │
└─────────────────────────────────────────────────────┘
```

The Wails `app.go` is a thin shell: it opens the webview and auto-starts the server subprocess. All business logic lives in the server, so a backend crash never closes the UI.

---

## Testing the LLM endpoint

```bash
go run ./cmd/testllm \
  -key  YOUR_API_KEY \
  -url  https://llm-api.amd.com/api/v1 \
  -model Claude-Sonnet-4.6
```

---

## Project Structure

```
mango-desktop/
├── main.go                 # Wails entry point
├── app.go                  # Wails shell (starts server subprocess)
├── wails.json
├── cmd/
│   ├── server/main.go      # Standalone HTTP+SSE backend
│   └── testllm/main.go     # LLM endpoint smoke-test
├── backend/
│   ├── types.go
│   ├── mongo.go
│   ├── llm.go
│   ├── tools.go
│   ├── schema.go
│   └── scratchpad.go
└── frontend/
    └── src/
        ├── App.tsx
        ├── store/appStore.ts
        ├── hooks/
        │   ├── useChat.ts
        │   └── useMongo.ts
        └── components/
            ├── ChatPanel.tsx
            ├── DatabaseTree.tsx
            ├── MessageBubble.tsx
            ├── ResultRenderer.tsx
            ├── ToolProgress.tsx
            ├── ConnectionPanel.tsx
            └── SettingsModal.tsx
```
