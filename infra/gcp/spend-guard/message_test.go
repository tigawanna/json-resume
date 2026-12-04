package main

import (
	"bytes"
	"testing"
)

func TestDecodeBudgetNotification(t *testing.T) {
	cases := []struct {
		name string
		body []byte
		want bool
	}{
		{"at threshold", budgetEnvelope(ptr(1), "USD"), true},
		{"above threshold", budgetEnvelope(ptr(1.2), "USD"), true},
		{"below threshold", budgetEnvelope(ptr(0.4), "USD"), false},
		{"routine update without threshold", budgetEnvelope(nil, "USD"), false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := decodeBudgetNotification(tc.body, testConfig)
			if err != nil || got != tc.want {
				t.Fatalf("got %v, %v; want %v", got, err, tc.want)
			}
		})
	}
}

func TestDecodeBudgetNotificationRejects(t *testing.T) {
	body := budgetEnvelope(ptr(1), "USD")
	cases := map[string][]byte{
		"subscription": bytes.Replace(body, []byte(testConfig.ExpectedSubscription), []byte("projects/other/subscriptions/x"), 1),
		"budget":       bytes.Replace(body, []byte(testConfig.BudgetID), []byte("other-budget"), 1),
		"schema":       bytes.Replace(body, []byte(`"schemaVersion":"1.0"`), []byte(`"schemaVersion":"2.0"`), 1),
		"currency":     budgetEnvelope(ptr(1), "EUR"),
		"not json":     []byte("not-json"),
	}
	for name, input := range cases {
		t.Run(name, func(t *testing.T) {
			if _, err := decodeBudgetNotification(input, testConfig); err == nil {
				t.Fatal("expected an error")
			}
		})
	}
}

func TestParseConfig(t *testing.T) {
	env := map[string]string{
		"GCP_PROJECT": "p", "NEST_API_SERVICE": "n", "WEEKLY_COMPACTOR_JOB": "j",
		"BUDGET_ID": "b", "BILLING_ACCOUNT_ID": "a", "EXPECTED_SUBSCRIPTION": "s",
		"PUSH_SERVICE_ACCOUNT": "sa", "PUSH_AUDIENCE": "https://x", "SPEND_GUARD_THRESHOLD": "1",
		"CURRENCY_CODE": "USD",
	}
	lookup := func(key string) string { return env[key] }
	if _, err := parseConfig(lookup); err != nil {
		t.Fatalf("valid config: %v", err)
	}
	env["SPEND_GUARD_THRESHOLD"] = "0"
	if _, err := parseConfig(lookup); err == nil {
		t.Fatal("zero threshold should fail")
	}
	if _, err := parseConfig(func(string) string { return "" }); err == nil {
		t.Fatal("empty env should fail")
	}
}
