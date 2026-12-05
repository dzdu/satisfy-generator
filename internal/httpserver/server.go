// Package httpserver wires the HTTP routes: static frontend, presets API and MP4 conversion.
package httpserver

import (
	"io/fs"
	"log"
	"net/http"
	"time"

	"github.com/dzdu/satisfy-generator/internal/convert"
	"github.com/dzdu/satisfy-generator/internal/presets"
	"github.com/dzdu/satisfy-generator/internal/ratelimit"
)

const (
	presetBodyLimit = 16 << 10
	queueWait       = 30 * time.Second
	ratePerMinute   = 30
)

// Options configure the handler.
type Options struct {
	Static     fs.FS // the web/ directory
	Presets    *presets.Store
	Converter  *convert.Converter
	MaxUpload  int64
	ConvertMax int
	TrustProxy bool
	Version    string // reported by /api/health
	Logger     *log.Logger
}

type server struct {
	opt  Options
	sem  chan struct{}
	rate *ratelimit.Limiter
}

// New returns the complete HTTP handler.
func New(opt Options) http.Handler {
	if opt.Logger == nil {
		opt.Logger = log.Default()
	}
	s := &server{opt: opt, sem: make(chan struct{}, max(1, opt.ConvertMax)), rate: ratelimit.New(ratePerMinute, time.Minute)}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", s.health)
	mux.HandleFunc("POST /api/presets", s.createPreset)
	mux.HandleFunc("GET /api/presets/{id}", s.getPreset)
	mux.HandleFunc("POST /api/convert", s.convert)
	mux.Handle("GET /", cacheHeaders(http.FileServerFS(opt.Static)))
	return logRequests(opt.Logger, securityHeaders(mux))
}
