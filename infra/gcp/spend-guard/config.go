package main

import (
	"fmt"
	"math"
	"net/url"
	"os"
	"strconv"
	"strings"
)

type Config struct {
	Port                 int
	Project              string
	NestAPIService       string // Cloud Run resource name of cravfted-nest.
	WeeklyCompactorJob   string // Cloud Scheduler resource name.
	BudgetID             string
	BillingAccountID     string
	ExpectedSubscription string
	PushServiceAccount   string
	PushAudience         string
	Threshold            float64
	CurrencyCode         string
}

func parseConfig(env func(string) string) (Config, error) {
	var missing []string
	required := func(key string) string {
		value := strings.TrimSpace(env(key))
		if value == "" {
			missing = append(missing, key)
		}
		return value
	}

	config := Config{
		Project:              required("GCP_PROJECT"),
		NestAPIService:       required("NEST_API_SERVICE"),
		WeeklyCompactorJob:   required("WEEKLY_COMPACTOR_JOB"),
		BudgetID:             required("BUDGET_ID"),
		BillingAccountID:     required("BILLING_ACCOUNT_ID"),
		ExpectedSubscription: required("EXPECTED_SUBSCRIPTION"),
		PushServiceAccount:   required("PUSH_SERVICE_ACCOUNT"),
		PushAudience:         required("PUSH_AUDIENCE"),
		CurrencyCode:         required("CURRENCY_CODE"),
	}
	threshold := required("SPEND_GUARD_THRESHOLD")
	if len(missing) > 0 {
		return Config{}, fmt.Errorf("missing %s", strings.Join(missing, ", "))
	}

	value, err := strconv.ParseFloat(threshold, 64)
	if err != nil || value <= 0 || math.IsInf(value, 0) {
		return Config{}, fmt.Errorf("SPEND_GUARD_THRESHOLD must be a positive number")
	}
	config.Threshold = value

	port := 8080
	if raw := strings.TrimSpace(env("PORT")); raw != "" {
		port, err = strconv.Atoi(raw)
		if err != nil || port < 1 || port > 65535 {
			return Config{}, fmt.Errorf("PORT must be a valid TCP port")
		}
	}
	config.Port = port

	audience, err := url.Parse(config.PushAudience)
	if err != nil || audience.Scheme != "https" {
		return Config{}, fmt.Errorf("PUSH_AUDIENCE must use HTTPS")
	}
	return config, nil
}

func envFromOS(key string) string { return os.Getenv(key) }
