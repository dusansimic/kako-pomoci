package auth

import (
	"strconv"
	"testing"
	"time"
)

func TestLimiterBucket(t *testing.T) {
	t.Parallel()
	now := time.Unix(1_000_000, 0)
	l := newLimiter(5, 5, func() time.Time { return now })

	for i := range 5 {
		if !l.Allow("k") {
			t.Fatalf("attempt %d must pass", i+1)
		}
	}
	if l.Allow("k") {
		t.Fatal("6th attempt must fail")
	}
	if !l.Allow("other") {
		t.Fatal("other key has its own bucket")
	}

	now = now.Add(11 * time.Second) // refill is 1 per 12 s
	if l.Allow("k") {
		t.Fatal("not refilled yet")
	}
	now = now.Add(2 * time.Second)
	if !l.Allow("k") {
		t.Fatal("one token must be back")
	}
	if l.Allow("k") {
		t.Fatal("only one token was refilled")
	}
}

func TestLimiterCleanup(t *testing.T) {
	t.Parallel()
	now := time.Unix(1_000_000, 0)
	l := newLimiter(5, 5, func() time.Time { return now })
	for i := range 100 {
		l.Allow("key" + strconv.Itoa(i))
	}
	if l.Len() != 100 {
		t.Fatalf("len = %d", l.Len())
	}
	now = now.Add(2 * time.Minute) // all buckets are full again
	l.Allow("fresh")
	if l.Len() != 1 {
		t.Fatalf("len after cleanup = %d, want 1", l.Len())
	}
}

func TestLoginLimiter(t *testing.T) {
	t.Parallel()
	now := time.Unix(1_000_000, 0)
	l := &LoginLimiter{
		ip:   newLimiter(5, 5, func() time.Time { return now }),
		user: newLimiter(5, 5, func() time.Time { return now }),
	}

	// One username from many IPs: blocked by the username bucket.
	for i := range 5 {
		if !l.Allow("10.0.0."+strconv.Itoa(i+1), "Admin") {
			t.Fatalf("attempt %d must pass", i+1)
		}
	}
	if l.Allow("10.0.0.9", "admin") {
		t.Fatal("username bucket is empty (case-insensitive)")
	}
	// The blocked attempt must not have drained the IP bucket.
	if !l.Allow("10.0.0.9", "someone-else") {
		t.Fatal("innocent IP must still pass")
	}

	// One IP with many usernames: blocked by the IP bucket.
	for i := range 5 {
		if !l.Allow("192.0.2.1", "user"+strconv.Itoa(i)) {
			t.Fatalf("ip attempt %d must pass", i+1)
		}
	}
	if l.Allow("192.0.2.1", "usery") {
		t.Fatal("ip bucket is empty")
	}
}

func TestLoginLimiterRate(t *testing.T) {
	t.Parallel()
	l := NewLoginLimiterRate(50)
	for i := range 50 {
		if !l.Allow("192.0.2.7", "user"+strconv.Itoa(i)) {
			t.Fatalf("attempt %d must pass with a rate of 50", i+1)
		}
	}
	if l.Allow("192.0.2.7", "another") {
		t.Fatal("attempt 51 must be blocked")
	}
	if !NewLoginLimiter().Allow("192.0.2.8", "x") {
		t.Fatal("default limiter must allow the first attempt")
	}
}
