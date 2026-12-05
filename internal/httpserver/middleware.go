package httpserver

import (
	"log"
	"net"
	"net/http"
	"path"
	"strings"
	"time"
)

const csp = "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; " +
	"img-src 'self' data:; media-src 'self' blob:; connect-src 'self' https://faro-collector-prod-eu-north-0.grafana.net; " +
	"object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'"

const permissionsPolicy = "camera=(), microphone=(), geolocation=(), payment=(), usb=()"

// cacheHeaders: HTML, JS and CSS are always revalidated (cheap 304s), so a release never mixes new HTML with old
// scripts; images may be cached for an hour.
func cacheHeaders(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch path.Ext(r.URL.Path) {
		case "", ".html", ".js", ".css":
			w.Header().Set("Cache-Control", "no-cache")
		default:
			w.Header().Set("Cache-Control", "public, max-age=3600")
		}
		h.ServeHTTP(w, r)
	})
}

func securityHeaders(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("Content-Security-Policy", csp)
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Permissions-Policy", permissionsPolicy)
		h.ServeHTTP(w, r)
	})
}

type statusWriter struct {
	http.ResponseWriter
	code int
}

func (s *statusWriter) WriteHeader(c int) {
	s.code = c
	s.ResponseWriter.WriteHeader(c)
}

// logRequests logs API calls (not static files) with status and duration.
func logRequests(l *log.Logger, h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		sw := &statusWriter{ResponseWriter: w, code: http.StatusOK}
		h.ServeHTTP(sw, r)
		if strings.HasPrefix(r.URL.Path, "/api/") {
			l.Printf("%s %s %d %s", logSafe(r.Method), logSafe(r.URL.Path), sw.code, time.Since(start).Round(time.Millisecond))
		}
	})
}

// logSafe escapes line breaks so a request (e.g. a path with %0A) cannot forge extra log lines.
func logSafe(v string) string {
	v = strings.ReplaceAll(v, "\n", `\n`)
	return strings.ReplaceAll(v, "\r", `\r`)
}

func clientIP(r *http.Request, trustProxy bool) string {
	if v := r.Header.Get("X-Real-IP"); v != "" && trustProxy {
		return v
	}
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return host
	}
	return r.RemoteAddr
}
