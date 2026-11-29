package api

import (
	"context"
	"net/http"
	"testing"

	"google.golang.org/api/idtoken"

	"pocketflow/internal/store"
)

func TestGoogleSignInCreatesSessionForVerifiedAccount(t *testing.T) {
	database, err := store.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer database.DB.Close()

	previousValidator := validateGoogleIDToken
	validateGoogleIDToken = func(_ context.Context, credential, audience string) (*idtoken.Payload, error) {
		if credential != "test-google-token" {
			t.Errorf("credential = %q, want test token", credential)
		}
		if audience != googleOAuthClientID {
			t.Errorf("audience = %q, want configured client id", audience)
		}
		return &idtoken.Payload{Claims: map[string]interface{}{
			"email":          "Test.User@example.test",
			"email_verified": true,
			"sub":            "google-subject-123",
			"name":           "Test User",
		}}, nil
	}
	t.Cleanup(func() { validateGoogleIDToken = previousValidator })

	response := requestJSON(t, New(database), nil, http.MethodPost, "/api/auth/google", map[string]string{"credential": "test-google-token"})
	if response.Code != http.StatusOK {
		t.Fatalf("Google sign-in status = %d, body=%s", response.Code, response.Body.String())
	}
	var session *http.Cookie
	for _, cookie := range response.Result().Cookies() {
		if cookie.Name == sessionCookie {
			session = cookie
		}
	}
	if session == nil {
		t.Fatal("Google sign-in did not set a session cookie")
	}

	profile := requestJSON(t, New(database), session, http.MethodGet, "/api/auth/me", nil)
	if profile.Code != http.StatusOK {
		t.Fatalf("authenticated profile status = %d, body=%s", profile.Code, profile.Body.String())
	}
	var accountCount int
	if err := database.DB.QueryRow(`SELECT COUNT(*) FROM users WHERE email='test.user@example.test'`).Scan(&accountCount); err != nil {
		t.Fatal(err)
	}
	if accountCount != 1 {
		t.Fatalf("created account count = %d, want 1", accountCount)
	}
}

func TestGoogleSignInRejectsUnverifiedEmail(t *testing.T) {
	database, err := store.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer database.DB.Close()

	previousValidator := validateGoogleIDToken
	validateGoogleIDToken = func(context.Context, string, string) (*idtoken.Payload, error) {
		return &idtoken.Payload{Claims: map[string]interface{}{
			"email":          "unverified@example.test",
			"email_verified": false,
			"sub":            "google-subject-456",
		}}, nil
	}
	t.Cleanup(func() { validateGoogleIDToken = previousValidator })

	response := requestJSON(t, New(database), nil, http.MethodPost, "/api/auth/google", map[string]string{"credential": "test-google-token"})
	if response.Code != http.StatusUnauthorized {
		t.Fatalf("unverified email status = %d, want %d", response.Code, http.StatusUnauthorized)
	}
}
