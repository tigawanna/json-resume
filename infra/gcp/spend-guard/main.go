// Spend guard: budget Pub/Sub push → scale Nest to zero, pause the weekly
// compactor, disable API Gateway. Runs on Cloud Run as its own service account.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	config, err := parseConfig(envFromOS)
	if err != nil {
		slog.Error("spend_guard_config_invalid", "error", err)
		os.Exit(1)
	}

	httpClient := &http.Client{Timeout: 30 * time.Second}
	guard := actions{config: config, api: &metadataClient{HTTP: httpClient}, sleep: time.Sleep}
	verifier := &Verifier{CertsURL: googleCertsURL, HTTP: httpClient, Now: time.Now}
	server := &http.Server{
		Addr:              fmt.Sprintf("0.0.0.0:%d", config.Port),
		Handler:           newHandler(config, verifier, guard),
		ReadHeaderTimeout: 10 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = server.Shutdown(shutdown)
	}()

	slog.Info("spend_guard_started", "port", config.Port)
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		slog.Error("spend_guard_server_failed", "error", err)
		os.Exit(1)
	}
}
