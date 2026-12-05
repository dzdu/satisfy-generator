package httpserver

import (
	"encoding/json"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/dzdu/satisfy-generator/internal/convert"
	"github.com/dzdu/satisfy-generator/internal/presets"
)

func newTestServer(t *testing.T) *httptest.Server {
	t.Helper()
	store, err := presets.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	static := fstest.MapFS{
		"index.html": {Data: []byte("<!DOCTYPE html><title>t</title>")},
		"app.js":     {Data: []byte("console.log(1)")},
		"og.png":     {Data: []byte("png")},
	}
	h := New(Options{Static: static, Presets: store, Converter: &convert.Converter{}, Version: "1.2.3", MaxUpload: 1 << 20, ConvertMax: 1,
		Logger: log.New(io.Discard, "", 0)})
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv
}

type reply struct {
	code   int
	header http.Header
	body   []byte
}

// do sends one request and returns the status, headers and the whole body (already closed).
func do(t *testing.T, method, url, body string) reply {
	t.Helper()
	req, err := http.NewRequestWithContext(t.Context(), method, url, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = res.Body.Close() }()
	data, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	return reply{res.StatusCode, res.Header, data}
}

func TestHealthAndHeaders(t *testing.T) {
	srv := newTestServer(t)
	res := do(t, http.MethodGet, srv.URL+"/api/health", "")
	var body map[string]any
	if err := json.Unmarshal(res.body, &body); err != nil || body["ok"] != true || body["ffmpeg"] != false || body["version"] != "1.2.3" {
		t.Fatalf("health = %v (%v)", body, err)
	}
	h := res.header
	if !strings.Contains(h.Get("Content-Security-Policy"), "frame-ancestors 'none'") || h.Get("X-Content-Type-Options") != "nosniff" ||
		h.Get("X-Frame-Options") != "DENY" || h.Get("Permissions-Policy") == "" {
		t.Errorf("security headers missing: %v", h)
	}
}

func TestStaticCaching(t *testing.T) {
	srv := newTestServer(t)
	for path, want := range map[string]string{"/": "no-cache", "/app.js": "no-cache", "/og.png": "public, max-age=3600"} {
		if got := do(t, http.MethodGet, srv.URL+path, "").header.Get("Cache-Control"); got != want {
			t.Errorf("%s Cache-Control = %q, want %q", path, got, want)
		}
	}
}

func TestPresetRoundTrip(t *testing.T) {
	srv := newTestServer(t)
	res := do(t, http.MethodPost, srv.URL+"/api/presets", `{"scene":"maze","params":{"cols":12},"seed":7}`)
	if res.code != http.StatusCreated {
		t.Fatalf("create status %d", res.code)
	}
	var created map[string]string
	if err := json.Unmarshal(res.body, &created); err != nil {
		t.Fatal(err)
	}
	got := do(t, http.MethodGet, srv.URL+"/api/presets/"+created["id"], "")
	if got.code != http.StatusOK || !strings.Contains(string(got.body), `"maze"`) {
		t.Fatalf("get: %d %s", got.code, got.body)
	}
}

func TestPresetErrors(t *testing.T) {
	srv := newTestServer(t)
	cases := []struct {
		method, path, body string
		want               int
	}{
		{http.MethodPost, "/api/presets", `not json`, http.StatusBadRequest},
		{http.MethodPost, "/api/presets", `{"scene":"../x","params":{}}`, http.StatusBadRequest},
		{http.MethodPost, "/api/presets", `{"scene":"maze","params":{"x":"` + strings.Repeat("a", 20000) + `"}}`, http.StatusBadRequest},
		{http.MethodGet, "/api/presets/nothere1", "", http.StatusNotFound},
		{http.MethodPost, "/api/convert", "data", http.StatusNotImplemented},
	}
	for _, c := range cases {
		if res := do(t, c.method, srv.URL+c.path, c.body); res.code != c.want {
			t.Errorf("%s %s: status %d, want %d", c.method, c.path, res.code, c.want)
		}
	}
}

func TestClientIP(t *testing.T) {
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.RemoteAddr = "[2001:db8::1]:443"
	r.Header.Set("X-Real-IP", "9.9.9.9")
	if got := clientIP(r, false); got != "2001:db8::1" {
		t.Errorf("clientIP without proxy = %q", got)
	}
	if got := clientIP(r, true); got != "9.9.9.9" {
		t.Errorf("clientIP behind proxy = %q", got)
	}
}

func TestLogInjection(t *testing.T) {
	var buf strings.Builder
	h := logRequests(log.New(&buf, "", 0), http.NotFoundHandler())
	req := httptest.NewRequest(http.MethodGet, "/api/x%0Afake%0D%0Aline", nil)
	h.ServeHTTP(httptest.NewRecorder(), req)
	if got := strings.Count(buf.String(), "\n"); got != 1 {
		t.Fatalf("log must stay one line, got %q", buf.String())
	}
	if !strings.Contains(buf.String(), `/api/x\nfake\r\nline`) {
		t.Fatalf("line breaks not escaped: %q", buf.String())
	}
}
