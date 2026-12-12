package main

import (
	"bufio"
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"

	"golang.org/x/term"

	"github.com/dusansimic/kako-pomoci/backend/internal/audit"
	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
	"github.com/dusansimic/kako-pomoci/backend/internal/db"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
)

const minPasswordLen = 10

// userCmd runs `kakopomoci user create ...`.
func userCmd(args []string, stdin *os.File, stdout io.Writer) error {
	if len(args) == 0 || args[0] != "create" {
		return errors.New("usage: kakopomoci user create --role admin|coordinator --username U --email E [--display-name N]")
	}

	fs := flag.NewFlagSet("user create", flag.ContinueOnError)
	role := fs.String("role", "", "admin or coordinator")
	username := fs.String("username", "", "username (3-64 characters)")
	email := fs.String("email", "", "e-mail address")
	displayName := fs.String("display-name", "", "display name (default: username)")
	if err := fs.Parse(args[1:]); err != nil {
		return err
	}

	userRole := sqlc.UserRole(*role)
	if userRole != sqlc.UserRoleAdmin && userRole != sqlc.UserRoleCoordinator {
		return errors.New("--role must be admin or coordinator")
	}
	if len(*username) < 3 || len(*username) > 64 {
		return errors.New("--username must have 3 to 64 characters")
	}
	if !strings.Contains(*email, "@") {
		return errors.New("--email must be an e-mail address")
	}
	name := *displayName
	if name == "" {
		name = *username
	}

	cfg, err := loadDBConfig()
	if err != nil {
		return err
	}

	password, err := readPassword(stdin, stdout)
	if err != nil {
		return err
	}
	if len(password) < minPasswordLen {
		return fmt.Errorf("password must have at least %d characters", minPasswordLen)
	}
	hash, err := auth.HashPassword(password)
	if err != nil {
		return err
	}

	ctx := context.Background()
	pool, err := db.NewPool(ctx, cfg)
	if err != nil {
		return err
	}
	defer pool.Close()

	var created sqlc.User
	err = db.WithTx(ctx, pool, func(q *sqlc.Queries) error {
		var err error
		created, err = q.CreateUser(ctx, sqlc.CreateUserParams{
			Username:     *username,
			Email:        *email,
			DisplayName:  name,
			Role:         userRole,
			PasswordHash: &hash,
		})
		if err != nil {
			return err
		}
		return audit.Write(ctx, q, "user.create", "user", created.ID, map[string]any{
			"username": created.Username, "email": created.Email, "role": string(created.Role), "source": "cli",
		})
	})
	if err != nil {
		return fmt.Errorf("create user: %w", err)
	}
	_, _ = fmt.Fprintf(stdout, "created %s user %q (%s)\n", created.Role, created.Username, created.ID)
	return nil
}

func loadDBConfig() (string, error) {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return "", errors.New("DATABASE_URL is not set")
	}
	return url, nil
}

// readPassword reads the password from stdin. On a terminal it asks twice
// without echo. A pipe gives one line.
func readPassword(stdin *os.File, stdout io.Writer) (string, error) {
	if term.IsTerminal(int(stdin.Fd())) {
		_, _ = fmt.Fprint(stdout, "Password: ")
		first, err := term.ReadPassword(int(stdin.Fd()))
		_, _ = fmt.Fprintln(stdout)
		if err != nil {
			return "", fmt.Errorf("read password: %w", err)
		}
		_, _ = fmt.Fprint(stdout, "Repeat password: ")
		second, err := term.ReadPassword(int(stdin.Fd()))
		_, _ = fmt.Fprintln(stdout)
		if err != nil {
			return "", fmt.Errorf("read password: %w", err)
		}
		if string(first) != string(second) {
			return "", errors.New("passwords do not match")
		}
		return string(first), nil
	}

	line, err := bufio.NewReader(stdin).ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return "", fmt.Errorf("read password: %w", err)
	}
	return strings.TrimRight(line, "\r\n"), nil
}
