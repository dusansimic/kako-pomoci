package auth

import (
	"net/http"
	"time"
)

// Cookies builds and reads the session cookie.
type Cookies struct {
	Name   string
	Secure bool
}

// New returns the session cookie for token, valid until expires.
func (c Cookies) New(token string, expires time.Time) *http.Cookie {
	return &http.Cookie{
		Name:     c.Name,
		Value:    token,
		Path:     "/",
		Expires:  expires,
		HttpOnly: true,
		Secure:   c.Secure,
		SameSite: http.SameSiteLaxMode,
	}
}

// Clear returns a cookie that deletes the session cookie in the browser.
func (c Cookies) Clear() *http.Cookie {
	return &http.Cookie{
		Name:     c.Name,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		Expires:  time.Unix(0, 0),
		HttpOnly: true,
		Secure:   c.Secure,
		SameSite: http.SameSiteLaxMode,
	}
}

// Token returns the session token from the values of the Cookie request
// header. The second result is false when the cookie is missing.
func (c Cookies) Token(cookieHeaders []string) (string, bool) {
	req := http.Request{Header: http.Header{"Cookie": cookieHeaders}}
	ck, err := req.Cookie(c.Name)
	if err != nil || ck.Value == "" {
		return "", false
	}
	return ck.Value, true
}
