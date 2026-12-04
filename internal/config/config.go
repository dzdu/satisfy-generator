// Package config reads the server configuration from environment variables.
package config

import (
	"os"
	"os/exec"
	"strconv"
)

// Config is the runtime configuration of the server.
type Config struct {
	Addr       string // listen address
	DataDir    string // where presets are stored
	MaxUpload  int64  // max upload size for /api/convert, bytes
	ConvertMax int    // max concurrent ffmpeg conversions
	FFmpeg     string // resolved ffmpeg path, "" when not installed
	TrustProxy bool   // take the client IP from X-Real-IP
}

// FromEnv builds a Config from the process environment.
func FromEnv() Config {
	c := Config{
		Addr:       String("ADDR", ":8080"),
		DataDir:    String("DATA_DIR", "./data"),
		MaxUpload:  int64(Int("MAX_UPLOAD_MB", 300)) << 20,
		ConvertMax: Int("CONVERT_CONCURRENCY", 2),
		TrustProxy: os.Getenv("TRUST_PROXY") == "1",
	}
	if p, err := exec.LookPath(String("FFMPEG", "ffmpeg")); err == nil {
		c.FFmpeg = p
	}
	return c
}

// String returns the variable k, or def when it is unset or empty.
func String(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

// Int returns the positive integer variable k, or def when it is unset or invalid.
func Int(k string, def int) int {
	if v, err := strconv.Atoi(os.Getenv(k)); err == nil && v > 0 {
		return v
	}
	return def
}
