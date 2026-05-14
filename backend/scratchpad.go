package backend

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

var scratchpadDir string

func init() {
	home, _ := os.UserConfigDir()
	scratchpadDir = filepath.Join(home, "nl-mongo-agent-desktop", "scratchpad")
}

// WriteScratchpadFile saves rows to a JSON file under the session directory.
// Returns the filename (not full path) for reference.
func WriteScratchpadFile(sessionID, toolName string, rows []map[string]interface{}) (string, error) {
	dir := filepath.Join(scratchpadDir, sessionID)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return "", err
	}

	filename := fmt.Sprintf("%s_%d.json", strings.ToLower(toolName), time.Now().UnixMilli())
	path := filepath.Join(dir, filename)

	data, err := json.MarshalIndent(rows, "", "  ")
	if err != nil {
		return "", err
	}

	if err := os.WriteFile(path, data, 0644); err != nil {
		return "", err
	}
	return filename, nil
}

// ListScratchpadSessions returns all session IDs (directory names).
func ListScratchpadSessions() ([]string, error) {
	entries, err := os.ReadDir(scratchpadDir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}

	var sessions []string
	for _, e := range entries {
		if e.IsDir() {
			sessions = append(sessions, e.Name())
		}
	}
	sort.Sort(sort.Reverse(sort.StringSlice(sessions)))
	return sessions, nil
}

// ListScratchpadFiles returns filenames inside a session directory.
func ListScratchpadFiles(sessionID string) ([]string, error) {
	dir := filepath.Join(scratchpadDir, sessionID)
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}

	var files []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".json") {
			files = append(files, e.Name())
		}
	}
	return files, nil
}

// ReadScratchpadFile reads and parses a JSON file from a session.
func ReadScratchpadFile(sessionID, filename string) (interface{}, error) {
	// Safety: ensure filename has no path traversal
	if strings.Contains(filename, "..") || strings.Contains(filename, "/") {
		return nil, fmt.Errorf("invalid filename")
	}

	path := filepath.Join(scratchpadDir, sessionID, filename)
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}

	var result interface{}
	if err := json.Unmarshal(data, &result); err != nil {
		return nil, err
	}
	return result, nil
}

// CleanupOldSessions removes session directories older than maxAge.
func CleanupOldSessions(maxAge time.Duration) error {
	entries, err := os.ReadDir(scratchpadDir)
	if err != nil {
		return err
	}

	cutoff := time.Now().Add(-maxAge)
	for _, e := range entries {
		info, err := e.Info()
		if err != nil {
			continue
		}
		if info.ModTime().Before(cutoff) {
			_ = os.RemoveAll(filepath.Join(scratchpadDir, e.Name()))
		}
	}
	return nil
}
