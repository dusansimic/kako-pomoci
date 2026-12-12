// Package rpcerr maps Go and database errors to Connect errors.
package rpcerr

import (
	"context"
	"errors"

	connect "connectrpc.com/connect/v2"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// PostgreSQL error codes.
const (
	pgForeignKeyViolation = "23503"
	pgUniqueViolation     = "23505"
	pgCheckViolation      = "23514"
)

// Map converts err to a *connect.Error. An error that already is a
// *connect.Error stays as it is. Mapping:
//
//	pgx.ErrNoRows        -> NotFound
//	unique violation     -> AlreadyExists
//	check violation      -> InvalidArgument
//	foreign key violation-> FailedPrecondition
//	context canceled     -> Canceled
//	deadline exceeded    -> DeadlineExceeded
//	anything else        -> Internal (fixed message, the cause stays on the server)
//
// Map returns nil for a nil error.
func Map(err error) error {
	if err == nil {
		return nil
	}

	var ce *connect.Error
	if errors.As(err, &ce) {
		return err
	}

	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return connect.NewError(connect.CodeNotFound, "not found").WithCause(err)
	case errors.Is(err, context.Canceled):
		return connect.NewError(connect.CodeCanceled, "request canceled").WithCause(err)
	case errors.Is(err, context.DeadlineExceeded):
		return connect.NewError(connect.CodeDeadlineExceeded, "deadline exceeded").WithCause(err)
	}

	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case pgUniqueViolation:
			return connect.NewError(connect.CodeAlreadyExists, "already exists").WithCause(err)
		case pgCheckViolation:
			return connect.NewError(connect.CodeInvalidArgument, "value is not allowed").WithCause(err)
		case pgForeignKeyViolation:
			return connect.NewError(connect.CodeFailedPrecondition, "related record is missing or still in use").WithCause(err)
		}
	}

	return connect.NewError(connect.CodeInternal, "internal error").WithCause(err)
}
