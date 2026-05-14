// Quick CLI tool to verify the LLM API is reachable and the model name is correct.
// Usage: go run ./cmd/testllm -key YOUR_KEY -url https://llm-api.amd.com/api/v1 -model Claude-Sonnet-4.6
package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
)

func main() {
	baseURL := flag.String("url", "https://llm-api.amd.com/api/v1", "Base URL")
	apiKey := flag.String("key", "", "API key / subscription key")
	model := flag.String("model", "Claude-Sonnet-4.6", "Model name")
	flag.Parse()

	if *apiKey == "" {
		log.Fatal("provide -key YOUR_API_KEY")
	}

	body := map[string]any{
		"model": *model,
		"messages": []map[string]string{
			{"role": "user", "content": "Reply with exactly: OK"},
		},
		"max_tokens": 10,
	}
	data, _ := json.Marshal(body)

	req, _ := http.NewRequest("POST", *baseURL+"/chat/completions", bytes.NewReader(data))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+*apiKey)
	req.Header.Set("Ocp-Apim-Subscription-Key", *apiKey)

	fmt.Printf("POST %s/chat/completions\n", *baseURL)
	fmt.Printf("Model: %s\n\n", *model)

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		log.Fatalf("request failed: %v", err)
	}
	defer resp.Body.Close()
	respBody, _ := io.ReadAll(resp.Body)

	fmt.Printf("Status: %d\n", resp.StatusCode)
	fmt.Printf("Body:   %s\n", string(respBody))

	if resp.StatusCode == 200 {
		fmt.Println("\n✓ API is working correctly")
	} else {
		fmt.Println("\n✗ API returned an error — check the body above")
	}
}
