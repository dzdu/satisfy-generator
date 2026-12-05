package presets

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestCreateGetRoundTrip(t *testing.T) {
	s, err := Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.Close() }()
	id, err := s.Create(Preset{Scene: "glass", Params: json.RawMessage(`{"coins":5}`), Seed: 42})
	if err != nil {
		t.Fatal(err)
	}
	if !idRe.MatchString(id) {
		t.Fatalf("bad id %q", id)
	}
	data, err := s.Get(id)
	if err != nil {
		t.Fatal(err)
	}
	var p Preset
	if err := json.Unmarshal(data, &p); err != nil || p.Scene != "glass" || p.Seed != 42 || p.Created.IsZero() {
		t.Fatalf("round trip lost data: %s (%v)", data, err)
	}
}

func TestValidation(t *testing.T) {
	s, err := Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.Close() }()
	bad := []Preset{
		{Scene: "Glass!", Params: json.RawMessage(`{}`)},
		{Scene: "glass", Params: json.RawMessage(`[1,2]`)},
		{Scene: "glass"},
		{Scene: "glass", Params: json.RawMessage(`{}`), Global: json.RawMessage(`"x"`)},
	}
	for i, p := range bad {
		if _, err := s.Create(p); !errors.Is(err, ErrInvalid) {
			t.Errorf("case %d: want ErrInvalid, got %v", i, err)
		}
	}
}

func TestGetRejectsTraversal(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "secret.json"), []byte(`{}`), 0o600); err != nil {
		t.Fatal(err)
	}
	s, err := Open(filepath.Join(dir, "presets"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.Close() }()
	for _, id := range []string{"../secret", "..%2fsecret", "", "ABCDEFGH", "missing1"} {
		if _, err := s.Get(id); !errors.Is(err, ErrNotFound) {
			t.Errorf("Get(%q) = %v, want ErrNotFound", id, err)
		}
	}
}
