package convert

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os/exec"
	"strings"
	"testing"
)

func TestUnavailable(t *testing.T) {
	c := &Converter{}
	if _, err := c.Convert(context.Background(), strings.NewReader("x")); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("want ErrUnavailable, got %v", err)
	}
}

func TestRejectsTinyInput(t *testing.T) {
	c := &Converter{FFmpeg: "/bin/false"}
	if _, err := c.Convert(context.Background(), strings.NewReader("tiny")); !errors.Is(err, ErrEmpty) {
		t.Fatalf("want ErrEmpty, got %v", err)
	}
}

func TestFFmpegFailure(t *testing.T) {
	c := &Converter{FFmpeg: "/bin/false", Log: func(string, ...any) {}}
	_, err := c.Convert(context.Background(), bytes.NewReader(make([]byte, 4096)))
	if !errors.Is(err, ErrFailed) {
		t.Fatalf("want ErrFailed, got %v", err)
	}
}

func TestRealConversion(t *testing.T) {
	ff, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg not installed")
	}
	// 1 s test pattern with a tone, encoded as WebM like a browser recording.
	src := exec.Command(ff, "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=360x640:rate=30", "-f", "lavfi", "-i", "sine",
		"-t", "1", "-c:v", "libvpx", "-c:a", "libopus", "-f", "webm", "-")
	webm, err := src.Output()
	if err != nil {
		t.Skipf("cannot build a test clip: %v", err)
	}
	res, err := (&Converter{FFmpeg: ff}).Convert(context.Background(), bytes.NewReader(webm))
	if err != nil {
		t.Fatal(err)
	}
	head := make([]byte, 12)
	if _, err := io.ReadFull(res, head); err != nil || string(head[4:8]) != "ftyp" {
		t.Fatalf("output is not MP4: %q %v", head, err)
	}
	if err := res.Close(); err != nil {
		t.Fatal(err)
	}
}
