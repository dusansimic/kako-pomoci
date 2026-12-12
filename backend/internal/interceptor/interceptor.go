// Package interceptor has the Connect server interceptors, in the order they
// must be installed: Recover, Logging, Auth, then validation, then ErrorMapper.
package interceptor

import (
	"context"
	"errors"
	"log/slog"
	"net/netip"
	"runtime/debug"
	"time"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
	"github.com/dusansimic/kako-pomoci/backend/internal/netutil"
	"github.com/dusansimic/kako-pomoci/backend/internal/rpcerr"
	"github.com/dusansimic/kako-pomoci/backend/internal/rpcmeta"
)

// Recover turns a panic in a handler into an Internal error.
func Recover(log *slog.Logger) connect.ServerInterceptor {
	return func(next connect.ServerFunc) connect.ServerFunc {
		return func(ctx context.Context, spec connect.Spec, stream connect.ServerStream) (err error) {
			defer func() {
				if r := recover(); r != nil {
					log.ErrorContext(ctx, "panic in handler",
						"procedure", spec.Procedure, "panic", r, "stack", string(debug.Stack()))
					err = connect.NewError(connect.CodeInternal, "internal error")
				}
			}()
			return next(ctx, spec, stream)
		}
	}
}

// callState lets the Logging interceptor (outer) see what the Auth
// interceptor (inner) learned.
type callState struct {
	userID uuid.UUID
}

type callStateKey struct{}

// Logging logs one JSON line per call: procedure, code, duration and user id.
// The server side cause of an Internal or Unknown error is logged too, but
// never sent to the client.
func Logging(log *slog.Logger) connect.ServerInterceptor {
	return func(next connect.ServerFunc) connect.ServerFunc {
		return func(ctx context.Context, spec connect.Spec, stream connect.ServerStream) error {
			start := time.Now()
			state := &callState{}
			err := next(context.WithValue(ctx, callStateKey{}, state), spec, stream)

			code := connect.CodeOf(err)
			attrs := []any{
				"procedure", spec.Procedure,
				"code", code.String(),
				"duration_ms", float64(time.Since(start).Microseconds()) / 1000,
			}
			if state.userID != uuid.Nil {
				attrs = append(attrs, "user_id", state.userID.String())
			}

			level := slog.LevelInfo
			if err != nil {
				switch code { //nolint:exhaustive // other codes are client errors
				case connect.CodeInternal, connect.CodeUnknown, connect.CodeDataLoss:
					level = slog.LevelError
					attrs = append(attrs, "err", err.Error())
					if cause := errors.Unwrap(err); cause != nil {
						attrs = append(attrs, "cause", cause.Error())
					}
				default:
					level = slog.LevelWarn
				}
			}
			log.Log(ctx, level, "rpc", attrs...)
			return err
		}
	}
}

// AuthConfig configures [Auth].
type AuthConfig struct {
	Sessions       *auth.Sessions
	Cookies        auth.Cookies
	TrustedProxies []netip.Prefix
}

// Auth checks the required_role of the method. A method without that option
// is denied (fail closed). Non-public methods need a valid session cookie.
// The interceptor puts the client IP and the principal into the context.
func Auth(cfg AuthConfig) connect.ServerInterceptor {
	return func(next connect.ServerFunc) connect.ServerFunc {
		return func(ctx context.Context, spec connect.Spec, stream connect.ServerStream) error {
			required, ok := rpcmeta.RequiredRole(spec.Procedure)
			if !ok {
				return connect.NewError(connect.CodePermissionDenied, "method is not available")
			}

			info, _ := connect.CallInfoForServerContext(ctx)
			var cookieHeaders []string
			if info != nil {
				ctx = netutil.WithIP(ctx, netutil.ClientIP(info.PeerAddr, info.RequestHeader().Get("X-Forwarded-For"), cfg.TrustedProxies))
				cookieHeaders = info.RequestHeader().Values("Cookie")
			}

			if required == kakopomociv1.RequiredRole_REQUIRED_ROLE_PUBLIC {
				return next(ctx, spec, stream)
			}

			token, ok := cfg.Cookies.Token(cookieHeaders)
			if !ok {
				return connect.NewError(connect.CodeUnauthenticated, "sign in required")
			}
			principal, err := cfg.Sessions.Lookup(ctx, token)
			if errors.Is(err, auth.ErrNoSession) {
				return connect.NewError(connect.CodeUnauthenticated, "sign in required")
			}
			if err != nil {
				return rpcerr.Map(err)
			}
			if st, ok := ctx.Value(callStateKey{}).(*callState); ok {
				st.userID = principal.UserID
			}
			if !auth.Allows(principal.Role, required) {
				return connect.NewError(connect.CodePermissionDenied, "not allowed")
			}
			return next(auth.WithPrincipal(ctx, principal), spec, stream)
		}
	}
}

// ErrorMapper is the innermost interceptor. It converts plain errors of the
// handler (database errors, for example) to Connect errors with [rpcerr.Map].
func ErrorMapper() connect.ServerInterceptor {
	return func(next connect.ServerFunc) connect.ServerFunc {
		return func(ctx context.Context, spec connect.Spec, stream connect.ServerStream) error {
			return rpcerr.Map(next(ctx, spec, stream))
		}
	}
}

// UserAgent returns the User-Agent of the current call, cut to 512 bytes.
func UserAgent(ctx context.Context) string {
	info, ok := connect.CallInfoForServerContext(ctx)
	if !ok {
		return ""
	}
	ua := info.RequestHeader().Get("User-Agent")
	if len(ua) > 512 {
		ua = ua[:512]
	}
	return ua
}
