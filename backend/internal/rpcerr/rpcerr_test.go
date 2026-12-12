package rpcerr_test

import (
	"context"
	"errors"
	"fmt"
	"testing"

	connect "connectrpc.com/connect/v2"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/dusansimic/kako-pomoci/backend/internal/rpcerr"
)

func TestMap(t *testing.T) {
	t.Parallel()
	own := connect.NewError(connect.CodeAborted, "mine")

	tests := []struct {
		name string
		err  error
		want connect.Code
	}{
		{"no rows", fmt.Errorf("wrap: %w", pgx.ErrNoRows), connect.CodeNotFound},
		{"unique", &pgconn.PgError{Code: "23505"}, connect.CodeAlreadyExists},
		{"check", &pgconn.PgError{Code: "23514"}, connect.CodeInvalidArgument},
		{"foreign key", &pgconn.PgError{Code: "23503"}, connect.CodeFailedPrecondition},
		{"wrapped pg error", fmt.Errorf("x: %w", &pgconn.PgError{Code: "23505"}), connect.CodeAlreadyExists},
		{"other pg error", &pgconn.PgError{Code: "XX000", Message: "secret detail"}, connect.CodeInternal},
		{"canceled", context.Canceled, connect.CodeCanceled},
		{"deadline", context.DeadlineExceeded, connect.CodeDeadlineExceeded},
		{"plain", errors.New("disk full"), connect.CodeInternal},
		{"connect error stays", own, connect.CodeAborted},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			got := rpcerr.Map(tt.err)
			if connect.CodeOf(got) != tt.want {
				t.Fatalf("code = %v, want %v", connect.CodeOf(got), tt.want)
			}
			var ce *connect.Error
			if errors.As(got, &ce) && ce.Code() == connect.CodeInternal && ce.Message() != "internal error" {
				t.Fatalf("internal error leaks message %q", ce.Message())
			}
		})
	}

	if rpcerr.Map(nil) != nil {
		t.Fatal("nil must stay nil")
	}
	if got := rpcerr.Map(own); !errors.Is(got, own) {
		t.Fatal("connect error must be returned as it is")
	}
}
