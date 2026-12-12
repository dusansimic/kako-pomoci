//go:build integration

package httpserver_test

import (
	"context"
	"testing"

	connect "connectrpc.com/connect/v2"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/dynamicpb"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/rpcmeta"
	"github.com/dusansimic/kako-pomoci/backend/internal/testutil"
)

// TestRoleMatrix calls every method of every service of package
// kakopomoci.v1 with no session, a coordinator and an admin. An error other
// than Unauthenticated or PermissionDenied (a validation error or
// Unimplemented, for example) means that the auth interceptor let the call
// through.
func TestRoleMatrix(t *testing.T) {
	t.Parallel()
	s := testutil.NewServer(t)
	coordinator := s.CreateUser(t, "coord", sqlc.UserRoleCoordinator)
	admin := s.CreateUser(t, "root", sqlc.UserRoleAdmin)

	type actor struct {
		name   string
		role   sqlc.UserRole
		cookie func() string // a fresh session per call: Logout would kill a shared one
	}
	actors := []actor{
		{"none", "", func() string { return "" }},
		{"coordinator", sqlc.UserRoleCoordinator, func() string { return s.SessionCookie(t, coordinator.ID) }},
		{"admin", sqlc.UserRoleAdmin, func() string { return s.SessionCookie(t, admin.ID) }},
	}

	client := s.NewClient(t)

	var methods int
	protoregistry.GlobalFiles.RangeFiles(func(fd protoreflect.FileDescriptor) bool {
		if fd.Package() != "kakopomoci.v1" {
			return true
		}
		for i := range fd.Services().Len() {
			svc := fd.Services().Get(i)
			for j := range svc.Methods().Len() {
				md := svc.Methods().Get(j)
				methods++
				procedure := "/" + string(svc.FullName()) + "/" + string(md.Name())

				required, ok := rpcmeta.RequiredRole(procedure)
				if !ok {
					t.Errorf("%s has no required_role", procedure)
					continue
				}
				if md.IsStreamingClient() || md.IsStreamingServer() {
					t.Errorf("%s: streaming methods are not covered by this test", procedure)
					continue
				}

				for _, a := range actors {
					wantAllowed := allowed(a.role, required)

					ctx, info := connect.NewClientContext(context.Background())
					if c := a.cookie(); c != "" {
						info.RequestHeader().Set("Cookie", c)
					}
					spec := connect.Spec{StreamType: connect.StreamTypeUnary, Schema: md, Procedure: procedure}
					err := client.Conn.CallUnary(ctx, spec, dynamicpb.NewMessage(md.Input()), dynamicpb.NewMessage(md.Output()))

					code := connect.CodeOf(err)
					denied := err != nil && (code == connect.CodeUnauthenticated || code == connect.CodePermissionDenied)
					switch {
					case wantAllowed && denied:
						t.Errorf("%s as %s: want allowed, got %v", procedure, a.name, err)
					case !wantAllowed && !denied:
						t.Errorf("%s as %s: want denied, got %v", procedure, a.name, err)
					case !wantAllowed && a.role == "" && code != connect.CodeUnauthenticated:
						t.Errorf("%s as %s: code = %v, want Unauthenticated", procedure, a.name, code)
					case !wantAllowed && a.role != "" && code != connect.CodePermissionDenied:
						t.Errorf("%s as %s: code = %v, want PermissionDenied", procedure, a.name, code)
					}
				}
			}
		}
		return true
	})
	if methods < 40 {
		t.Fatalf("only %d methods found; is the registry complete?", methods)
	}
	t.Logf("checked %d methods x %d actors", methods, len(actors))
}

// allowed is the expected outcome, written down independently of auth.Allows.
func allowed(role sqlc.UserRole, required kakopomociv1.RequiredRole) bool {
	switch required {
	case kakopomociv1.RequiredRole_REQUIRED_ROLE_PUBLIC:
		return true
	case kakopomociv1.RequiredRole_REQUIRED_ROLE_ANY_USER, kakopomociv1.RequiredRole_REQUIRED_ROLE_COORDINATOR:
		return role == sqlc.UserRoleCoordinator || role == sqlc.UserRoleAdmin
	case kakopomociv1.RequiredRole_REQUIRED_ROLE_ADMIN:
		return role == sqlc.UserRoleAdmin
	default:
		return false
	}
}
