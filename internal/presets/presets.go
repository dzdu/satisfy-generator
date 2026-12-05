// Package presets stores shareable scene presets as small JSON files.
//
// Files are accessed through an os.Root, so an id can never point outside the presets directory.
package presets

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"regexp"
	"sync"
	"time"
)

// Errors returned by the store.
var (
	ErrInvalid  = errors.New("invalid preset")
	ErrNotFound = errors.New("preset not found")
)

var (
	idRe    = regexp.MustCompile(`^[a-z0-9]{6,16}$`)
	sceneRe = regexp.MustCompile(`^[a-z]{2,20}$`)
)

const (
	idAlphabet = "abcdefghijkmnpqrstuvwxyz23456789"
	idLen      = 8
	attempts   = 5
	dirPerm    = 0o750
	filePerm   = 0o600
	maxFile    = 64 << 10 // stored presets are < 16 KB; never read more than this
)

// Preset is what the frontend saves: a scene id, its parameters, global settings and the seed.
type Preset struct {
	Scene   string          `json:"scene"`
	Params  json.RawMessage `json:"params"`
	Global  json.RawMessage `json:"global,omitempty"`
	Seed    int64           `json:"seed"`
	Created time.Time       `json:"created"`
}

// Validate checks the scene id and that params (and global, if present) are JSON objects.
func (p *Preset) Validate() error {
	if !sceneRe.MatchString(p.Scene) || !isObject(p.Params) || (len(p.Global) > 0 && !isObject(p.Global)) {
		return ErrInvalid
	}
	return nil
}

func isObject(raw json.RawMessage) bool {
	var m map[string]any
	return len(raw) > 0 && json.Unmarshal(raw, &m) == nil
}

// Store keeps presets in a directory.
type Store struct {
	mu   sync.Mutex
	root *os.Root
}

// Open creates dir if needed and opens it as the store root.
func Open(dir string) (*Store, error) {
	if err := os.MkdirAll(dir, dirPerm); err != nil {
		return nil, fmt.Errorf("presets dir: %w", err)
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, fmt.Errorf("presets dir: %w", err)
	}
	return &Store{root: root}, nil
}

// Close releases the directory handle.
func (s *Store) Close() error {
	if err := s.root.Close(); err != nil {
		return fmt.Errorf("close presets dir: %w", err)
	}
	return nil
}

// Create validates p, stamps it and stores it under a new random id.
func (s *Store) Create(p Preset) (string, error) {
	if err := p.Validate(); err != nil {
		return "", err
	}
	p.Created = time.Now().UTC()
	data, err := json.Marshal(p)
	if err != nil {
		return "", fmt.Errorf("encode preset: %w", err)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for range attempts {
		id, err := newID()
		if err != nil {
			return "", err
		}
		err = s.write(id+".json", data)
		if errors.Is(err, fs.ErrExist) {
			continue
		}
		if err != nil {
			return "", err
		}
		return id, nil
	}
	return "", errors.New("presets: could not find a free id")
}

func (s *Store) write(name string, data []byte) error {
	f, err := s.root.OpenFile(name, os.O_WRONLY|os.O_CREATE|os.O_EXCL, filePerm)
	if err != nil {
		return fmt.Errorf("create preset: %w", err)
	}
	if _, err := f.Write(data); err != nil {
		_ = f.Close()
		_ = s.root.Remove(name)
		return fmt.Errorf("write preset: %w", err)
	}
	if err := f.Close(); err != nil {
		_ = s.root.Remove(name)
		return fmt.Errorf("close preset: %w", err)
	}
	return nil
}

// Get returns the stored JSON of preset id.
func (s *Store) Get(id string) ([]byte, error) {
	if !idRe.MatchString(id) {
		return nil, ErrNotFound
	}
	f, err := s.root.Open(id + ".json")
	if err != nil {
		return nil, ErrNotFound
	}
	defer func() { _ = f.Close() }()
	data, err := io.ReadAll(io.LimitReader(f, maxFile))
	if err != nil {
		return nil, fmt.Errorf("read preset: %w", err)
	}
	return data, nil
}

func newID() (string, error) {
	b := make([]byte, idLen)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("random id: %w", err)
	}
	for i := range b {
		b[i] = idAlphabet[int(b[i])%len(idAlphabet)]
	}
	return string(b), nil
}
