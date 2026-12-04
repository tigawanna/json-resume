package main

import (
	"context"
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"
)

const googleCertsURL = "https://www.googleapis.com/oauth2/v3/certs"

var googleIssuers = map[string]bool{"https://accounts.google.com": true, "accounts.google.com": true}

type tokenClaims struct {
	Issuer        string  `json:"iss"`
	Audience      string  `json:"aud"`
	Email         string  `json:"email"`
	EmailVerified bool    `json:"email_verified"`
	Expiry        float64 `json:"exp"`
}

// Verifier checks Google-signed OIDC tokens (Pub/Sub push) against Google's JWKS.
type Verifier struct {
	CertsURL string
	HTTP     *http.Client
	Now      func() time.Time

	mu      sync.Mutex
	keys    map[string]*rsa.PublicKey
	fetched time.Time
}

func (v *Verifier) Verify(ctx context.Context, authorization, audience, email string) error {
	token, ok := strings.CutPrefix(authorization, "Bearer ")
	parts := strings.Split(token, ".")
	if !ok || len(parts) != 3 {
		return errors.New("missing bearer token")
	}
	var header struct {
		Alg string `json:"alg"`
		Kid string `json:"kid"`
	}
	if err := decodeSegment(parts[0], &header); err != nil || header.Alg != "RS256" {
		return errors.New("unsupported token header")
	}
	key, err := v.key(ctx, header.Kid)
	if err != nil {
		return err
	}
	signature, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil {
		return errors.New("invalid token signature")
	}
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if err := rsa.VerifyPKCS1v15(key, crypto.SHA256, digest[:], signature); err != nil {
		return errors.New("invalid token signature")
	}

	var claims tokenClaims
	if err := decodeSegment(parts[1], &claims); err != nil {
		return errors.New("invalid token claims")
	}
	now := v.Now().Unix()
	switch {
	case !googleIssuers[claims.Issuer]:
		return errors.New("unexpected token issuer")
	case claims.Audience != audience:
		return errors.New("unexpected token audience")
	case float64(now) > claims.Expiry+30:
		return errors.New("token expired")
	case claims.Email != email || !claims.EmailVerified:
		return errors.New("unexpected Pub/Sub push identity")
	}
	return nil
}

func (v *Verifier) key(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	if key := v.keys[kid]; key != nil && v.Now().Sub(v.fetched) < time.Hour {
		return key, nil
	}
	keys, err := fetchGoogleKeys(ctx, v.HTTP, v.CertsURL)
	if err != nil {
		return nil, err
	}
	v.keys, v.fetched = keys, v.Now()
	if key := keys[kid]; key != nil {
		return key, nil
	}
	return nil, errors.New("unknown token key")
}

func fetchGoogleKeys(ctx context.Context, client *http.Client, url string) (map[string]*rsa.PublicKey, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	response, err := client.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	var set struct {
		Keys []struct{ Kid, N, E string } `json:"keys"`
	}
	if err := json.NewDecoder(response.Body).Decode(&set); err != nil {
		return nil, errors.New("invalid Google certs")
	}
	keys := map[string]*rsa.PublicKey{}
	for _, jwk := range set.Keys {
		n, errN := base64.RawURLEncoding.DecodeString(jwk.N)
		e, errE := base64.RawURLEncoding.DecodeString(jwk.E)
		if errN != nil || errE != nil {
			continue
		}
		keys[jwk.Kid] = &rsa.PublicKey{N: new(big.Int).SetBytes(n), E: int(new(big.Int).SetBytes(e).Int64())}
	}
	return keys, nil
}

func decodeSegment(segment string, target any) error {
	raw, err := base64.RawURLEncoding.DecodeString(segment)
	if err != nil {
		return err
	}
	return json.Unmarshal(raw, target)
}
