package ratelimit

import (
	"strconv"
	"testing"
	"time"
)

func TestLimitAndWindow(t *testing.T) {
	clock := time.Unix(0, 0)
	l := New(3, time.Minute)
	l.now = func() time.Time { return clock }
	for i := 0; i < 3; i++ {
		if !l.Allow("a") {
			t.Fatalf("event %d should be allowed", i+1)
		}
	}
	if l.Allow("a") {
		t.Fatal("4th event in the window must be refused")
	}
	if !l.Allow("b") {
		t.Fatal("keys are independent")
	}
	clock = clock.Add(61 * time.Second)
	if !l.Allow("a") {
		t.Fatal("a new window must reset the count")
	}
}

func TestSweepBoundsMemory(t *testing.T) {
	clock := time.Unix(0, 0)
	l := New(1, time.Second)
	l.now = func() time.Time { return clock }
	for i := 0; i <= maxKeys; i++ {
		l.Allow(strconv.Itoa(i))
	}
	clock = clock.Add(2 * time.Second)
	l.Allow("fresh")
	if len(l.hits) != 1 {
		t.Fatalf("expired keys were not swept: %d left", len(l.hits))
	}
}
