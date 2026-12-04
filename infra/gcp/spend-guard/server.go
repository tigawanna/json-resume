package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
)

const maxBodyBytes = 64 << 10

type pushVerifier interface {
	Verify(ctx context.Context, authorization, audience, email string) error
}

type workloads interface {
	disableWorkloads(ctx context.Context) error
}

func newHandler(config Config, verifier pushVerifier, guard workloads) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
	})
	mux.HandleFunc("/{$}", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		err := verifier.Verify(r.Context(), r.Header.Get("Authorization"), config.PushAudience, config.PushServiceAccount)
		if err != nil {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}

		body, err := io.ReadAll(io.LimitReader(r.Body, maxBodyBytes+1))
		shouldDisable := false
		if err == nil && len(body) > maxBodyBytes {
			err = errBodyTooLarge
		}
		if err == nil {
			shouldDisable, err = decodeBudgetNotification(body, config)
		}
		if err != nil {
			// Push treats any non-2xx as a nack and redelivers for 7 days; a bad
			// body never gets better, so log it and acknowledge.
			slog.Error("spend_guard_message_rejected", "error", err)
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if !shouldDisable {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if err := guard.disableWorkloads(r.Context()); err != nil {
			slog.Error("spend_guard_action_failed", "error", err)
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		slog.Info("spend_guard_workloads_disabled")
		w.WriteHeader(http.StatusNoContent)
	})
	return mux
}

var errBodyTooLarge = errors.New("Pub/Sub body exceeds limit")
