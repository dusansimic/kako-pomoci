package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
)

const verifierBytes = 32

// ErrInvalidToken means a session token does not have the expected format.
var ErrInvalidToken = errors.New("auth: invalid session token")

// NewVerifier returns a random verifier (base64url, 32 random bytes) and its
// SHA-256 hash. Only the hash goes to the database.
func NewVerifier() (verifier string, hash []byte, err error) {
	b := make([]byte, verifierBytes)
	if _, err := rand.Read(b); err != nil {
		return "", nil, fmt.Errorf("read random verifier: %w", err)
	}
	verifier = base64.RawURLEncoding.EncodeToString(b)
	return verifier, HashVerifier(verifier), nil
}

// HashVerifier returns the SHA-256 hash of a verifier.
func HashVerifier(verifier string) []byte {
	sum := sha256.Sum256([]byte(verifier))
	return sum[:]
}

// FormatToken builds the cookie value "<session id>.<verifier>".
func FormatToken(id uuid.UUID, verifier string) string {
	return id.String() + "." + verifier
}

// ParseToken splits a cookie value into the session id and the verifier.
func ParseToken(token string) (id uuid.UUID, verifier string, err error) {
	idPart, verifier, ok := strings.Cut(token, ".")
	if !ok || verifier == "" {
		return uuid.Nil, "", ErrInvalidToken
	}
	raw, decErr := base64.RawURLEncoding.DecodeString(verifier)
	if decErr != nil || len(raw) != verifierBytes {
		return uuid.Nil, "", ErrInvalidToken
	}
	id, parseErr := uuid.Parse(idPart)
	if parseErr != nil || len(idPart) != 36 {
		return uuid.Nil, "", ErrInvalidToken
	}
	return id, verifier, nil
}
