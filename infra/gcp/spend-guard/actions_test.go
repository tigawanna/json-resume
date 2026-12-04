package main

import (
	"context"
	"encoding/json"
	"strings"
	"sync"
	"testing"
	"time"
)

// fakeGoogle answers GETs with the current state and flips it on mutate calls.
type fakeGoogle struct {
	mu       sync.Mutex
	requests []string
	nestZero bool
	paused   bool
	disabled bool
}

func (f *fakeGoogle) Do(_ context.Context, method, url string, _ any, out any) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.requests = append(f.requests, method+" "+url)
	var response any = map[string]any{}
	switch {
	case method == "PATCH":
		f.nestZero = true
		response = map[string]any{"name": "operations/run-1", "done": false}
	case strings.HasSuffix(url, ":pause"):
		f.paused = true
	case strings.HasSuffix(url, ":disable"):
		f.disabled = true
		response = map[string]any{"name": "operations/su-1", "done": true}
	case strings.Contains(url, "/operations/"):
		response = map[string]any{"done": true}
	case strings.Contains(url, "run.googleapis.com"):
		if f.nestZero {
			response = map[string]any{"scaling": map[string]any{"scalingMode": "MANUAL", "manualInstanceCount": 0}}
		}
	case strings.Contains(url, "cloudscheduler"):
		response = map[string]any{"state": map[bool]string{true: "PAUSED", false: "ENABLED"}[f.paused]}
	case strings.Contains(url, "serviceusage"):
		response = map[string]any{"state": map[bool]string{true: "DISABLED", false: "ENABLED"}[f.disabled]}
	}
	if out == nil {
		return nil
	}
	raw, _ := json.Marshal(response)
	return json.Unmarshal(raw, out)
}

func TestDisableWorkloads(t *testing.T) {
	google := &fakeGoogle{}
	guard := actions{config: testConfig, api: google, sleep: func(time.Duration) {}}
	if err := guard.disableWorkloads(context.Background()); err != nil {
		t.Fatalf("disable failed: %v", err)
	}
	if !google.nestZero || !google.paused || !google.disabled {
		t.Fatalf("not all workloads disabled: %+v", google)
	}
}

func TestDisableWorkloadsIsIdempotent(t *testing.T) {
	google := &fakeGoogle{nestZero: true, paused: true, disabled: true}
	guard := actions{config: testConfig, api: google, sleep: func(time.Duration) {}}
	if err := guard.disableWorkloads(context.Background()); err != nil {
		t.Fatal(err)
	}
	for _, request := range google.requests {
		if !strings.HasPrefix(request, "GET ") {
			t.Fatalf("already-disabled state should only read, got %s", request)
		}
	}
}
