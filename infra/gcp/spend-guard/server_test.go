package main

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

type stubVerifier struct{ err error }

func (s stubVerifier) Verify(context.Context, string, string, string) error { return s.err }

type stubWorkloads struct {
	calls int
	err   error
}

func (s *stubWorkloads) disableWorkloads(context.Context) error {
	s.calls++
	return s.err
}

func post(handler http.Handler, body []byte) int {
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/", bytes.NewReader(body)))
	return recorder.Code
}

func TestHandler(t *testing.T) {
	cases := []struct {
		name      string
		verifyErr error
		actionErr error
		body      []byte
		status    int
		calls     int
	}{
		{"disables at threshold", nil, nil, budgetEnvelope(ptr(1), "USD"), 204, 1},
		{"ignores below threshold", nil, nil, budgetEnvelope(ptr(0.5), "USD"), 204, 0},
		{"ignores routine update", nil, nil, budgetEnvelope(nil, "USD"), 204, 0},
		{"acks malformed body", nil, nil, []byte("not-json"), 204, 0},
		{"rejects bad token", errors.New("nope"), nil, budgetEnvelope(ptr(1), "USD"), 401, 0},
		{"retries failed action", nil, errors.New("boom"), budgetEnvelope(ptr(1), "USD"), 503, 1},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			guard := &stubWorkloads{err: tc.actionErr}
			handler := newHandler(testConfig, stubVerifier{err: tc.verifyErr}, guard)
			if got := post(handler, tc.body); got != tc.status || guard.calls != tc.calls {
				t.Fatalf("status %d calls %d; want %d %d", got, guard.calls, tc.status, tc.calls)
			}
		})
	}
}

func TestHandlerRoutes(t *testing.T) {
	handler := newHandler(testConfig, stubVerifier{}, &stubWorkloads{})
	for path, want := range map[string]int{"/healthz": 200, "/": 405, "/other": 404} {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
		if recorder.Code != want {
			t.Fatalf("GET %s = %d; want %d", path, recorder.Code, want)
		}
	}
}
