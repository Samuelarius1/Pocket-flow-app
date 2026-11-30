package api

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/http"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
	"google.golang.org/api/idtoken"
)

const googleOAuthClientID = "908615165143-926g66u5rsihomn655uto4a64tubir7e.apps.googleusercontent.com"

var validateGoogleIDToken = idtoken.Validate

func (a *API) googleLogin(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Credential string `json:"credential"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	if len(input.Credential) == 0 || len(input.Credential) > 16_384 {
		writeError(w, http.StatusBadRequest, "A valid Google sign-in credential is required.")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	payload, err := validateGoogleIDToken(ctx, input.Credential, googleOAuthClientID)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "Google sign-in could not be verified. Please try again.")
		return
	}

	email, _ := payload.Claims["email"].(string)
	subject, _ := payload.Claims["sub"].(string)
	displayName, _ := payload.Claims["name"].(string)
	verified, _ := payload.Claims["email_verified"].(bool)
	email = strings.ToLower(strings.TrimSpace(email))
	displayName = strings.TrimSpace(displayName)
	if !verified || subject == "" || len(email) < 5 || len(email) > 254 || !strings.Contains(email, "@") {
		writeError(w, http.StatusUnauthorized, "Google did not provide a verified email address.")
		return
	}
	if len(displayName) > 100 {
		displayName = displayName[:100]
	}

	var userID, savedName string
	err = a.store.DB.QueryRowContext(r.Context(), `SELECT id,display_name FROM users WHERE email=?`, email).Scan(&userID, &savedName)
	if errors.Is(err, sql.ErrNoRows) {
		userID, err = a.createGoogleUser(r.Context(), email, displayName)
		if err != nil {
			if !strings.Contains(strings.ToLower(err.Error()), "unique") {
				writeError(w, http.StatusInternalServerError, "Unable to create your account.")
				return
			}
			// A simultaneous first sign-in may have created the same verified email.
			err = a.store.DB.QueryRowContext(r.Context(), `SELECT id,display_name FROM users WHERE email=?`, email).Scan(&userID, &savedName)
			if err != nil {
				writeError(w, http.StatusInternalServerError, "Unable to create your account.")
				return
			}
		}
	} else if err != nil {
		writeError(w, http.StatusInternalServerError, "Unable to sign in right now.")
		return
	}
	if savedName != "" {
		displayName = savedName
	}
	if displayName == "" {
		displayName = strings.Split(email, "@")[0]
	}
	if !a.createSession(w, r, userID) {
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"id": userID, "email": email, "displayName": displayName})
}

func (a *API) createGoogleUser(ctx context.Context, email, displayName string) (string, error) {
	id, err := randomID()
	if err != nil {
		return "", err
	}
	passwordBytes := make([]byte, 32)
	if _, err := rand.Read(passwordBytes); err != nil {
		return "", err
	}
	passwordHash, err := bcrypt.GenerateFromPassword([]byte(hex.EncodeToString(passwordBytes)), bcrypt.DefaultCost)
	if err != nil {
		return "", err
	}
	_, err = a.store.DB.ExecContext(ctx, `INSERT INTO users(id,email,display_name,password_hash) VALUES(?,?,?,?)`, id, email, displayName, string(passwordHash))
	return id, err
}
