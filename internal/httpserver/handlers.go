package httpserver

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"time"

	"github.com/dzdu/satisfy-generator/internal/convert"
	"github.com/dzdu/satisfy-generator/internal/presets"
)

func (s *server) health(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"version": s.opt.Version,
		"ffmpeg":  s.opt.Converter != nil && s.opt.Converter.FFmpeg != "",
	})
}

func (s *server) createPreset(w http.ResponseWriter, r *http.Request) {
	if !s.rate.Allow(clientIP(r, s.opt.TrustProxy)) {
		http.Error(w, "too many requests", http.StatusTooManyRequests)
		return
	}
	var p presets.Preset
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, presetBodyLimit)).Decode(&p); err != nil {
		http.Error(w, "bad json", http.StatusBadRequest)
		return
	}
	id, err := s.opt.Presets.Create(p)
	switch {
	case errors.Is(err, presets.ErrInvalid):
		http.Error(w, "bad preset", http.StatusBadRequest)
	case err != nil:
		s.opt.Logger.Printf("preset: %s", logSafe(err.Error()))
		http.Error(w, "storage error", http.StatusInternalServerError)
	default:
		writeJSON(w, http.StatusCreated, map[string]string{"id": id})
	}
}

func (s *server) getPreset(w http.ResponseWriter, r *http.Request) {
	data, err := s.opt.Presets.Get(r.PathValue("id"))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=86400, immutable")
	// Presets are validated JSON (presets.Validate on create) served as application/json with nosniff and a strict CSP.
	_, _ = w.Write(data) //nolint:gosec // G705: not HTML; see comment above

}

func (s *server) convert(w http.ResponseWriter, r *http.Request) {
	if s.opt.Converter == nil || s.opt.Converter.FFmpeg == "" {
		http.Error(w, convert.ErrUnavailable.Error(), http.StatusNotImplemented)
		return
	}
	if !s.rate.Allow(clientIP(r, s.opt.TrustProxy)) {
		http.Error(w, "too many requests", http.StatusTooManyRequests)
		return
	}
	if !s.acquire(w, r) {
		return
	}
	defer func() { <-s.sem }()
	res, err := s.opt.Converter.Convert(r.Context(), http.MaxBytesReader(w, r.Body, s.opt.MaxUpload))
	if err != nil {
		http.Error(w, err.Error(), convertStatus(err))
		return
	}
	defer func() { _ = res.Close() }()
	w.Header().Set("Content-Type", "video/mp4")
	w.Header().Set("Content-Disposition", `attachment; filename="satisfy.mp4"`)
	w.Header().Set("Content-Length", strconv.FormatInt(res.Size, 10))
	_, _ = io.Copy(w, res)
}

// acquire waits for a conversion slot; it answers the request itself when none frees up.
func (s *server) acquire(w http.ResponseWriter, r *http.Request) bool {
	t := time.NewTimer(queueWait)
	defer t.Stop()
	select {
	case s.sem <- struct{}{}:
		return true
	case <-t.C:
		http.Error(w, "server is busy, try again later", http.StatusServiceUnavailable)
	case <-r.Context().Done():
	}
	return false
}

func convertStatus(err error) int {
	switch {
	case errors.Is(err, convert.ErrTooLarge):
		return http.StatusRequestEntityTooLarge
	case errors.Is(err, convert.ErrEmpty):
		return http.StatusBadRequest
	case errors.Is(err, convert.ErrFailed):
		return http.StatusUnprocessableEntity
	default:
		return http.StatusInternalServerError
	}
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}
