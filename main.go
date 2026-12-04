// Command satisfy-generator serves the Satisfying Animation Generator web app.
//
// Everything visual runs in the browser. The server:
//   - serves the static frontend (embedded into the binary);
//   - stores shareable presets (POST/GET /api/presets);
//   - converts recorded WebM clips to MP4 (H.264/AAC) via ffmpeg (POST /api/convert).
package main

import (
	"context"
	"crypto/rand"
	"embed"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"regexp"
	"strconv"
	"sync"
	"syscall"
	"time"
)

//go:embed web
var webFS embed.FS

type config struct {
	addr       string
	dataDir    string
	maxUpload  int64
	convertMax int
	ffmpeg     string
}

func loadConfig() config {
	c := config{
		addr:       env("ADDR", ":8080"),
		dataDir:    env("DATA_DIR", "./data"),
		maxUpload:  int64(envInt("MAX_UPLOAD_MB", 300)) << 20,
		convertMax: envInt("CONVERT_CONCURRENCY", 2),
	}
	if p, err := exec.LookPath(env("FFMPEG", "ffmpeg")); err == nil {
		c.ffmpeg = p
	}
	return c
}

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func envInt(k string, def int) int {
	if v, err := strconv.Atoi(os.Getenv(k)); err == nil && v > 0 {
		return v
	}
	return def
}

type server struct {
	cfg  config
	sem  chan struct{}
	mu   sync.Mutex // guards preset writes
	rate *limiter
}

func main() {
	cfg := loadConfig()
	if err := os.MkdirAll(filepath.Join(cfg.dataDir, "presets"), 0o755); err != nil {
		log.Fatalf("data dir: %v", err)
	}
	s := &server{cfg: cfg, sem: make(chan struct{}, cfg.convertMax), rate: newLimiter(30, time.Minute)}

	sub, _ := fs.Sub(webFS, "web")
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", s.health)
	mux.HandleFunc("POST /api/presets", s.createPreset)
	mux.HandleFunc("GET /api/presets/{id}", s.getPreset)
	mux.HandleFunc("POST /api/convert", s.convert)
	mux.Handle("GET /", staticHandler(http.FileServerFS(sub)))

	srv := &http.Server{
		Addr:              cfg.addr,
		Handler:           logRequests(securityHeaders(mux)),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       5 * time.Minute,
		WriteTimeout:      10 * time.Minute,
		IdleTimeout:       2 * time.Minute,
	}

	go func() {
		log.Printf("listening on %s (ffmpeg: %v)", cfg.addr, cfg.ffmpeg != "")
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}

func (s *server) health(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "ffmpeg": s.cfg.ffmpeg != ""})
}

/* ---------- presets ---------- */

var idRe = regexp.MustCompile(`^[a-z0-9]{6,16}$`)

const idAlphabet = "abcdefghijkmnpqrstuvwxyz23456789"

func newID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = idAlphabet[int(b[i])%len(idAlphabet)]
	}
	return string(b)
}

type preset struct {
	Scene   string          `json:"scene"`
	Params  json.RawMessage `json:"params"`
	Global  json.RawMessage `json:"global,omitempty"`
	Seed    int64           `json:"seed"`
	Created time.Time       `json:"created"`
}

var sceneRe = regexp.MustCompile(`^[a-z]{2,20}$`)

func (s *server) createPreset(w http.ResponseWriter, r *http.Request) {
	if !s.rate.allow(clientIP(r)) {
		http.Error(w, "too many requests", http.StatusTooManyRequests)
		return
	}
	var p preset
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10))
	if err := dec.Decode(&p); err != nil {
		http.Error(w, "bad json", http.StatusBadRequest)
		return
	}
	if !sceneRe.MatchString(p.Scene) || len(p.Params) == 0 || !json.Valid(p.Params) || (len(p.Global) > 0 && !json.Valid(p.Global)) {
		http.Error(w, "bad preset", http.StatusBadRequest)
		return
	}
	// params and global must be JSON objects.
	var probe map[string]any
	if json.Unmarshal(p.Params, &probe) != nil || (len(p.Global) > 0 && json.Unmarshal(p.Global, &probe) != nil) {
		http.Error(w, "bad preset", http.StatusBadRequest)
		return
	}
	p.Created = time.Now().UTC()
	data, _ := json.Marshal(p)

	s.mu.Lock()
	defer s.mu.Unlock()
	for i := 0; i < 5; i++ {
		id := newID()
		path := filepath.Join(s.cfg.dataDir, "presets", id+".json")
		f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			log.Printf("preset write: %v", err)
			http.Error(w, "storage error", http.StatusInternalServerError)
			return
		}
		_, werr := f.Write(data)
		cerr := f.Close()
		if werr != nil || cerr != nil {
			os.Remove(path)
			http.Error(w, "storage error", http.StatusInternalServerError)
			return
		}
		writeJSON(w, http.StatusCreated, map[string]string{"id": id})
		return
	}
	http.Error(w, "id collision", http.StatusInternalServerError)
}

func (s *server) getPreset(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !idRe.MatchString(id) {
		http.NotFound(w, r)
		return
	}
	data, err := os.ReadFile(filepath.Join(s.cfg.dataDir, "presets", id+".json"))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=86400, immutable")
	_, _ = w.Write(data)
}

/* ---------- convert ---------- */

func (s *server) convert(w http.ResponseWriter, r *http.Request) {
	if s.cfg.ffmpeg == "" {
		http.Error(w, "ffmpeg is not installed on the server", http.StatusNotImplemented)
		return
	}
	if !s.rate.allow(clientIP(r)) {
		http.Error(w, "too many requests", http.StatusTooManyRequests)
		return
	}
	select {
	case s.sem <- struct{}{}:
		defer func() { <-s.sem }()
	case <-time.After(30 * time.Second):
		http.Error(w, "server is busy, try again later", http.StatusServiceUnavailable)
		return
	case <-r.Context().Done():
		return
	}

	tmp, err := os.MkdirTemp("", "zlp-*")
	if err != nil {
		http.Error(w, "tmp error", http.StatusInternalServerError)
		return
	}
	defer os.RemoveAll(tmp)
	in, out := filepath.Join(tmp, "in.bin"), filepath.Join(tmp, "out.mp4")

	f, err := os.Create(in)
	if err != nil {
		http.Error(w, "tmp error", http.StatusInternalServerError)
		return
	}
	n, err := io.Copy(f, http.MaxBytesReader(w, r.Body, s.cfg.maxUpload))
	f.Close()
	if err != nil {
		http.Error(w, "file too large or upload interrupted", http.StatusRequestEntityTooLarge)
		return
	}
	if n < 1024 {
		http.Error(w, "empty file", http.StatusBadRequest)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Minute)
	defer cancel()
	// 1080x1920, 60 fps cap, H.264 + AAC, faststart for instant playback in apps.
	cmd := exec.CommandContext(ctx, s.cfg.ffmpeg,
		"-hide_banner", "-loglevel", "error", "-y",
		"-i", in,
		"-t", "180",
		"-vf", "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,fps=60,format=yuv420p",
		"-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-profile:v", "high",
		"-c:a", "aac", "-b:a", "192k", "-ar", "48000",
		"-movflags", "+faststart",
		out,
	)
	if msg, err := cmd.CombinedOutput(); err != nil {
		log.Printf("ffmpeg: %v: %s", err, msg)
		http.Error(w, "ffmpeg could not process the file", http.StatusUnprocessableEntity)
		return
	}
	res, err := os.Open(out)
	if err != nil {
		http.Error(w, "no output", http.StatusInternalServerError)
		return
	}
	defer res.Close()
	st, _ := res.Stat()
	w.Header().Set("Content-Type", "video/mp4")
	w.Header().Set("Content-Disposition", `attachment; filename="zalipalka.mp4"`)
	w.Header().Set("Content-Length", strconv.FormatInt(st.Size(), 10))
	_, _ = io.Copy(w, res)
}

/* ---------- helpers ---------- */

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func staticHandler(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// HTML, JS and CSS are always revalidated (cheap 304s): a release must never mix new HTML with old scripts.
		if ext := filepath.Ext(r.URL.Path); r.URL.Path == "/" || ext == ".html" || ext == ".js" || ext == ".css" {
			w.Header().Set("Cache-Control", "no-cache")
		} else {
			w.Header().Set("Cache-Control", "public, max-age=3600")
		}
		h.ServeHTTP(w, r)
	})
}

func securityHeaders(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("Content-Security-Policy",
			"default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'")
		h.ServeHTTP(w, r)
	})
}

type statusWriter struct {
	http.ResponseWriter
	code int
}

func (s *statusWriter) WriteHeader(c int) { s.code = c; s.ResponseWriter.WriteHeader(c) }

func logRequests(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t := time.Now()
		sw := &statusWriter{ResponseWriter: w, code: 200}
		h.ServeHTTP(sw, r)
		if len(r.URL.Path) > 4 && r.URL.Path[:5] == "/api/" {
			log.Printf("%s %s %d %s", r.Method, r.URL.Path, sw.code, time.Since(t).Round(time.Millisecond))
		}
	})
}

func clientIP(r *http.Request) string {
	if v := r.Header.Get("X-Real-IP"); v != "" && os.Getenv("TRUST_PROXY") == "1" {
		return v
	}
	host := r.RemoteAddr
	for i := len(host) - 1; i >= 0; i-- {
		if host[i] == ':' {
			return host[:i]
		}
	}
	return host
}

// limiter is a tiny fixed-window per-key rate limiter.
type limiter struct {
	mu     sync.Mutex
	n      int
	window time.Duration
	hits   map[string]*bucket
}

type bucket struct {
	start time.Time
	n     int
}

func newLimiter(n int, window time.Duration) *limiter {
	return &limiter{n: n, window: window, hits: map[string]*bucket{}}
}

func (l *limiter) allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	if len(l.hits) > 10000 {
		for k, b := range l.hits {
			if now.Sub(b.start) > l.window {
				delete(l.hits, k)
			}
		}
	}
	b := l.hits[key]
	if b == nil || now.Sub(b.start) > l.window {
		l.hits[key] = &bucket{start: now, n: 1}
		return true
	}
	b.n++
	return b.n <= l.n
}
