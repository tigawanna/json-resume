package main

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

var now = time.Unix(1_800_000_000, 0)

func signToken(t *testing.T, key *rsa.PrivateKey, claims map[string]any) string {
	t.Helper()
	header, _ := json.Marshal(map[string]string{"alg": "RS256", "kid": "k1"})
	body, _ := json.Marshal(claims)
	signed := base64.RawURLEncoding.EncodeToString(header) + "." + base64.RawURLEncoding.EncodeToString(body)
	digest := sha256.Sum256([]byte(signed))
	signature, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest[:])
	if err != nil {
		t.Fatal(err)
	}
	return signed + "." + base64.RawURLEncoding.EncodeToString(signature)
}

func newVerifier(t *testing.T) (*Verifier, *rsa.PrivateKey) {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	certs := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{
			"kid": "k1",
			"n":   base64.RawURLEncoding.EncodeToString(key.N.Bytes()),
			"e":   base64.RawURLEncoding.EncodeToString(big.NewInt(int64(key.E)).Bytes()),
		}}})
	}))
	t.Cleanup(certs.Close)
	return &Verifier{CertsURL: certs.URL, HTTP: certs.Client(), Now: func() time.Time { return now }}, key
}

func validClaims() map[string]any {
	return map[string]any{
		"iss": "https://accounts.google.com", "aud": testConfig.PushAudience,
		"email": testConfig.PushServiceAccount, "email_verified": true, "exp": now.Add(time.Hour).Unix(),
	}
}

func TestVerifierAcceptsPubSubToken(t *testing.T) {
	verifier, key := newVerifier(t)
	token := signToken(t, key, validClaims())
	if err := verifier.Verify(context.Background(), "Bearer "+token, testConfig.PushAudience, testConfig.PushServiceAccount); err != nil {
		t.Fatalf("valid token rejected: %v", err)
	}
}

func TestVerifierRejects(t *testing.T) {
	verifier, key := newVerifier(t)
	other, _ := rsa.GenerateKey(rand.Reader, 2048)
	mutate := func(field string, value any) string {
		claims := validClaims()
		claims[field] = value
		return "Bearer " + signToken(t, key, claims)
	}
	cases := map[string]string{
		"missing":      "",
		"audience":     mutate("aud", "https://other"),
		"email":        mutate("email", "attacker@example.com"),
		"unverified":   mutate("email_verified", false),
		"issuer":       mutate("iss", "https://evil.example"),
		"expired":      mutate("exp", now.Add(-time.Hour).Unix()),
		"wrong signer": "Bearer " + signToken(t, other, validClaims()),
	}
	for name, header := range cases {
		t.Run(name, func(t *testing.T) {
			if err := verifier.Verify(context.Background(), header, testConfig.PushAudience, testConfig.PushServiceAccount); err == nil {
				t.Fatal("expected rejection")
			}
		})
	}
}
