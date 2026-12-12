// Package netutil has helpers for client IP detection.
package netutil

import (
	"context"
	"net"
	"net/netip"
	"strings"
)

// ClientIP returns the client address. remoteAddr is the peer address
// ("host:port" or "host"). forwardedFor is the X-Forwarded-For header value.
// The header counts only when the peer is in trusted. Then the right-most
// address that is not itself a trusted proxy is the client. The result is
// invalid (zero) when the peer address cannot be parsed.
func ClientIP(remoteAddr, forwardedFor string, trusted []netip.Prefix) netip.Addr {
	peer := parseAddr(remoteAddr)
	if !peer.IsValid() || forwardedFor == "" || !contains(trusted, peer) {
		return peer
	}

	parts := strings.Split(forwardedFor, ",")
	for i := len(parts) - 1; i >= 0; i-- {
		addr := parseAddr(strings.TrimSpace(parts[i]))
		if !addr.IsValid() {
			// Garbage in the chain: do not trust anything left of it.
			return peer
		}
		if !contains(trusted, addr) {
			return addr
		}
	}
	// Every hop is a trusted proxy: the left-most one is the best guess.
	if first := parseAddr(strings.TrimSpace(parts[0])); first.IsValid() {
		return first
	}
	return peer
}

func contains(prefixes []netip.Prefix, a netip.Addr) bool {
	for _, p := range prefixes {
		if p.Contains(a) {
			return true
		}
	}
	return false
}

func parseAddr(s string) netip.Addr {
	if s == "" {
		return netip.Addr{}
	}
	if host, _, err := net.SplitHostPort(s); err == nil {
		s = host
	}
	s = strings.Trim(s, "[]")
	a, err := netip.ParseAddr(s)
	if err != nil {
		return netip.Addr{}
	}
	return a.Unmap().WithZone("")
}

type ipKey struct{}

// WithIP stores the client IP in ctx.
func WithIP(ctx context.Context, ip netip.Addr) context.Context {
	return context.WithValue(ctx, ipKey{}, ip)
}

// IPFromContext returns the client IP stored by [WithIP].
func IPFromContext(ctx context.Context) netip.Addr {
	ip, _ := ctx.Value(ipKey{}).(netip.Addr)
	return ip
}
