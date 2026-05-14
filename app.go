package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"os/exec"
	"strconv"
)

const defaultServerPort = 8787

// App is the Wails application shell. All business logic runs in the
// standalone server process (cmd/server). This struct just manages
// the server subprocess lifecycle.
type App struct {
	ctx        context.Context
	serverPort int
	serverCmd  *exec.Cmd
}

func NewApp() *App {
	return &App{serverPort: defaultServerPort}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.startServer()
}

func (a *App) shutdown(_ context.Context) {
	if a.serverCmd != nil && a.serverCmd.Process != nil {
		_ = a.serverCmd.Process.Kill()
	}
}

// startServer launches the backend server binary as a child process.
// It tries to find the pre-built binary next to the executable first,
// then falls back to `go run` for development.
func (a *App) startServer() {
	port := strconv.Itoa(a.serverPort)

	// Look for a pre-built server binary alongside the app executable.
	exe, _ := os.Executable()
	serverBin := exe + "-server"
	if _, err := os.Stat(serverBin); err == nil {
		log.Printf("[app] starting server binary: %s -port %s", serverBin, port)
		a.serverCmd = exec.Command(serverBin, "-port", port)
	} else {
		// Development fallback: run from source.
		log.Printf("[app] server binary not found, using go run ./cmd/server")
		a.serverCmd = exec.Command("go", "run", "./cmd/server", "-port", port)
		a.serverCmd.Dir = findProjectRoot()
	}

	a.serverCmd.Stdout = os.Stdout
	a.serverCmd.Stderr = os.Stderr

	if err := a.serverCmd.Start(); err != nil {
		log.Printf("[app] warning: could not start backend server: %v", err)
		log.Printf("[app] start the server manually: go run ./cmd/server -port %s", port)
	}
}

// GetServerURL is called from the frontend to discover the backend address.
func (a *App) GetServerURL() string {
	return fmt.Sprintf("http://localhost:%d", a.serverPort)
}

// findProjectRoot walks up from the executable looking for go.mod.
func findProjectRoot() string {
	dir, _ := os.Getwd()
	return dir
}
