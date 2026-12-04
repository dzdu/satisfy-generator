// Package convert turns a browser recording (WebM or MP4) into a 1080×1920 H.264/AAC MP4 with ffmpeg.
package convert

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"time"
)

// Errors that map to client-facing HTTP statuses.
var (
	ErrUnavailable = errors.New("ffmpeg is not installed on the server")
	ErrTooLarge    = errors.New("file too large or upload interrupted")
	ErrEmpty       = errors.New("empty file")
	ErrFailed      = errors.New("ffmpeg could not process the file")
)

const (
	minInput = 1 << 10
	timeout  = 8 * time.Minute
	maxClip  = "180" // seconds
	filter   = "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,fps=60,format=yuv420p"
)

// Converter runs ffmpeg conversions in a scratch directory.
type Converter struct {
	FFmpeg string // absolute ffmpeg path; empty disables conversion
	Log    func(format string, args ...any)
}

// Result is a converted file; call Close to delete it.
type Result struct {
	*os.File
	Size int64
	dir  string
}

// Close closes and removes the converted file and its scratch directory.
func (r *Result) Close() error {
	err := r.File.Close()
	if rmErr := os.RemoveAll(r.dir); err == nil {
		err = rmErr
	}
	return err
}

// Convert reads the recording from in and returns the MP4.
func (c *Converter) Convert(ctx context.Context, in io.Reader) (*Result, error) {
	if c.FFmpeg == "" {
		return nil, ErrUnavailable
	}
	dir, err := os.MkdirTemp("", "zlp-*")
	if err != nil {
		return nil, fmt.Errorf("scratch dir: %w", err)
	}
	res, err := c.run(ctx, dir, in)
	if err != nil {
		_ = os.RemoveAll(dir)
		return nil, err
	}
	return res, nil
}

func (c *Converter) run(ctx context.Context, dir string, in io.Reader) (*Result, error) {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, fmt.Errorf("scratch dir: %w", err)
	}
	defer func() { _ = root.Close() }()
	if err := save(root, "in.bin", in); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	// The binary is the configured ffmpeg and every argument is a constant or a path inside our scratch dir.
	cmd := exec.CommandContext(ctx, c.FFmpeg, args(filepath.Join(dir, "in.bin"), filepath.Join(dir, "out.mp4"))...) //nolint:gosec // see comment above
	if msg, err := cmd.CombinedOutput(); err != nil {
		if c.Log != nil {
			c.Log("ffmpeg: %v: %s", err, msg)
		}
		return nil, ErrFailed
	}
	f, err := root.Open("out.mp4")
	if err != nil {
		return nil, ErrFailed
	}
	st, err := f.Stat()
	if err != nil {
		_ = f.Close()
		return nil, fmt.Errorf("stat output: %w", err)
	}
	return &Result{File: f, Size: st.Size(), dir: dir}, nil
}

func save(root *os.Root, name string, in io.Reader) error {
	f, err := root.Create(name)
	if err != nil {
		return fmt.Errorf("scratch file: %w", err)
	}
	n, err := io.Copy(f, in)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return ErrTooLarge
	}
	if n < minInput {
		return ErrEmpty
	}
	return nil
}

// args are the ffmpeg arguments: 1080x1920, 60 fps cap, H.264 + AAC, faststart for instant playback in apps.
func args(in, out string) []string {
	return []string{
		"-hide_banner", "-loglevel", "error", "-y",
		"-i", in,
		"-t", maxClip,
		"-vf", filter,
		"-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-profile:v", "high",
		"-c:a", "aac", "-b:a", "192k", "-ar", "48000",
		"-movflags", "+faststart",
		out,
	}
}
