// Package ratelimit is a small fixed-window, per-key rate limiter.
package ratelimit

import (
	"sync"
	"time"
)

// maxKeys bounds memory: past it, expired windows are swept on the next call.
const maxKeys = 10000

// Limiter allows at most N events per key in each window.
type Limiter struct {
	mu     sync.Mutex
	n      int
	window time.Duration
	now    func() time.Time
	hits   map[string]*bucket
}

type bucket struct {
	start time.Time
	n     int
}

// New returns a limiter allowing n events per key per window.
func New(n int, window time.Duration) *Limiter {
	return &Limiter{n: n, window: window, now: time.Now, hits: map[string]*bucket{}}
}

// Allow records one event for key and reports whether it is within the limit.
func (l *Limiter) Allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	if len(l.hits) > maxKeys {
		l.sweep(now)
	}
	b := l.hits[key]
	if b == nil || now.Sub(b.start) > l.window {
		l.hits[key] = &bucket{start: now, n: 1}
		return true
	}
	b.n++
	return b.n <= l.n
}

func (l *Limiter) sweep(now time.Time) {
	for k, b := range l.hits {
		if now.Sub(b.start) > l.window {
			delete(l.hits, k)
		}
	}
}
