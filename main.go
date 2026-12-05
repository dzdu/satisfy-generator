// Command satisfy-generator serves the Satisfying Animation Generator web app.
//
// Everything visual runs in the browser. The server serves the embedded frontend, stores shareable presets
// (POST/GET /api/presets) and converts recordings to MP4 with ffmpeg (POST /api/convert).
package main

import (
	"context"
	"embed"
	"errors"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/dzdu/satisfy-generator/internal/config"
	"github.com/dzdu/satisfy-generator/internal/convert"
	"github.com/dzdu/satisfy-generator/internal/httpserver"
	"github.com/dzdu/satisfy-generator/internal/presets"
)

//go:embed web
var webFS embed.FS

// version is set at build time: -ldflags "-X main.version=1.2.3".
var version = "dev"

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	cfg := config.FromEnv()
	static, err := fs.Sub(webFS, "web")
	if err != nil {
		return err
	}
	store, err := presets.Open(filepath.Join(cfg.DataDir, "presets"))
	if err != nil {
		return err
	}
	defer func() { _ = store.Close() }()

	srv := &http.Server{
		Addr: cfg.Addr,
		Handler: httpserver.New(httpserver.Options{
			Static: static, Presets: store, Converter: &convert.Converter{FFmpeg: cfg.FFmpeg, Log: log.Printf},
			MaxUpload: cfg.MaxUpload, ConvertMax: cfg.ConvertMax, TrustProxy: cfg.TrustProxy, Version: version,
		}),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       5 * time.Minute,
		WriteTimeout:      10 * time.Minute,
		IdleTimeout:       2 * time.Minute,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	errc := make(chan error, 1)
	go func() {
		log.Printf("satisfy-generator %s listening on %s (ffmpeg: %v)", version, cfg.Addr, cfg.FFmpeg != "")
		errc <- srv.ListenAndServe()
	}()
	select {
	case err := <-errc:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	case <-ctx.Done():
	}
	shutdown, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	return srv.Shutdown(shutdown)
}
