package netutil_test

import (
	"net/netip"
	"testing"

	"github.com/dusansimic/kako-pomoci/backend/internal/netutil"
)

func TestClientIP(t *testing.T) {
	t.Parallel()
	trusted := []netip.Prefix{netip.MustParsePrefix("10.0.0.0/8"), netip.MustParsePrefix("::1/128")}

	tests := []struct {
		name, remote, xff, want string
	}{
		{"direct, no header", "203.0.113.9:5000", "", "203.0.113.9"},
		{"untrusted peer ignores header", "203.0.113.9:5000", "1.2.3.4", "203.0.113.9"},
		{"trusted peer uses header", "10.1.2.3:5000", "198.51.100.7", "198.51.100.7"},
		{"right-most untrusted wins", "10.1.2.3:5000", "6.6.6.6, 198.51.100.7, 10.9.9.9", "198.51.100.7"},
		{"spoofed left entry ignored", "10.1.2.3:5000", "6.6.6.6, 198.51.100.7", "198.51.100.7"},
		{"all trusted gives first", "10.1.2.3:5000", "10.5.5.5, 10.6.6.6", "10.5.5.5"},
		{"garbage in chain falls back to peer", "10.1.2.3:5000", "1.2.3.4, garbage", "10.1.2.3"},
		{"ipv6 peer", "[::1]:80", "2001:db8::1", "2001:db8::1"},
		{"ipv4-mapped", "[::ffff:10.0.0.1]:80", "198.51.100.7", "198.51.100.7"},
		{"no port", "203.0.113.9", "", "203.0.113.9"},
		{"unparseable peer", "weird", "1.2.3.4", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			got := netutil.ClientIP(tt.remote, tt.xff, trusted)
			if tt.want == "" {
				if got.IsValid() {
					t.Fatalf("got %v, want invalid", got)
				}
				return
			}
			if got.String() != tt.want {
				t.Fatalf("got %v, want %s", got, tt.want)
			}
		})
	}
}
