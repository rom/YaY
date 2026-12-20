package server

import (
	"sync"
	"time"
)

// maxBuckets bounds the memory of the limiter. When it is reached, idle
// buckets are dropped; if all are busy, the table is reset (which errs on
// the side of letting requests through rather than growing without bound).
const maxBuckets = 10000

// rateLimiter is a token bucket per key (client IP): burst tokens, refilled
// at limit per window.
type rateLimiter struct {
	mu        sync.Mutex
	limit     float64
	window    time.Duration
	buckets   map[string]*bucket
	lastSweep time.Time
	now       func() time.Time
}

type bucket struct {
	tokens float64
	last   time.Time
}

// newRateLimiter allows limit events per window per key; limit 0 disables it.
func newRateLimiter(limit int, window time.Duration) *rateLimiter {
	return &rateLimiter{limit: float64(limit), window: window, buckets: map[string]*bucket{}, now: time.Now}
}

// Allow consumes one token of key and reports whether one was available.
func (l *rateLimiter) Allow(key string) bool {
	if l.limit <= 0 {
		return true
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	if now.Sub(l.lastSweep) > l.window || len(l.buckets) >= maxBuckets {
		l.sweep(now)
	}
	b := l.buckets[key]
	if b == nil {
		b = &bucket{tokens: l.limit, last: now}
		l.buckets[key] = b
	}
	b.tokens += now.Sub(b.last).Seconds() * l.limit / l.window.Seconds()
	if b.tokens > l.limit {
		b.tokens = l.limit
	}
	b.last = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}

// sweep drops buckets that have refilled completely. Caller holds l.mu.
func (l *rateLimiter) sweep(now time.Time) {
	l.lastSweep = now
	for k, b := range l.buckets {
		if now.Sub(b.last) >= l.window {
			delete(l.buckets, k)
		}
	}
	if len(l.buckets) >= maxBuckets {
		l.buckets = map[string]*bucket{}
	}
}
