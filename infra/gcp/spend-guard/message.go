package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
)

type pushEnvelope struct {
	Subscription string `json:"subscription"`
	Message      *struct {
		Data       string            `json:"data"`
		Attributes map[string]string `json:"attributes"`
	} `json:"message"`
}

type budgetPayload struct {
	CostAmount             *float64 `json:"costAmount"`
	BudgetAmount           *float64 `json:"budgetAmount"`
	CurrencyCode           string   `json:"currencyCode"`
	AlertThresholdExceeded *float64 `json:"alertThresholdExceeded"`
}

// decodeBudgetNotification returns whether the guard should shut workloads down.
// Any error means the message is not ours or is malformed.
func decodeBudgetNotification(body []byte, config Config) (bool, error) {
	var envelope pushEnvelope
	if err := json.Unmarshal(body, &envelope); err != nil {
		return false, errors.New("invalid Pub/Sub envelope")
	}
	if envelope.Subscription != config.ExpectedSubscription {
		return false, errors.New("unexpected Pub/Sub subscription")
	}
	if envelope.Message == nil || envelope.Message.Attributes == nil {
		return false, errors.New("invalid Pub/Sub message")
	}
	expected := map[string]string{
		"billingAccountId": config.BillingAccountID,
		"budgetId":         config.BudgetID,
		"schemaVersion":    "1.0",
	}
	for key, want := range expected {
		if envelope.Message.Attributes[key] != want {
			return false, fmt.Errorf("unexpected budget attribute %s", key)
		}
	}
	if envelope.Message.Data == "" {
		return false, errors.New("invalid Pub/Sub data")
	}

	raw, err := base64.StdEncoding.DecodeString(envelope.Message.Data)
	if err != nil {
		return false, errors.New("invalid Pub/Sub data")
	}
	var payload budgetPayload
	if err := json.Unmarshal(raw, &payload); err != nil {
		return false, errors.New("invalid budget payload")
	}
	if payload.CostAmount == nil || payload.BudgetAmount == nil {
		return false, errors.New("invalid budget amounts")
	}
	if payload.CurrencyCode != config.CurrencyCode {
		return false, errors.New("unexpected budget currency")
	}
	// Budgets publish several times a day; the field exists only once a threshold is crossed.
	if payload.AlertThresholdExceeded == nil {
		return false, nil
	}
	return *payload.AlertThresholdExceeded >= config.Threshold, nil
}
