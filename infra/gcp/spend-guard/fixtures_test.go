package main

import (
	"encoding/base64"
	"encoding/json"
)

var testConfig = Config{
	Port:                 8080,
	Project:              "cravfted",
	NestAPIService:       "projects/cravfted/locations/europe-west3/services/cravfted-nest",
	WeeklyCompactorJob:   "projects/cravfted/locations/europe-west3/jobs/cravfted-weekly-compactor",
	BudgetID:             "budget-1",
	BillingAccountID:     "billing-1",
	ExpectedSubscription: "projects/cravfted/subscriptions/cravfted-budget-spend-guard",
	PushServiceAccount:   "cravfted-budget-push@cravfted.iam.gserviceaccount.com",
	PushAudience:         "https://cravfted-spend-guard",
	Threshold:            1,
	CurrencyCode:         "USD",
}

// budgetEnvelope builds a push body; a nil threshold omits alertThresholdExceeded.
func budgetEnvelope(threshold *float64, currency string) []byte {
	payload := map[string]any{"costAmount": 51, "budgetAmount": 50, "currencyCode": currency}
	if threshold != nil {
		payload["alertThresholdExceeded"] = *threshold
	}
	data, _ := json.Marshal(payload)
	body, _ := json.Marshal(map[string]any{
		"subscription": testConfig.ExpectedSubscription,
		"message": map[string]any{
			"data": base64.StdEncoding.EncodeToString(data),
			"attributes": map[string]string{
				"billingAccountId": testConfig.BillingAccountID,
				"budgetId":         testConfig.BudgetID,
				"schemaVersion":    "1.0",
			},
		},
	})
	return body
}

func ptr(value float64) *float64 { return &value }
