package config

import "testing"

func TestDefaultsAndOverrides(t *testing.T) {
	t.Setenv("ADDR", "")
	t.Setenv("MAX_UPLOAD_MB", "nope")
	t.Setenv("CONVERT_CONCURRENCY", "5")
	t.Setenv("TRUST_PROXY", "1")
	c := FromEnv()
	if c.Addr != ":8080" {
		t.Errorf("Addr = %q, want default", c.Addr)
	}
	if c.MaxUpload != 300<<20 {
		t.Errorf("MaxUpload = %d, want default 300 MB", c.MaxUpload)
	}
	if c.ConvertMax != 5 || !c.TrustProxy {
		t.Errorf("overrides not applied: %+v", c)
	}
	t.Setenv("CONVERT_CONCURRENCY", "-3")
	if Int("CONVERT_CONCURRENCY", 2) != 2 {
		t.Error("negative values must fall back to the default")
	}
}
