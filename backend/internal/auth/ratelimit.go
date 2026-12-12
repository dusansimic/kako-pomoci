package auth

import (
	"strings"
	"sync"
	"time"
)

// Limiter is an in-memory token bucket limiter with one bucket per key.
// Idle buckets are removed lazily, so memory stays bounded.
type Limiter struct {
	mu          sync.Mutex
	burst       float64
	perSecond   float64
	buckets     map[string]*bucket
	now         func() time.Time
	lastCleanup time.Time
}

type bucket struct {
	tokens float64
	last   time.Time
}

// NewLimiter returns a limiter that allows burst events at once and refills
// perMinute events every minute.
func NewLimiter(burst int, perMinute float64) *Limiter {
	return newLimiter(burst, perMinute, time.Now)
}

func newLimiter(burst int, perMinute float64, now func() time.Time) *Limiter {
	return &Limiter{
		burst:       float64(burst),
		perSecond:   perMinute / 60,
		buckets:     make(map[string]*bucket),
		now:         now,
		lastCleanup: now(),
	}
}

// Allow takes one token from the bucket of key. It returns false when the
// bucket is empty.
func (l *Limiter) Allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.now()
	l.cleanup(now)
	return l.take(key, now)
}

func (l *Limiter) take(key string, now time.Time) bool {
	b, ok := l.buckets[key]
	if !ok {
		b = &bucket{tokens: l.burst, last: now}
		l.buckets[key] = b
	}
	b.tokens = min(l.burst, b.tokens+now.Sub(b.last).Seconds()*l.perSecond)
	b.last = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}

// peek reports whether key has a token, without taking it.
func (l *Limiter) peek(key string, now time.Time) bool {
	b, ok := l.buckets[key]
	if !ok {
		return true
	}
	return min(l.burst, b.tokens+now.Sub(b.last).Seconds()*l.perSecond) >= 1
}

// cleanup drops buckets that are full again. It runs at most once a minute.
// The caller holds the lock.
func (l *Limiter) cleanup(now time.Time) {
	if now.Sub(l.lastCleanup) < time.Minute {
		return
	}
	l.lastCleanup = now
	for k, b := range l.buckets {
		if b.tokens+now.Sub(b.last).Seconds()*l.perSecond >= l.burst {
			delete(l.buckets, k)
		}
	}
}

// Len returns the number of tracked keys (for tests and metrics).
func (l *Limiter) Len() int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(l.buckets)
}

// LoginLimiter limits login attempts per client IP and per username.
type LoginLimiter struct {
	ip   *Limiter
	user *Limiter
}

// NewLoginLimiter returns a limiter with 5 attempts per minute for each IP
// and for each username.
func NewLoginLimiter() *LoginLimiter {
	return NewLoginLimiterRate(5)
}

// NewLoginLimiterRate returns a limiter with perMinute attempts per minute
// (and the same burst) for each IP and for each username.
func NewLoginLimiterRate(perMinute int) *LoginLimiter {
	return &LoginLimiter{
		ip:   NewLimiter(perMinute, float64(perMinute)),
		user: NewLimiter(perMinute, float64(perMinute)),
	}
}

// Allow records one attempt. It returns false when the IP or the username
// has used all attempts. The username is compared case-insensitively.
func (l *LoginLimiter) Allow(ip, username string) bool {
	username = strings.ToLower(strings.TrimSpace(username))

	// Check both before taking from either: a blocked username must not
	// drain the budget of an innocent IP, and the other way around.
	l.ip.mu.Lock()
	defer l.ip.mu.Unlock()
	l.user.mu.Lock()
	defer l.user.mu.Unlock()

	now := l.ip.now()
	l.ip.cleanup(now)
	l.user.cleanup(now)
	if !l.ip.peek(ip, now) || !l.user.peek(username, now) {
		return false
	}
	return l.ip.take(ip, now) && l.user.take(username, now)
}
