//go:build integration

package httpserver_test

import (
	"context"
	"errors"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/testutil"
)

func TestMain(m *testing.M) { os.Exit(testutil.Run(m)) }

func wantCode(t *testing.T, err error, want connect.Code) {
	t.Helper()
	if err == nil {
		t.Fatalf("no error, want code %v", want)
	}
	if got := connect.CodeOf(err); got != want {
		t.Fatalf("code = %v (err=%v), want %v", got, err, want)
	}
}

func exec(t *testing.T, s *testutil.Server, sql string, args ...any) {
	t.Helper()
	if _, err := s.Pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatalf("exec %q: %v", sql, err)
	}
}

func TestHealthAndReady(t *testing.T) {
	t.Parallel()
	s := testutil.NewServer(t)
	for _, path := range []string{"/healthz", "/readyz"} {
		resp, err := http.Get(s.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Errorf("%s: status %d", path, resp.StatusCode)
		}
	}
}

func TestCrossOriginPostIsRejected(t *testing.T) {
	t.Parallel()
	s := testutil.NewServer(t)
	req, _ := http.NewRequest(http.MethodPost, s.URL+"/api/kakopomoci.v1.AuthService/Login", strings.NewReader(`{}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", "https://evil.example")
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", resp.StatusCode)
	}
}

func TestMeta(t *testing.T) {
	t.Parallel()
	s := testutil.NewServer(t)
	res, err := s.NewClient(t).Meta.GetVersion(context.Background(), &kakopomociv1.GetVersionRequest{})
	if err != nil || res.GetVersion() == "" {
		t.Fatalf("version = %q err=%v", res.GetVersion(), err)
	}
}

func TestLoginMeLogout(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := testutil.NewServer(t)
	s.CreateUser(t, "alice", sqlc.UserRoleCoordinator)
	c := s.NewClient(t)

	// No cookie: Unauthenticated.
	_, err := c.Auth.Me(ctx, &kakopomociv1.MeRequest{})
	wantCode(t, err, connect.CodeUnauthenticated)

	// Login by username; the email works too.
	res, err := c.Auth.Login(ctx, &kakopomociv1.LoginRequest{Login: "Alice", Password: testutil.TestPassword})
	if err != nil {
		t.Fatal(err)
	}
	if res.GetUser().GetUsername() != "alice" || res.GetUser().GetRole() != kakopomociv1.UserRole_USER_ROLE_COORDINATOR || !res.GetUser().GetHasPassword() {
		t.Fatalf("user = %v", res.GetUser())
	}
	ck := c.Cookie("kp_session")
	if ck == nil {
		t.Fatal("no session cookie")
	}

	me, err := c.Auth.Me(ctx, &kakopomociv1.MeRequest{})
	if err != nil || me.GetUser().GetUsername() != "alice" {
		t.Fatalf("me = %v err=%v", me, err)
	}
	var lastLogin int
	if err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM users WHERE username='alice' AND last_login_at IS NOT NULL`).Scan(&lastLogin); err != nil || lastLogin != 1 {
		t.Fatalf("last_login_at not set: %d %v", lastLogin, err)
	}

	c2 := s.NewClient(t)
	if _, err := c2.Auth.Login(ctx, &kakopomociv1.LoginRequest{Login: "alice@example.org", Password: testutil.TestPassword}); err != nil {
		t.Fatalf("login by email: %v", err)
	}

	// The DB keeps only a hash of the verifier.
	_, verifier, _ := strings.Cut(ck.Value, ".")
	var leaked int
	if err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM sessions WHERE encode(verifier_hash,'escape') = $1`, verifier).Scan(&leaked); err != nil || leaked != 0 {
		t.Fatalf("verifier stored in clear: %d %v", leaked, err)
	}

	// Logout revokes the session and clears the cookie.
	if _, err := c.Auth.Logout(ctx, &kakopomociv1.LogoutRequest{}); err != nil {
		t.Fatal(err)
	}
	if c.Cookie("kp_session") != nil {
		t.Fatal("cookie must be cleared")
	}
	_, err = c.Auth.Me(ctx, &kakopomociv1.MeRequest{})
	wantCode(t, err, connect.CodeUnauthenticated)

	// A saved copy of the old token is dead on the server too.
	info := func() context.Context {
		cctx, ci := connect.NewClientContext(ctx)
		ci.RequestHeader().Set("Cookie", "kp_session="+ck.Value)
		return cctx
	}()
	_, err = c.Auth.Me(info, &kakopomociv1.MeRequest{})
	wantCode(t, err, connect.CodeUnauthenticated)
}

func TestLoginFailures(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := testutil.NewServer(t)
	s.CreateUser(t, "bob", sqlc.UserRoleCoordinator)
	dis := s.CreateUser(t, "carol", sqlc.UserRoleCoordinator)
	exec(t, s, `UPDATE users SET disabled_at = now() WHERE id = $1`, dis.ID)

	tests := []struct{ name, login, password string }{
		{"wrong password", "bob", "wrong-password"},
		{"unknown user", "nobody", testutil.TestPassword},
		{"disabled user", "carol", testutil.TestPassword},
	}
	var messages []string
	for _, tt := range tests {
		_, err := s.NewClient(t).Auth.Login(ctx, &kakopomociv1.LoginRequest{Login: tt.login, Password: tt.password})
		wantCode(t, err, connect.CodeUnauthenticated)
		var ce *connect.Error
		if !errors.As(err, &ce) {
			t.Fatalf("%s: not a connect error", tt.name)
		}
		messages = append(messages, ce.Message())
	}
	if messages[0] != messages[1] || messages[1] != messages[2] {
		t.Fatalf("login errors must look the same: %q", messages)
	}
}

func TestLoginRateLimit(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := testutil.NewServer(t)
	c := s.NewClient(t)
	for i := range 5 {
		_, err := c.Auth.Login(ctx, &kakopomociv1.LoginRequest{Login: "user" + string(rune('a'+i)), Password: "x"})
		wantCode(t, err, connect.CodeUnauthenticated)
	}
	_, err := c.Auth.Login(ctx, &kakopomociv1.LoginRequest{Login: "userz", Password: "x"})
	wantCode(t, err, connect.CodeResourceExhausted)
}

func TestSessionExpiry(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := testutil.NewServer(t)
	s.CreateUser(t, "dave", sqlc.UserRoleCoordinator)
	me := &kakopomociv1.MeRequest{}

	t.Run("idle", func(t *testing.T) {
		c := s.LoginAs(t, "dave")
		if _, err := c.Auth.Me(ctx, me); err != nil {
			t.Fatal(err)
		}
		exec(t, s, `UPDATE sessions SET last_seen_at = now() - interval '13 hours'`)
		_, err := c.Auth.Me(ctx, me)
		wantCode(t, err, connect.CodeUnauthenticated)
	})

	t.Run("absolute", func(t *testing.T) {
		c := s.LoginAs(t, "dave")
		exec(t, s, `UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE revoked_at IS NULL`)
		_, err := c.Auth.Me(ctx, me)
		wantCode(t, err, connect.CodeUnauthenticated)
	})

	t.Run("touch only when older than a minute", func(t *testing.T) {
		c := s.LoginAs(t, "dave")
		exec(t, s, `UPDATE sessions SET last_seen_at = now() - interval '2 hours' WHERE revoked_at IS NULL AND expires_at > now()`)
		if _, err := c.Auth.Me(ctx, me); err != nil {
			t.Fatal(err)
		}
		var age time.Duration
		q := `SELECT now() - max(last_seen_at) FROM sessions WHERE revoked_at IS NULL AND expires_at > now()`
		if err := s.Pool.QueryRow(ctx, q).Scan(&age); err != nil || age > time.Minute {
			t.Fatalf("last_seen_at was not refreshed: age=%v err=%v", age, err)
		}

		// A fresh session (seen seconds ago) is not written again.
		exec(t, s, `UPDATE sessions SET last_seen_at = now() - interval '10 seconds' WHERE revoked_at IS NULL AND expires_at > now()`)
		var before time.Time
		if err := s.Pool.QueryRow(ctx, `SELECT max(last_seen_at) FROM sessions WHERE revoked_at IS NULL AND expires_at > now()`).Scan(&before); err != nil {
			t.Fatal(err)
		}
		if _, err := c.Auth.Me(ctx, me); err != nil {
			t.Fatal(err)
		}
		var after time.Time
		if err := s.Pool.QueryRow(ctx, `SELECT max(last_seen_at) FROM sessions WHERE revoked_at IS NULL AND expires_at > now()`).Scan(&after); err != nil {
			t.Fatal(err)
		}
		if !after.Equal(before) {
			t.Fatalf("last_seen_at changed within a minute: %v -> %v", before, after)
		}
	})
}

func TestBadCookieValues(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := testutil.NewServer(t)
	u := s.CreateUser(t, "erin", sqlc.UserRoleCoordinator)
	good := s.SessionCookie(t, u.ID) // "kp_session=<id>.<verifier>"
	idPart, _, _ := strings.Cut(strings.TrimPrefix(good, "kp_session="), ".")

	for _, cookie := range []string{
		"kp_session=garbage",
		"kp_session=" + idPart + ".AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", // right id, wrong verifier
		"kp_session=" + uuid.NewString() + ".AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
		"other=1",
	} {
		cctx, ci := connect.NewClientContext(ctx)
		ci.RequestHeader().Set("Cookie", cookie)
		_, err := s.NewClient(t).Auth.Me(cctx, &kakopomociv1.MeRequest{})
		wantCode(t, err, connect.CodeUnauthenticated)
	}

	cctx, ci := connect.NewClientContext(ctx)
	ci.RequestHeader().Set("Cookie", good)
	if _, err := s.NewClient(t).Auth.Me(cctx, &kakopomociv1.MeRequest{}); err != nil {
		t.Fatalf("good cookie: %v", err)
	}
}

func TestSessionsListAndRevoke(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := testutil.NewServer(t)
	s.CreateUser(t, "frank", sqlc.UserRoleCoordinator)
	s.CreateUser(t, "root", sqlc.UserRoleAdmin)

	a, b := s.LoginAs(t, "frank"), s.LoginAs(t, "frank")

	list, err := a.Auth.ListMySessions(ctx, &kakopomociv1.ListMySessionsRequest{PageSize: 10})
	if err != nil || len(list.GetSessions()) != 2 {
		t.Fatalf("sessions = %v err=%v", list.GetSessions(), err)
	}
	var other, current string
	for _, ss := range list.GetSessions() {
		if ss.GetCurrent() {
			current = ss.GetId()
		} else {
			other = ss.GetId()
		}
	}
	if current == "" || other == "" {
		t.Fatalf("current=%q other=%q", current, other)
	}

	// A user cannot revoke the session of someone else.
	admin := s.LoginAs(t, "root")
	adminSessions, _ := admin.Auth.ListMySessions(ctx, &kakopomociv1.ListMySessionsRequest{PageSize: 10})
	_, err = a.Auth.RevokeMySession(ctx, &kakopomociv1.RevokeMySessionRequest{SessionId: adminSessions.GetSessions()[0].GetId()})
	wantCode(t, err, connect.CodeNotFound)

	// Revoke the other own session.
	if _, err := a.Auth.RevokeMySession(ctx, &kakopomociv1.RevokeMySessionRequest{SessionId: other}); err != nil {
		t.Fatal(err)
	}
	_, err = b.Auth.Me(ctx, &kakopomociv1.MeRequest{})
	wantCode(t, err, connect.CodeUnauthenticated)
	if _, err := a.Auth.Me(ctx, &kakopomociv1.MeRequest{}); err != nil {
		t.Fatalf("current session must live: %v", err)
	}

	// Admin revokes the current session of frank.
	all, err := admin.Admin.ListSessions(ctx, &kakopomociv1.ListSessionsRequest{PageSize: 50})
	if err != nil {
		t.Fatal(err)
	}
	if len(all.GetSessions()) != 2 { // frank (1 left) + root
		t.Fatalf("admin sees %d sessions, want 2", len(all.GetSessions()))
	}
	if _, err := admin.Admin.RevokeSession(ctx, &kakopomociv1.RevokeSessionRequest{SessionId: current}); err != nil {
		t.Fatal(err)
	}
	_, err = a.Auth.Me(ctx, &kakopomociv1.MeRequest{})
	wantCode(t, err, connect.CodeUnauthenticated)

	// The revoked session is listed only with include_revoked.
	active, err := admin.Admin.ListSessions(ctx, &kakopomociv1.ListSessionsRequest{PageSize: 50})
	if err != nil {
		t.Fatal(err)
	}
	withRevoked, err := admin.Admin.ListSessions(ctx, &kakopomociv1.ListSessionsRequest{PageSize: 50, IncludeRevoked: true})
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, sess := range withRevoked.GetSessions() {
		if sess.GetId() == current && sess.GetRevokedAt() != nil {
			found = true
		}
	}
	if !found || len(withRevoked.GetSessions()) <= len(active.GetSessions()) {
		t.Fatalf("include_revoked: found=%v active=%d all=%d", found, len(active.GetSessions()), len(withRevoked.GetSessions()))
	}

	_, err = admin.Admin.RevokeSession(ctx, &kakopomociv1.RevokeSessionRequest{SessionId: uuid.NewString()})
	wantCode(t, err, connect.CodeNotFound)

	// RevokeUserSessions.
	f1, f2 := s.LoginAs(t, "frank"), s.LoginAs(t, "frank")
	var frankID string
	_ = s.Pool.QueryRow(ctx, `SELECT id::text FROM users WHERE username='frank'`).Scan(&frankID)
	res, err := admin.Admin.RevokeUserSessions(ctx, &kakopomociv1.RevokeUserSessionsRequest{UserId: frankID})
	if err != nil || res.GetRevokedCount() != 2 {
		t.Fatalf("revoked = %v err=%v", res.GetRevokedCount(), err)
	}
	for _, c := range []*testutil.Client{f1, f2} {
		_, err = c.Auth.Me(ctx, &kakopomociv1.MeRequest{})
		wantCode(t, err, connect.CodeUnauthenticated)
	}
}

func TestChangePasswordRevokesOtherSessions(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := testutil.NewServer(t)
	s.CreateUser(t, "gina", sqlc.UserRoleCoordinator)
	a, b := s.LoginAs(t, "gina"), s.LoginAs(t, "gina")

	// Wrong current password.
	_, err := a.Auth.ChangePassword(ctx, &kakopomociv1.ChangePasswordRequest{CurrentPassword: "wrong", NewPassword: "a-new-password-1"})
	wantCode(t, err, connect.CodeInvalidArgument)

	if _, err := a.Auth.ChangePassword(ctx, &kakopomociv1.ChangePasswordRequest{
		CurrentPassword: testutil.TestPassword, NewPassword: "a-new-password-1", RevokeOtherSessions: true,
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := a.Auth.Me(ctx, &kakopomociv1.MeRequest{}); err != nil {
		t.Fatalf("own session must live: %v", err)
	}
	_, err = b.Auth.Me(ctx, &kakopomociv1.MeRequest{})
	wantCode(t, err, connect.CodeUnauthenticated)

	_, err = s.NewClient(t).Auth.Login(ctx, &kakopomociv1.LoginRequest{Login: "gina", Password: testutil.TestPassword})
	wantCode(t, err, connect.CodeUnauthenticated)
	if _, err := s.NewClient(t).Auth.Login(ctx, &kakopomociv1.LoginRequest{Login: "gina", Password: "a-new-password-1"}); err != nil {
		t.Fatalf("login with new password: %v", err)
	}
}

func TestDisableUserKillsSessions(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := testutil.NewServer(t)
	s.CreateUser(t, "root", sqlc.UserRoleAdmin)
	target := s.CreateUser(t, "hank", sqlc.UserRoleCoordinator)
	admin := s.LoginAs(t, "root")
	hank := s.LoginAs(t, "hank")

	if _, err := hank.Auth.Me(ctx, &kakopomociv1.MeRequest{}); err != nil {
		t.Fatal(err)
	}
	disabled := true
	res, err := admin.Admin.UpdateUser(ctx, &kakopomociv1.UpdateUserRequest{Id: target.ID.String(), Disabled: &disabled})
	if err != nil || res.GetUser().GetDisabledAt() == nil {
		t.Fatalf("disable: %v %v", res, err)
	}
	_, err = hank.Auth.Me(ctx, &kakopomociv1.MeRequest{})
	wantCode(t, err, connect.CodeUnauthenticated)
	_, err = s.NewClient(t).Auth.Login(ctx, &kakopomociv1.LoginRequest{Login: "hank", Password: testutil.TestPassword})
	wantCode(t, err, connect.CodeUnauthenticated)

	// Enable again: login works.
	disabled = false
	if _, err := admin.Admin.UpdateUser(ctx, &kakopomociv1.UpdateUserRequest{Id: target.ID.String(), Disabled: &disabled}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.NewClient(t).Auth.Login(ctx, &kakopomociv1.LoginRequest{Login: "hank", Password: testutil.TestPassword}); err != nil {
		t.Fatalf("login after enable: %v", err)
	}
}

func TestRoleChangeRevokesSessions(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := testutil.NewServer(t)
	s.CreateUser(t, "root", sqlc.UserRoleAdmin)
	target := s.CreateUser(t, "ivan", sqlc.UserRoleAdmin)
	admin := s.LoginAs(t, "root")
	ivan := s.LoginAs(t, "ivan")

	role := kakopomociv1.UserRole_USER_ROLE_COORDINATOR
	if _, err := admin.Admin.UpdateUser(ctx, &kakopomociv1.UpdateUserRequest{Id: target.ID.String(), Role: &role}); err != nil {
		t.Fatal(err)
	}
	_, err := ivan.Auth.Me(ctx, &kakopomociv1.MeRequest{})
	wantCode(t, err, connect.CodeUnauthenticated)

	// An unchanged role does not revoke.
	ivan = s.LoginAs(t, "ivan")
	if _, err := admin.Admin.UpdateUser(ctx, &kakopomociv1.UpdateUserRequest{Id: target.ID.String(), Role: &role}); err != nil {
		t.Fatal(err)
	}
	if _, err := ivan.Auth.Me(ctx, &kakopomociv1.MeRequest{}); err != nil {
		t.Fatalf("same role must keep sessions: %v", err)
	}
}

func TestLastAdminGuard(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := testutil.NewServer(t)
	root := s.CreateUser(t, "root", sqlc.UserRoleAdmin)
	admin := s.LoginAs(t, "root")

	disabled := true
	_, err := admin.Admin.UpdateUser(ctx, &kakopomociv1.UpdateUserRequest{Id: root.ID.String(), Disabled: &disabled})
	wantCode(t, err, connect.CodeFailedPrecondition)

	role := kakopomociv1.UserRole_USER_ROLE_COORDINATOR
	_, err = admin.Admin.UpdateUser(ctx, &kakopomociv1.UpdateUserRequest{Id: root.ID.String(), Role: &role})
	wantCode(t, err, connect.CodeFailedPrecondition)

	_, err = admin.Admin.UpdateUser(ctx, &kakopomociv1.UpdateUserRequest{Id: uuid.NewString(), Disabled: &disabled})
	wantCode(t, err, connect.CodeNotFound)
}

func TestAdminUsersAndAudit(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := testutil.NewServer(t)
	root := s.CreateUser(t, "root", sqlc.UserRoleAdmin)
	admin := s.LoginAs(t, "root")

	pw := "temporary-pass-1"
	created, err := admin.Admin.CreateUser(ctx, &kakopomociv1.CreateUserRequest{
		Username: "newbie", Email: "newbie@example.org", DisplayName: "New Bie",
		Role: kakopomociv1.UserRole_USER_ROLE_COORDINATOR, Password: &pw,
	})
	if err != nil {
		t.Fatal(err)
	}
	newID := created.GetUser().GetId()
	if !created.GetUser().GetHasPassword() {
		t.Fatal("has_password must be true")
	}

	// The new user can sign in.
	if _, err := s.NewClient(t).Auth.Login(ctx, &kakopomociv1.LoginRequest{Login: "newbie", Password: pw}); err != nil {
		t.Fatalf("new user login: %v", err)
	}

	// Duplicate username (case-insensitive) and email: AlreadyExists.
	_, err = admin.Admin.CreateUser(ctx, &kakopomociv1.CreateUserRequest{
		Username: "NEWBIE", Email: "other@example.org", DisplayName: "x", Role: kakopomociv1.UserRole_USER_ROLE_COORDINATOR,
	})
	wantCode(t, err, connect.CodeAlreadyExists)

	// Google-only user: no password, cannot sign in with a password.
	g, err := admin.Admin.CreateUser(ctx, &kakopomociv1.CreateUserRequest{
		Username: "googler", Email: "googler@example.org", DisplayName: "G", Role: kakopomociv1.UserRole_USER_ROLE_COORDINATOR,
	})
	if err != nil || g.GetUser().GetHasPassword() {
		t.Fatalf("google-only user: %v %v", g, err)
	}
	_, err = s.NewClient(t).Auth.Login(ctx, &kakopomociv1.LoginRequest{Login: "googler", Password: "anything-long-1"})
	wantCode(t, err, connect.CodeUnauthenticated)

	// Validation runs: bad username pattern.
	_, err = admin.Admin.CreateUser(ctx, &kakopomociv1.CreateUserRequest{
		Username: "bad name!", Email: "x@example.org", DisplayName: "x", Role: kakopomociv1.UserRole_USER_ROLE_COORDINATOR,
	})
	wantCode(t, err, connect.CodeInvalidArgument)

	// ResetPassword revokes sessions and changes the password.
	newbie := s.NewClient(t)
	if _, err := newbie.Auth.Login(ctx, &kakopomociv1.LoginRequest{Login: "newbie", Password: pw}); err != nil {
		t.Fatal(err)
	}
	if _, err := admin.Admin.ResetPassword(ctx, &kakopomociv1.ResetPasswordRequest{Id: newID, NewPassword: "reset-password-22"}); err != nil {
		t.Fatal(err)
	}
	_, err = newbie.Auth.Me(ctx, &kakopomociv1.MeRequest{})
	wantCode(t, err, connect.CodeUnauthenticated)
	if _, err := s.NewClient(t).Auth.Login(ctx, &kakopomociv1.LoginRequest{Login: "newbie", Password: "reset-password-22"}); err != nil {
		t.Fatalf("login after reset: %v", err)
	}
	_, err = admin.Admin.ResetPassword(ctx, &kakopomociv1.ResetPasswordRequest{Id: uuid.NewString(), NewPassword: "reset-password-22"})
	wantCode(t, err, connect.CodeNotFound)

	// ListUsers pagination: 3 users, pages of 2, newest first.
	var seen []string
	token := ""
	for range 5 {
		page, err := admin.Admin.ListUsers(ctx, &kakopomociv1.ListUsersRequest{PageSize: 2, PageToken: token})
		if err != nil {
			t.Fatal(err)
		}
		for _, u := range page.GetUsers() {
			seen = append(seen, u.GetUsername())
		}
		if token = page.GetNextPageToken(); token == "" {
			break
		}
	}
	if strings.Join(seen, ",") != "googler,newbie,root" {
		t.Fatalf("users = %v", seen)
	}
	filtered, err := admin.Admin.ListUsers(ctx, &kakopomociv1.ListUsersRequest{PageSize: 10, Query: "NEWB"})
	if err != nil || len(filtered.GetUsers()) != 1 {
		t.Fatalf("query filter: %v %v", filtered, err)
	}
	_, err = admin.Admin.ListUsers(ctx, &kakopomociv1.ListUsersRequest{PageSize: 10, PageToken: "!!!"})
	wantCode(t, err, connect.CodeInvalidArgument)

	// Audit: CreateUser wrote a row in the same tx, with the actor and no secret.
	var n int
	if err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM audit_log WHERE action='user.create' AND entity_id = $1 AND user_id = $2`, uuid.MustParse(newID), root.ID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("audit rows for user.create = %d err=%v", n, err)
	}
	var data string
	_ = s.Pool.QueryRow(ctx, `SELECT data::text FROM audit_log WHERE action='user.create' AND entity_id = $1`, uuid.MustParse(newID)).Scan(&data)
	if strings.Contains(data, pw) || strings.Contains(data, "argon2") {
		t.Fatalf("audit data leaks the password: %s", data)
	}

	log, err := admin.Admin.ListAuditLog(ctx, &kakopomociv1.ListAuditLogRequest{PageSize: 50, EntityId: &newID})
	if err != nil {
		t.Fatal(err)
	}
	actions := map[string]bool{}
	for _, e := range log.GetEntries() {
		actions[e.GetAction()] = true
		if e.GetUsername() != "root" {
			t.Errorf("entry %d username = %q", e.GetId(), e.GetUsername())
		}
	}
	if !actions["user.create"] || !actions["user.reset_password"] {
		t.Fatalf("actions = %v", actions)
	}

	action := "user.create"
	page1, err := admin.Admin.ListAuditLog(ctx, &kakopomociv1.ListAuditLogRequest{PageSize: 1, Action: &action})
	if err != nil || len(page1.GetEntries()) != 1 || page1.GetNextPageToken() == "" {
		t.Fatalf("audit page 1: %v %v", page1, err)
	}
	page2, err := admin.Admin.ListAuditLog(ctx, &kakopomociv1.ListAuditLogRequest{PageSize: 1, Action: &action, PageToken: page1.GetNextPageToken()})
	if err != nil || len(page2.GetEntries()) != 1 || page2.GetEntries()[0].GetId() >= page1.GetEntries()[0].GetId() {
		t.Fatalf("audit page 2: %v %v", page2, err)
	}
}
