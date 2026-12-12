package auth_test

import (
	"bytes"
	"errors"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
)

func TestTokenRoundTrip(t *testing.T) {
	t.Parallel()
	verifier, hash, err := auth.NewVerifier()
	if err != nil {
		t.Fatal(err)
	}
	if len(hash) != 32 || !bytes.Equal(hash, auth.HashVerifier(verifier)) {
		t.Fatal("hash must be SHA-256 of the verifier")
	}
	if len(verifier) != 43 { // 32 bytes, unpadded base64url
		t.Fatalf("verifier length = %d", len(verifier))
	}

	id := uuid.Must(uuid.NewV7())
	token := auth.FormatToken(id, verifier)
	if !strings.HasPrefix(token, id.String()+".") {
		t.Fatalf("token = %s", token)
	}
	gotID, gotVerifier, err := auth.ParseToken(token)
	if err != nil || gotID != id || gotVerifier != verifier {
		t.Fatalf("parse: id=%v verifier=%q err=%v", gotID, gotVerifier, err)
	}

	v2, _, _ := auth.NewVerifier()
	if v2 == verifier {
		t.Fatal("verifiers must be random")
	}
}

func TestParseTokenInvalid(t *testing.T) {
	t.Parallel()
	id := uuid.Must(uuid.NewV7()).String()
	good, _, _ := auth.NewVerifier()
	bad := []string{
		"",
		"nodot",
		id + ".",
		"." + good,
		"not-a-uuid." + good,
		id + ".short",
		id + "." + good + "x",
		id + ".!!!!" + good[4:],
		strings.ReplaceAll(id, "-", "") + "." + good, // compact UUID form is not accepted
	}
	for _, tok := range bad {
		if _, _, err := auth.ParseToken(tok); !errors.Is(err, auth.ErrInvalidToken) {
			t.Errorf("%q: err = %v, want ErrInvalidToken", tok, err)
		}
	}
}
