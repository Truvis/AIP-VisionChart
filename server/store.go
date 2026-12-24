// Storage: one directory per diagram, one gzip file per version, plus a small meta.json.
//
//	<data>/diagrams/<id>/meta.json        title, current revision, list of versions
//	<data>/diagrams/<id>/v/<rev>.json.gz  the document as it was saved at that revision
//	<data>/trash/<id>/                    deleted diagrams, same layout
//
// Plain files keep backup and recovery simple: copy the directory, or read a version with zcat. Every
// write goes to a temporary file that is synced and renamed, so a crash leaves the old file or the new
// one, never half of one. All paths are opened through os.Root, which refuses to leave the data
// directory even if an id were ever wrong.
package main

import (
	"bytes"
	"compress/gzip"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

var (
	errNotFound = errors.New("not found")
	errBadDoc   = errors.New("not a VisionChart diagram")
	errTooMany  = errors.New("too many diagrams")
	idPattern   = regexp.MustCompile(`^[a-f0-9]{16}$`)
)

// conflictError reports that the diagram moved on since the client last read it.
type conflictError struct{ Current Meta }

func (conflictError) Error() string { return "the diagram was changed in the meantime" }

// Version describes one stored state of a diagram.
type Version struct {
	Rev   int       `json:"rev"`
	Time  time.Time `json:"time"`           // when it was last written
	Since time.Time `json:"since"`          // when this stretch of autosaves began
	Bytes int       `json:"bytes"`          // uncompressed size
	Pages int       `json:"pages"`          // number of pages
	Items int       `json:"items"`          // shapes and connectors
	Auto  bool      `json:"auto,omitempty"` // autosave, merged and pruned; false = saved by hand
	Note  string    `json:"note,omitempty"` // name given by the user; such versions are kept
}

// Meta is meta.json: everything the lists need without opening a document.
type Meta struct {
	ID       string    `json:"id"`
	Title    string    `json:"title"`
	Rev      int       `json:"rev"`
	Created  time.Time `json:"created"`
	Updated  time.Time `json:"updated"`
	Deleted  time.Time `json:"deleted,omitzero"`
	Versions []Version `json:"versions,omitempty"`
}

func (m Meta) summary() Meta { m.Versions = m.Versions[max(0, len(m.Versions)-1):]; return m }

// Store guards the data directory. One lock is enough: requests are short and users are few.
type Store struct {
	mu          sync.RWMutex
	root        *os.Root
	merge       time.Duration // autosaves within this time of each other become one version
	keep        int           // autosave versions kept per diagram
	maxDiagrams int
	now         func() time.Time
}

func openStore(dir string, merge time.Duration, keep int) (*Store, error) {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	for _, d := range []string{"diagrams", "trash"} {
		if err := root.Mkdir(d, 0o700); err != nil && !errors.Is(err, os.ErrExist) {
			return nil, err
		}
	}
	s := &Store{root: root, merge: merge, keep: keep, maxDiagrams: 5000, now: func() time.Time { return time.Now().UTC().Truncate(time.Millisecond) }}
	return s, s.writable()
}

// writable proves that the volume accepts writes; also used by the health check.
func (s *Store) writable() error {
	if err := s.writeFile(".probe", []byte("ok")); err != nil {
		return fmt.Errorf("data directory is not writable: %w", err)
	}
	return s.root.Remove(".probe")
}

// writeFile replaces a file atomically.
func (s *Store) writeFile(name string, data []byte) error {
	tmp := name + ".tmp"
	f, err := s.root.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = s.root.Rename(tmp, name)
	}
	if err != nil {
		_ = s.root.Remove(tmp)
	}
	return err
}

func versionPath(area, id string, rev int) string {
	return path.Join(area, id, "v", fmt.Sprintf("%06d.json.gz", rev))
}

func (s *Store) readMeta(area, id string) (Meta, error) {
	var m Meta
	if !idPattern.MatchString(id) {
		return m, errNotFound
	}
	b, err := s.root.ReadFile(path.Join(area, id, "meta.json"))
	if errors.Is(err, os.ErrNotExist) {
		return m, errNotFound
	}
	if err != nil {
		return m, err
	}
	if err := json.Unmarshal(b, &m); err != nil {
		return m, err
	}
	if m.ID != id || len(m.Versions) == 0 {
		return m, fmt.Errorf("%s/%s/meta.json is damaged", area, id)
	}
	return m, nil
}

func (s *Store) writeMeta(area string, m Meta) error {
	b, err := json.MarshalIndent(m, "", " ")
	if err != nil {
		return err
	}
	return s.writeFile(path.Join(area, m.ID, "meta.json"), b)
}

// docInfo checks that data is a VisionChart document and returns what the lists show about it. The
// document itself is stored as it came; the browser cleans it again whenever it opens one.
func docInfo(data []byte) (title string, pages, items int, err error) {
	var d struct {
		App   string `json:"app"`
		Title string `json:"title"`
		Pages []struct {
			Nodes []json.RawMessage `json:"nodes"`
			Edges []json.RawMessage `json:"edges"`
		} `json:"pages"`
	}
	if json.Unmarshal(data, &d) != nil || d.App != "patchbay" || len(d.Pages) == 0 {
		return "", 0, 0, errBadDoc
	}
	for _, p := range d.Pages {
		items += len(p.Nodes) + len(p.Edges)
	}
	title = strings.TrimSpace(d.Title)
	if r := []rune(title); len(r) > 200 {
		title = string(r[:200])
	}
	if title == "" {
		title = "Untitled diagram"
	}
	return title, len(d.Pages), items, nil
}

func (s *Store) list(area string) ([]Meta, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	dir, err := s.root.Open(area)
	if err != nil {
		return nil, err
	}
	defer dir.Close()
	entries, err := dir.ReadDir(-1)
	if err != nil {
		return nil, err
	}
	out := []Meta{}
	for _, e := range entries {
		// A directory that cannot be read is skipped, so one damaged diagram does not hide the others.
		if m, err := s.readMeta(area, e.Name()); err == nil {
			out = append(out, m.summary())
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Updated.After(out[j].Updated) })
	return out, nil
}

func (s *Store) meta(id string) (Meta, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.readMeta("diagrams", id)
}

// read returns the document at a revision; rev 0 means the current one.
func (s *Store) read(id string, rev int) (Meta, []byte, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	m, err := s.readMeta("diagrams", id)
	if err != nil {
		return m, nil, err
	}
	if rev == 0 {
		rev = m.Rev
	}
	f, err := s.root.Open(versionPath("diagrams", id, rev))
	if errors.Is(err, os.ErrNotExist) {
		return m, nil, errNotFound
	}
	if err != nil {
		return m, nil, err
	}
	defer f.Close()
	z, err := gzip.NewReader(f)
	if err != nil {
		return m, nil, err
	}
	data, err := io.ReadAll(z)
	return m, data, err
}

func (s *Store) writeVersion(id string, rev int, data []byte) error {
	var buf bytes.Buffer
	z := gzip.NewWriter(&buf)
	if _, err := z.Write(data); err != nil {
		return err
	}
	if err := z.Close(); err != nil {
		return err
	}
	return s.writeFile(versionPath("diagrams", id, rev), buf.Bytes())
}

func (s *Store) create(data []byte, note string) (Meta, error) {
	title, pages, items, err := docInfo(data)
	if err != nil {
		return Meta{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if d, err := s.root.Open("diagrams"); err == nil {
		names, _ := d.Readdirnames(-1)
		d.Close()
		if len(names) >= s.maxDiagrams {
			return Meta{}, errTooMany
		}
	}
	raw := make([]byte, 8)
	_, _ = rand.Read(raw)
	id := hex.EncodeToString(raw)
	if err := s.root.MkdirAll(path.Join("diagrams", id, "v"), 0o700); err != nil {
		return Meta{}, err
	}
	now := s.now()
	m := Meta{ID: id, Title: title, Rev: 1, Created: now, Updated: now, Versions: []Version{{Rev: 1, Time: now, Since: now, Bytes: len(data), Pages: pages, Items: items, Note: note}}}
	if err := s.writeVersion(id, 1, data); err != nil {
		return Meta{}, err
	}
	return m, s.writeMeta("diagrams", m)
}

// save stores a new revision if base is still the current one. Consecutive autosaves within the merge
// window replace each other, so history shows stretches of work rather than keystrokes; anything saved
// by hand, and the version before it, is never replaced.
func (s *Store) save(id string, base int, data []byte, note string, auto bool) (Meta, error) {
	title, pages, items, err := docInfo(data)
	if err != nil {
		return Meta{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	m, err := s.readMeta("diagrams", id)
	if err != nil {
		return m, err
	}
	if base != m.Rev {
		return m, conflictError{m}
	}
	now := s.now()
	v := Version{Rev: m.Rev + 1, Time: now, Since: now, Bytes: len(data), Pages: pages, Items: items, Auto: auto, Note: note}
	if err := s.writeVersion(id, v.Rev, data); err != nil {
		return m, err
	}
	var drop []int
	if last := m.Versions[len(m.Versions)-1]; auto && last.Auto && now.Sub(last.Since) < s.merge {
		v.Since = last.Since
		drop = append(drop, last.Rev)
		m.Versions = m.Versions[:len(m.Versions)-1]
	}
	m.Versions = append(m.Versions, v)
	// Prune the oldest autosaves. Versions saved by hand stay.
	autos := 0
	for _, x := range m.Versions {
		if x.Auto {
			autos++
		}
	}
	kept := m.Versions[:0:0]
	for i, x := range m.Versions {
		if x.Auto && autos > s.keep && i < len(m.Versions)-1 {
			autos--
			drop = append(drop, x.Rev)
			continue
		}
		kept = append(kept, x)
	}
	m.Versions, m.Rev, m.Title, m.Updated = kept, v.Rev, title, now
	if err := s.writeMeta("diagrams", m); err != nil {
		return m, err
	}
	// Only once meta.json no longer mentions them. A crash in between leaves an unused file, not a gap.
	for _, rev := range drop {
		_ = s.root.Remove(versionPath("diagrams", id, rev))
	}
	return m, nil
}

// move takes a diagram to the trash and back.
func (s *Store) move(id, from, to string) (Meta, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	m, err := s.readMeta(from, id)
	if err != nil {
		return m, err
	}
	m.Deleted = time.Time{}
	if to == "trash" {
		m.Deleted = s.now()
	}
	if err := s.root.Rename(path.Join(from, id), path.Join(to, id)); err != nil {
		return m, err
	}
	return m, s.writeMeta(to, m)
}

// purge removes a diagram from the trash for good.
func (s *Store) purge(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.readMeta("trash", id); err != nil {
		return err
	}
	return s.root.RemoveAll(path.Join("trash", id))
}
