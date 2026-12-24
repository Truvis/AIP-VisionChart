// Storage: one directory per diagram, one gzip file per version, plus a small meta.json.
//
//	<data>/diagrams/<id>/meta.json        title, current revision, list of versions
//	<data>/diagrams/<id>/v/<rev>.json.gz  the document as it was saved at that revision
//	<data>/trash/<id>/                    deleted diagrams, same layout
//	<data>/gone/<id>/                     deleted for good, about to be removed
//
// Plain files keep backup and recovery simple: copy the directory, or read a version with zcat. Every
// write goes to a temporary file that is synced and renamed, and the directory is synced too, so a crash or a
// power cut leaves the old file or the new one, never half of one, and a save that was confirmed stays.
// Version files never change once written; that is what lets a backup run beside saving. All paths are opened through os.Root, which refuses to leave the data
// directory even if an id were ever wrong.
package main

import (
	"archive/zip"
	"bytes"
	"compress/gzip"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path"
	"regexp"
	"sort"
	"strings"
	"sync"
	"syscall"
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
	log         *slog.Logger
	lockFile    *os.File

	backups  int             // backups being downloaded; files they may still need are not removed
	later    []string        // … but remembered here
	reported map[string]bool // damaged diagrams already in the log
}

func openStore(dir string, merge time.Duration, keep int) (*Store, error) {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	for _, d := range []string{"diagrams", "trash", "gone"} {
		if err := root.Mkdir(d, 0o700); err != nil && !errors.Is(err, os.ErrExist) {
			return nil, err
		}
	}
	s := &Store{root: root, merge: merge, keep: keep, maxDiagrams: 5000, log: slog.New(slog.DiscardHandler), reported: map[string]bool{}, now: func() time.Time { return time.Now().UTC().Truncate(time.Millisecond) }}
	// A server that does not start on a full disk would lock everyone out of the diagrams they could delete.
	if err := s.writable(); err != nil && !diskFull(err) {
		return s, err
	}
	return s, nil
}

// diskFull says that a write failed for lack of space, on the disk or in a quota.
func diskFull(err error) bool {
	return errors.Is(err, syscall.ENOSPC) || errors.Is(err, syscall.EDQUOT)
}

// tidy removes what a crash can leave behind: diagrams that were being deleted for good, and the temporary
// files that backups used in earlier versions.
func (s *Store) tidy() {
	for _, dir := range []string{"gone", "."} {
		for _, name := range s.names(dir) {
			if dir == "gone" || strings.HasPrefix(name, ".backup-") {
				_ = s.root.RemoveAll(path.Join(dir, name))
			}
		}
	}
}

func (s *Store) names(dir string) []string {
	d, err := s.root.Open(dir)
	if err != nil {
		return nil
	}
	defer d.Close()
	names, _ := d.Readdirnames(-1)
	return names
}

// remove deletes a file or directory nothing refers to any more. While a backup runs it waits.
func (s *Store) remove(name string) {
	if s.backups > 0 {
		s.later = append(s.later, name)
		return
	}
	_ = s.root.RemoveAll(name)
}

// syncDir makes renames and new entries in a directory survive a power cut.
func (s *Store) syncDir(names ...string) error {
	for _, name := range names {
		d, err := s.root.Open(name)
		if err != nil {
			return err
		}
		err = d.Sync()
		d.Close()
		if err != nil && !errors.Is(err, errors.ErrUnsupported) && !errors.Is(err, os.ErrInvalid) {
			return err
		}
	}
	return nil
}

// writable proves that the volume accepts writes; also used by the health check.
func (s *Store) writable() error {
	if err := s.writeFile(".probe", asIs([]byte("ok"))); err != nil {
		return fmt.Errorf("data directory is not writable: %w", err)
	}
	return s.root.Remove(".probe")
}

func asIs(data []byte) func(io.Writer) error {
	return func(w io.Writer) error { _, err := w.Write(data); return err }
}

// writeFile replaces a file atomically; fill writes the content.
func (s *Store) writeFile(name string, fill func(io.Writer) error) error {
	tmp := name + ".tmp"
	f, err := s.root.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	if err = fill(f); err == nil {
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
		return err
	}
	return s.syncDir(path.Dir(name))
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
	// Where the directory is decides whether a diagram is deleted. The date is only information, and may be
	// missing or left over when the disk was full while it was moved.
	if area == "diagrams" {
		m.Deleted = time.Time{}
	} else if m.Deleted.IsZero() {
		m.Deleted = m.Updated
	}
	return m, nil
}

func (s *Store) writeMeta(area string, m Meta) error {
	b, err := json.MarshalIndent(m, "", " ")
	if err != nil {
		return err
	}
	return s.writeFile(path.Join(area, m.ID, "meta.json"), asIs(b))
}

// docInfo checks that data, which must be valid JSON, is a VisionChart document and returns what the lists
// show about it. The document itself is stored as it came; the browser cleans it again whenever it opens one.
func docInfo(data []byte) (title string, pages, items int, err error) {
	app, s := "", &scanner{b: data}
	count := func() { s.skip(); items++ }
	s.object(func(key string) {
		switch key {
		case "app":
			app = text(s.skip())
		case "title":
			title = text(s.skip())
		case "pages":
			pages, items = 0, 0
			s.array(func() {
				pages++
				s.object(func(key string) {
					if key == "nodes" || key == "edges" {
						s.array(count)
						return
					}
					s.skip()
				})
			})
		default:
			s.skip()
		}
	})
	if app != "patchbay" || pages == 0 {
		return "", 0, 0, errBadDoc
	}
	title = strings.TrimSpace(title)
	if r := []rune(title); len(r) > 200 {
		title = string(r[:200])
	}
	if title == "" {
		title = "Untitled diagram"
	}
	return title, pages, items, nil
}

func (s *Store) list(area string) ([]Meta, error) {
	s.mu.Lock() // reported is written
	defer s.mu.Unlock()
	d, err := s.root.Open(area)
	if err != nil {
		return nil, err
	}
	names, err := d.Readdirnames(-1)
	d.Close()
	if err != nil {
		return nil, err
	}
	out := []Meta{}
	for _, name := range names {
		// One damaged diagram does not hide the others, but the log says so.
		if m, err := s.readMeta(area, name); err == nil {
			out = append(out, m.summary())
		} else if !s.reported[area+name] {
			s.reported[area+name] = true
			s.log.Error("a diagram cannot be listed", "directory", path.Join(area, name), "err", err.Error())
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

// open returns the gzip file with the document at a revision; rev 0 means the current one. The file stays
// readable after the lock is released, even if the version is dropped from the history meanwhile.
func (s *Store) open(id string, rev int) (Meta, *os.File, error) {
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
		err = errNotFound
	}
	return m, f, err
}

func (s *Store) writeVersion(id string, rev int, data []byte) error {
	return s.writeFile(versionPath("diagrams", id, rev), func(w io.Writer) error {
		z := gzip.NewWriter(w)
		if _, err := z.Write(data); err != nil {
			return err
		}
		return z.Close()
	})
}

func (s *Store) create(data []byte, note string) (Meta, error) {
	title, pages, items, err := docInfo(data)
	if err != nil {
		return Meta{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.names("diagrams")) >= s.maxDiagrams {
		return Meta{}, errTooMany
	}
	raw := make([]byte, 8)
	_, _ = rand.Read(raw)
	id := hex.EncodeToString(raw)
	dir, now := path.Join("diagrams", id), s.now()
	m := Meta{ID: id, Title: title, Rev: 1, Created: now, Updated: now, Versions: []Version{{Rev: 1, Time: now, Since: now, Bytes: len(data), Pages: pages, Items: items, Note: note}}}
	if err = s.root.MkdirAll(path.Join(dir, "v"), 0o700); err == nil {
		err = s.writeVersion(id, 1, data)
	}
	if err == nil {
		err = s.writeMeta("diagrams", m)
	}
	if err == nil {
		err = s.syncDir("diagrams")
	}
	if err != nil { // a full disk, for example: leave nothing half made
		_ = s.root.RemoveAll(dir)
		return Meta{}, err
	}
	return m, nil
}

// save stores a new revision if base is still the current one. Consecutive autosaves within the merge
// window replace each other, so history shows stretches of work rather than keystrokes; anything saved
// by hand or given a name, and the version before it, is never replaced. own says that the caller saved the
// current revision, too: an autosave never replaces the work of someone else.
func (s *Store) save(id string, base int, data []byte, note string, auto, own bool) (Meta, error) {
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
	auto = auto && note == ""
	v := Version{Rev: m.Rev + 1, Time: now, Since: now, Bytes: len(data), Pages: pages, Items: items, Auto: auto, Note: note}
	if err := s.writeVersion(id, v.Rev, data); err != nil {
		return m, err
	}
	var drop []int
	if last := m.Versions[len(m.Versions)-1]; auto && own && last.Auto && !now.Before(last.Since) && now.Sub(last.Since) < s.merge { // not after the clock was set back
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
		s.remove(versionPath("diagrams", id, rev))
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
	// The diagram has moved. A full disk must not turn that into an error: deleting is how space is made.
	if err := s.writeMeta(to, m); err != nil {
		s.log.Warn("the date of deletion was not stored", "id", id, "err", err.Error())
	}
	return m, s.syncDir(from, to)
}

// purge removes a diagram from the trash for good.
func (s *Store) purge(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.readMeta("trash", id); err != nil {
		return err
	}
	// Renamed first, so it disappears at once and completely, whatever happens while it is removed.
	if err := s.root.Rename(path.Join("trash", id), path.Join("gone", id)); err != nil {
		return err
	}
	s.remove(path.Join("gone", id))
	return s.syncDir("trash")
}

// writeBackup puts a ZIP of all diagrams and the trash into w. The password file is not included. The list
// is taken in one moment. The files are then read one by one without holding up saving, however slow the
// receiver is: version files never change, and remove leaves them in place until the backup is done.
func (s *Store) writeBackup(w io.Writer) error {
	type entry struct {
		area string
		meta Meta
		raw  string // instead: one file of a diagram whose meta.json is damaged, for repair by hand
	}
	var all []entry
	s.mu.Lock()
	for _, area := range []string{"diagrams", "trash"} {
		for _, id := range s.names(area) {
			dir := path.Join(area, id)
			if m, err := s.readMeta(area, id); err == nil {
				all = append(all, entry{area: area, meta: m})
			} else {
				all = append(all, entry{raw: path.Join(dir, "meta.json")})
				for _, f := range s.names(path.Join(dir, "v")) {
					all = append(all, entry{raw: path.Join(dir, "v", f)})
				}
			}
		}
	}
	s.backups++
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		if s.backups--; s.backups == 0 {
			for _, name := range s.later {
				_ = s.root.RemoveAll(name)
			}
			s.later = nil
		}
	}()
	z := zip.NewWriter(w)
	add := func(name string, t time.Time, r io.Reader) error {
		e, err := z.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Store, Modified: t})
		if err == nil {
			_, err = io.Copy(e, r)
		}
		return err
	}
	for _, x := range all {
		if x.raw != "" {
			if f, err := s.root.Open(x.raw); err == nil {
				err = add(x.raw, s.now(), f)
				f.Close()
				if err != nil {
					return err
				}
			}
			continue
		}
		b, err := json.MarshalIndent(x.meta, "", " ")
		if err == nil {
			err = add(path.Join(x.area, x.meta.ID, "meta.json"), x.meta.Updated, bytes.NewReader(b))
		}
		if err != nil {
			return err
		}
		for _, v := range x.meta.Versions {
			f, err := s.find(x.meta.ID, v.Rev)
			if errors.Is(err, os.ErrNotExist) { // lost earlier; the rest is still worth having
				s.log.Error("a version is missing", "id", x.meta.ID, "rev", v.Rev)
				continue
			}
			if err != nil {
				return err
			}
			err = add(versionPath(x.area, x.meta.ID, v.Rev), v.Time, f)
			f.Close()
			if err != nil {
				return err
			}
		}
	}
	return z.Close()
}

// find opens a version file wherever its diagram is now; it may have been moved during a backup.
func (s *Store) find(id string, rev int) (f *os.File, err error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, area := range []string{"diagrams", "trash", "gone"} {
		if f, err = s.root.Open(versionPath(area, id, rev)); err == nil {
			return f, nil
		}
	}
	return nil, err
}
