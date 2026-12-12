package interceptor_test

import (
	"context"
	"testing"

	connect "connectrpc.com/connect/v2"

	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
	"github.com/dusansimic/kako-pomoci/backend/internal/interceptor"
)

func TestAuthDeniesMethodWithoutRequiredRole(t *testing.T) {
	t.Parallel()
	called := false
	next := func(context.Context, connect.Spec, connect.ServerStream) error {
		called = true
		return nil
	}
	h := interceptor.Auth(interceptor.AuthConfig{Cookies: auth.Cookies{Name: "kp_session"}})(next)

	for _, procedure := range []string{
		"/kakopomoci.v1.NoSuchService/Method",
		"/kakopomoci.v1.AuthService/NoSuchMethod",
		"garbage",
		"",
	} {
		err := h(context.Background(), connect.Spec{Procedure: procedure}, nil)
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Errorf("%q: code = %v, want PermissionDenied", procedure, connect.CodeOf(err))
		}
	}
	if called {
		t.Fatal("handler must not run")
	}
}

func TestAuthNeedsCookie(t *testing.T) {
	t.Parallel()
	next := func(context.Context, connect.Spec, connect.ServerStream) error { return nil }
	h := interceptor.Auth(interceptor.AuthConfig{Cookies: auth.Cookies{Name: "kp_session"}})(next)

	err := h(context.Background(), connect.Spec{Procedure: "/kakopomoci.v1.AuthService/Me"}, nil)
	if connect.CodeOf(err) != connect.CodeUnauthenticated {
		t.Fatalf("code = %v, want Unauthenticated", connect.CodeOf(err))
	}
	// Public method passes without cookie.
	if err := h(context.Background(), connect.Spec{Procedure: "/kakopomoci.v1.AuthService/Login"}, nil); err != nil {
		t.Fatalf("public method: %v", err)
	}
}
