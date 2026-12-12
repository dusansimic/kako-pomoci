package auth_test

import (
	"errors"
	"strings"
	"testing"

	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
)

func TestHashAndVerify(t *testing.T) {
	t.Parallel()
	h, err := auth.HashPassword("correct horse battery")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(h, "$argon2id$v=19$m=65536,t=3,p=2$") {
		t.Fatalf("unexpected PHC prefix: %s", h)
	}
	if parts := strings.Split(h, "$"); len(parts) != 6 {
		t.Fatalf("PHC parts = %d", len(parts))
	}

	ok, err := auth.VerifyPassword("correct horse battery", h)
	if err != nil || !ok {
		t.Fatalf("verify right password: ok=%v err=%v", ok, err)
	}
	ok, err = auth.VerifyPassword("wrong", h)
	if err != nil || ok {
		t.Fatalf("verify wrong password: ok=%v err=%v", ok, err)
	}

	h2, _ := auth.HashPassword("correct horse battery")
	if h == h2 {
		t.Fatal("two hashes of the same password must differ (random salt)")
	}
}

func TestVerifyInvalidHash(t *testing.T) {
	t.Parallel()
	bad := []string{
		"",
		"plaintext",
		"$argon2i$v=19$m=65536,t=3,p=2$c2FsdA$aGFzaA",
		"$argon2id$v=18$m=65536,t=3,p=2$c2FsdA$aGFzaA",
		"$argon2id$v=19$m=65536,t=3$c2FsdA$aGFzaA",
		"$argon2id$v=19$m=x,t=3,p=2$c2FsdA$aGFzaA",
		"$argon2id$v=19$m=65536,t=3,p=2$!!!$aGFzaA",
		"$argon2id$v=19$m=65536,t=3,p=2$c2FsdA",
		"$argon2id$v=19$m=999999999,t=3,p=2$c2FsdA$aGFzaA", // memory bomb
		"$argon2id$v=19$m=65536,t=0,p=2$c2FsdA$aGFzaA",
	}
	for _, h := range bad {
		ok, err := auth.VerifyPassword("x", h)
		if ok || !errors.Is(err, auth.ErrInvalidHash) {
			t.Errorf("%q: ok=%v err=%v, want ErrInvalidHash", h, ok, err)
		}
	}
}

func TestDummyVerify(t *testing.T) {
	t.Parallel()
	if auth.DummyVerify("anything") {
		t.Fatal("dummy verify must never succeed")
	}
}
