package main

import (
	"archive/zip"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"testing"
	"time"
)

const testPassword = "correct horse battery"

type rig struct {
	t     *testing.T
	srv   *server
	ts    *httptest.Server
	c     *http.Client
	clock time.Time
	log   syncBuffer
}

type syncBuffer struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (s *syncBuffer) Write(p []byte) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.b.Write(p)
}

func (s *syncBuffer) String() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.b.String()
}

func newRig(t *testing.T, edit func(*config)) *rig {
	t.Helper()
	cfg := config{data: t.TempDir(), maxBytes: 1 << 20, merge: 10 * time.Minute, keep: 5}
	if edit != nil {
		edit(&cfg)
	}
	st, err := openStore(cfg.data, cfg.merge, cfg.keep)
	if err != nil {
		t.Fatal(err)
	}
	r := &rig{t: t, clock: time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)}
	st.now = func() time.Time { return r.clock }
	st.log = slog.New(slog.NewJSONHandler(&r.log, nil))
	r.srv = newServer(cfg, st, st.log)
	if !cfg.noAuth {
		r.srv.auth = newAuth(newPasswordFile(testPassword, 1000)) // few rounds: tests only
	}
	script := "console.log(1)"
	sum := sha256.Sum256([]byte(script))
	page := fmt.Sprintf(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-%s'; connect-src 'self'"><script>%s</script>`, base64.StdEncoding.EncodeToString(sum[:]), script)
	if err := r.srv.loadPage([]byte(page)); err != nil {
		t.Fatal(err)
	}
	r.ts = httptest.NewServer(r.srv.routes())
	t.Cleanup(r.ts.Close)
	jar, _ := cookiejar.New(nil)
	r.c = &http.Client{Jar: jar}
	return r
}

func (r *rig) do(method, path string, body any, hdr ...string) (int, []byte, http.Header) {
	r.t.Helper()
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, r.ts.URL+path, rd)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for i := 0; i+1 < len(hdr); i += 2 {
		if hdr[i] == "Host" {
			req.Host = hdr[i+1]
			continue
		}
		req.Header.Set(hdr[i], hdr[i+1])
	}
	res, err := r.c.Do(req)
	if err != nil {
		r.t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return res.StatusCode, b, res.Header
}

func (r *rig) want(code int, method, path string, body any, hdr ...string) []byte {
	r.t.Helper()
	got, b, _ := r.do(method, path, body, hdr...)
	if got != code {
		r.t.Fatalf("%s %s: got %d, want %d: %s", method, path, got, code, b)
	}
	return b
}

func (r *rig) signIn() {
	r.t.Helper()
	r.want(200, "POST", "/api/login", map[string]string{"password": testPassword})
}

func doc(title string, shapes int) map[string]any {
	nodes := []map[string]any{}
	for i := range shapes {
		nodes = append(nodes, map[string]any{"id": fmt.Sprint("n", i)})
	}
	return map[string]any{"app": "patchbay", "title": title, "pages": []any{map[string]any{"nodes": nodes, "edges": []any{}}}}
}

func parse[T any](t *testing.T, b []byte) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(b, &v); err != nil {
		t.Fatalf("%v in %s", err, b)
	}
	return v
}

func (r *rig) create(title string) Meta {
	r.t.Helper()
	return parse[Meta](r.t, r.want(201, "POST", "/api/diagrams", map[string]any{"doc": doc(title, 2)}))
}

func (r *rig) save(m Meta, title string, auto bool, note string) Meta {
	r.t.Helper()
	return parse[Meta](r.t, r.want(200, "PUT", "/api/diagrams/"+m.ID, map[string]any{"doc": doc(title, 3), "auto": auto, "own": true, "note": note}, "If-Match", fmt.Sprint(m.Rev)))
}

func TestEverythingNeedsSignIn(t *testing.T) {
	r := newRig(t, nil)
	for _, p := range [][2]string{{"GET", "/api/diagrams"}, {"POST", "/api/diagrams"}, {"GET", "/api/diagrams/0123456789abcdef"}, {"PUT", "/api/diagrams/0123456789abcdef"}, {"DELETE", "/api/diagrams/0123456789abcdef"},
		{"GET", "/api/diagrams/0123456789abcdef/versions"}, {"GET", "/api/diagrams/0123456789abcdef/versions/1"}, {"GET", "/api/trash"}, {"POST", "/api/trash/0123456789abcdef/restore"}, {"DELETE", "/api/trash/0123456789abcdef"}, {"GET", "/api/backup"}, {"GET", "/api/unknown"}} {
		r.want(401, p[0], p[1], nil)
	}
	r.want(401, "POST", "/api/login", map[string]string{"password": "wrong"})
	r.want(401, "GET", "/api/diagrams", nil)
	r.signIn()
	r.want(200, "GET", "/api/diagrams", nil)
	r.want(200, "POST", "/api/logout", nil)
	r.want(401, "GET", "/api/diagrams", nil)
}

func TestSessionCookieAndExpiry(t *testing.T) {
	r := newRig(t, func(c *config) { c.secureCookie = true })
	_, _, h := r.do("POST", "/api/login", map[string]string{"password": testPassword})
	c := h.Get("Set-Cookie")
	for _, want := range []string{"HttpOnly", "SameSite=Strict", "Secure", "Path=/"} {
		if !strings.Contains(c, want) {
			t.Errorf("cookie lacks %s: %s", want, c)
		}
	}
	token := strings.SplitN(strings.SplitN(c, ";", 2)[0], "=", 2)[1]
	auth := []string{"Cookie", cookieName + "=" + token}
	r.want(200, "GET", "/api/diagrams", nil, auth...)
	now := time.Now()
	r.srv.auth.now = func() time.Time { return now.Add(sessionIdle + time.Minute) }
	r.want(401, "GET", "/api/diagrams", nil, auth...)
}

func TestGuessingIsSlowedDown(t *testing.T) {
	r := newRig(t, nil)
	for range failsPerPeer {
		r.want(401, "POST", "/api/login", map[string]string{"password": "nope"})
	}
	code, _, h := r.do("POST", "/api/login", map[string]string{"password": testPassword})
	if code != 429 || h.Get("Retry-After") == "" {
		t.Fatalf("got %d", code)
	}
	now := time.Now()
	r.srv.auth.now = func() time.Time { return now.Add(failWindow + time.Minute) }
	r.signIn()
}

func TestCrossSiteRequestsAreRefused(t *testing.T) {
	r := newRig(t, nil)
	r.signIn()
	body := map[string]any{"doc": doc("x", 1)}
	r.want(403, "POST", "/api/diagrams", body, "Sec-Fetch-Site", "cross-site")
	r.want(403, "POST", "/api/diagrams", body, "Origin", "https://evil.example")
	r.want(403, "POST", "/api/logout", nil, "Sec-Fetch-Site", "cross-site")
	r.want(415, "POST", "/api/diagrams", body, "Content-Type", "text/plain")
	r.want(201, "POST", "/api/diagrams", body, "Sec-Fetch-Site", "same-origin")
}

func TestSecurityHeadersAndHosts(t *testing.T) {
	r := newRig(t, func(c *config) { c.hosts = []string{"charts.lan"} })
	r.want(421, "GET", "/", nil)
	code, _, h := r.do("GET", "/", nil, "Host", "charts.lan:8443")
	csp := h.Get("Content-Security-Policy")
	if code != 200 || !strings.Contains(csp, "script-src 'sha256-") || strings.Contains(csp, "script-src 'unsafe-inline'") || !strings.Contains(csp, "frame-ancestors 'none'") {
		t.Fatalf("%d %s", code, csp)
	}
	for k, v := range map[string]string{"X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "Cross-Origin-Resource-Policy": "same-origin"} {
		if h.Get(k) != v {
			t.Errorf("%s = %q", k, h.Get(k))
		}
	}
	r.want(200, "GET", "/healthz", nil) // the container's own check uses 127.0.0.1
}

func TestPageMustBeTheServerBuild(t *testing.T) {
	r := newRig(t, nil)
	good := string(r.srv.page)
	for name, page := range map[string]string{"changed script": strings.Replace(good, "log(1)", "log(2)", 1), "offline build": strings.Replace(good, "'self'", "'none'", 1), "no policy": "<script>1</script>"} {
		if r.srv.loadPage([]byte(page)) == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}

func TestSaveReadAndConflict(t *testing.T) {
	r := newRig(t, nil)
	r.signIn()
	m := r.create("Lab")
	if m.Rev != 1 || m.Title != "Lab" {
		t.Fatalf("%+v", m)
	}
	m2 := r.save(m, "Lab 2", false, "")
	// A second client that still has revision 1 must not overwrite revision 2.
	b := r.want(409, "PUT", "/api/diagrams/"+m.ID, map[string]any{"doc": doc("Other", 1)}, "If-Match", "1")
	if c := parse[struct{ Current Meta }](t, b); c.Current.Rev != 2 {
		t.Fatalf("%s", b)
	}
	r.want(428, "PUT", "/api/diagrams/"+m.ID, map[string]any{"doc": doc("Other", 1)})
	code, cur, h := r.do("GET", "/api/diagrams/"+m.ID, nil)
	if code != 200 || h.Get("ETag") != `"2"` || parse[map[string]any](t, cur)["title"] != "Lab 2" {
		t.Fatalf("%d %s %s", code, h.Get("ETag"), cur)
	}
	if old := r.want(200, "GET", "/api/diagrams/"+m.ID+"/versions/1", nil); parse[map[string]any](t, old)["title"] != "Lab" {
		t.Fatalf("%s", old)
	}
	if m2.Rev != 2 {
		t.Fatal(m2)
	}
}

func TestAutosavesMergeAndArePruned(t *testing.T) {
	r := newRig(t, nil)
	r.signIn()
	m := r.create("Lab")
	list := func() []Version {
		return parse[Meta](t, r.want(200, "GET", "/api/diagrams/"+m.ID+"/versions", nil)).Versions
	}
	for range 20 { // ten minutes of typing
		r.clock = r.clock.Add(25 * time.Second)
		m = r.save(m, "Lab", true, "")
	}
	if v := list(); len(v) != 2 || v[1].Rev != 21 || !v[1].Auto {
		t.Fatalf("autosaves were not merged: %+v", v)
	}
	r.want(404, "GET", "/api/diagrams/"+m.ID+"/versions/7", nil)
	m = r.save(m, "Lab", false, "before the migration")
	for range 12 { // twelve separate sessions
		r.clock = r.clock.Add(time.Hour)
		m = r.save(m, "Lab", true, "")
	}
	autos, manual := 0, 0
	for _, x := range list() {
		if x.Auto {
			autos++
		} else {
			manual++
		}
		r.want(200, "GET", fmt.Sprintf("/api/diagrams/%s/versions/%d", m.ID, x.Rev), nil)
	}
	if autos != 5 || manual != 2 {
		t.Fatalf("autos %d, manual %d", autos, manual)
	}
	files, _ := filepath.Glob(filepath.Join(r.srv.cfg.data, "diagrams", m.ID, "v", "*"))
	if len(files) != 7 {
		t.Fatalf("%d files for 7 versions", len(files))
	}
}

// Anna's work is autosaved, Ben opens the diagram and changes it. His autosaves become one version, hers stays.
func TestAutosaveKeepsTheWorkOfOthers(t *testing.T) {
	r := newRig(t, nil)
	r.signIn()
	m := r.save(r.create("Lab"), "Anna", true, "")
	for i := range 3 {
		r.clock = r.clock.Add(5 * time.Second)
		m = parse[Meta](t, r.want(200, "PUT", "/api/diagrams/"+m.ID, map[string]any{"doc": doc("Ben", 1), "auto": true, "own": i > 0}, "If-Match", fmt.Sprint(m.Rev)))
	}
	v := parse[Meta](t, r.want(200, "GET", "/api/diagrams/"+m.ID+"/versions", nil)).Versions
	if len(v) != 3 || v[1].Rev != 2 || v[2].Rev != 5 {
		t.Fatalf("versions: %+v", v)
	}
	if old := r.want(200, "GET", "/api/diagrams/"+m.ID+"/versions/2", nil); parse[map[string]any](t, old)["title"] != "Anna" {
		t.Fatal("version 2 is not Anna's")
	}
}

func TestTrash(t *testing.T) {
	r := newRig(t, nil)
	r.signIn()
	m := r.create("Lab")
	r.want(200, "DELETE", "/api/diagrams/"+m.ID, nil)
	r.want(404, "GET", "/api/diagrams/"+m.ID, nil)
	if l := parse[[]Meta](t, r.want(200, "GET", "/api/trash", nil)); len(l) != 1 || l[0].Deleted.IsZero() {
		t.Fatalf("%+v", l)
	}
	r.want(200, "POST", "/api/trash/"+m.ID+"/restore", nil)
	r.want(200, "GET", "/api/diagrams/"+m.ID, nil)
	r.want(200, "DELETE", "/api/diagrams/"+m.ID, nil)
	r.want(200, "DELETE", "/api/trash/"+m.ID, nil)
	r.want(404, "POST", "/api/trash/"+m.ID+"/restore", nil)
}

// testdata/volume-1 is a data volume as the first released server wrote it. It must stay readable, with every
// version, and work goes on from there. Do not regenerate it: the point is that it is old.
func TestVolumeOfTheFirstRelease(t *testing.T) {
	r := newRig(t, func(c *config) {
		if err := os.CopyFS(c.data, os.DirFS("testdata/volume-1")); err != nil {
			t.Fatal(err)
		}
	})
	r.signIn()
	list := parse[[]Meta](t, r.want(200, "GET", "/api/diagrams", nil))
	if len(list) != 1 || list[0].Title != "Büro 東京" || list[0].Rev != 3 {
		t.Fatalf("%+v", list)
	}
	m := parse[Meta](t, r.want(200, "GET", "/api/diagrams/"+list[0].ID+"/versions", nil))
	notes := []string{"first", "step 2", "step 3"}
	if len(m.Versions) != len(notes) {
		t.Fatalf("%+v", m)
	}
	for i, v := range m.Versions {
		var d struct {
			Pages []struct{ Nodes []struct{ Label string } }
		}
		if err := json.Unmarshal(r.want(200, "GET", fmt.Sprintf("/api/diagrams/%s/versions/%d", m.ID, v.Rev), nil), &d); err != nil {
			t.Fatal(err)
		}
		if v.Note != notes[i] || len(d.Pages) != 1 || len(d.Pages[0].Nodes) != i+1 || d.Pages[0].Nodes[i].Label != fmt.Sprint("Host ", i) {
			t.Fatalf("version %d: %+v %+v", v.Rev, v, d)
		}
	}
	if n := r.save(m, "Büro 東京", false, "after the update"); n.Rev != 4 {
		t.Fatalf("%+v", n)
	}
	old := parse[[]Meta](t, r.want(200, "GET", "/api/trash", nil))
	if len(old) != 1 || old[0].Title != "Thrown away" {
		t.Fatalf("%+v", old)
	}
	r.want(200, "POST", "/api/trash/"+old[0].ID+"/restore", nil)
	r.want(200, "GET", "/api/diagrams/"+old[0].ID, nil)
}

func TestBadInput(t *testing.T) {
	r := newRig(t, nil)
	r.signIn()
	for _, id := range []string{"..", "%2e%2e", "..%2f..%2fpassword.json", "ABCDEF0123456789", "0123456789abcdef0", "meta.json"} {
		if code, _, _ := r.do("GET", "/api/diagrams/"+id, nil); code != 404 && code != 200 || code == 200 && id != ".." && id != "%2e%2e" {
			t.Errorf("%s: %d", id, code)
		}
	}
	for _, d := range []any{nil, 5, []int{1}, map[string]any{"app": "other"}, map[string]any{"app": "patchbay", "pages": []any{}}} {
		r.want(422, "POST", "/api/diagrams", map[string]any{"doc": d})
	}
	big := doc("big", 1)
	big["pad"] = strings.Repeat("x", 1<<20)
	r.want(413, "POST", "/api/diagrams", map[string]any{"doc": big})
	if l := parse[[]Meta](t, r.want(200, "GET", "/api/diagrams", nil)); len(l) != 0 {
		t.Fatalf("%+v", l)
	}
}

func TestDamagedDiagramDoesNotHideOthers(t *testing.T) {
	r := newRig(t, nil)
	r.signIn()
	a, b := r.create("A"), r.create("B")
	if err := os.WriteFile(filepath.Join(r.srv.cfg.data, "diagrams", a.ID, "meta.json"), []byte("{"), 0o600); err != nil {
		t.Fatal(err)
	}
	if l := parse[[]Meta](t, r.want(200, "GET", "/api/diagrams", nil)); len(l) != 1 || l[0].ID != b.ID {
		t.Fatalf("%+v", l)
	}
	if got := r.want(500, "GET", "/api/diagrams/"+a.ID, nil); strings.Contains(string(got), a.ID) {
		t.Fatalf("internal detail in the answer: %s", got)
	}
}

func TestBackupRoundTrip(t *testing.T) {
	r := newRig(t, nil)
	r.signIn()
	m := r.save(r.create("Lab"), "Lab", false, "")
	b := r.want(200, "GET", "/api/backup", nil)
	z, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	if err := os.CopyFS(dir, z); err != nil {
		t.Fatal(err)
	}
	for _, f := range z.File {
		if strings.Contains(f.Name, "password") {
			t.Error("the backup contains the password file")
		}
	}
	st, err := openStore(dir, time.Minute, 5)
	if err != nil {
		t.Fatal(err)
	}
	if got, f, err := st.open(m.ID, 1); err != nil || got.Rev != 2 || f == nil {
		t.Fatalf("%+v %v", got, err)
	}
}

func TestGeneratedPasswordIsShownOnceAndStoredHashed(t *testing.T) {
	st, err := openStore(t.TempDir(), time.Minute, 5)
	if err != nil {
		t.Fatal(err)
	}
	a, pw, err := setupAuth(st, "")
	if err != nil || len(pw) < 20 || login(a, "x", pw) == "" {
		t.Fatal(pw, err)
	}
	b, _ := st.root.ReadFile("password.json")
	if strings.Contains(string(b), pw) {
		t.Fatal("password stored in clear")
	}
	a2, pw2, err := setupAuth(st, "")
	if err != nil || pw2 != "" || login(a2, "x", pw) == "" {
		t.Fatal("second start must keep the password", pw2, err)
	}
	if _, _, err := setupAuth(st, "short"); err == nil {
		t.Fatal("short password accepted")
	}
}

func login(a *Auth, client, pw string) string { t, _ := a.login(client, pw); return t }

func TestScanFindsWhatTheListsShow(t *testing.T) {
	good := `{"x":[1,{"pages":[1,2]},"]}"],"app":"patchbay","title":"  A \"b\" \u00e9 ","pages":[{"nodes":[{"a":[[]]},"}",3],"edges":[{}],"name":"[{"}, 7, {"nodes":5}]}`
	title, pages, items, err := docInfo([]byte(good))
	if err != nil || title != `A "b" é` || pages != 3 || items != 4 {
		t.Fatalf("%q %d %d %v", title, pages, items, err)
	}
	for _, bad := range []string{`5`, `[]`, `null`, `{}`, `{"app":5,"pages":[1]}`, `{"app":"patchbay","pages":{}}`, `{"app":"patchbay"}`} {
		if _, _, _, err := docInfo([]byte(bad)); err == nil {
			t.Errorf("%s was accepted", bad)
		}
	}
}

// Any valid JSON must be passed over in one piece, and no input may hang or crash the scanner.
func FuzzScan(f *testing.F) {
	for _, s := range []string{`{"a":[1,"\\\"]",{}],"b":null}`, `[[],[[1]],"x"]`, `"\\"`, ` 12e3 `, `{`, `["`, `}`, `{"a"`, `{"a":}`} {
		f.Add([]byte(s))
	}
	f.Fuzz(func(t *testing.T, b []byte) {
		_, _, _, _ = docInfo(b)
		if json.Valid(b) {
			if got := (&scanner{b: b}).skip(); !bytes.Equal(bytes.TrimSpace(b), bytes.TrimSpace(got)) {
				t.Fatalf("%q: skipped %q", b, got)
			}
		}
	})
}

func TestReadingCompressedAndDamaged(t *testing.T) {
	r := newRig(t, nil)
	r.signIn()
	m := r.create("Lab")
	code, b, h := r.do("GET", "/api/diagrams/"+m.ID, nil, "Accept-Encoding", "gzip")
	z, err := gzip.NewReader(bytes.NewReader(b))
	if code != 200 || h.Get("Content-Encoding") != "gzip" || err != nil {
		t.Fatal(code, h, err)
	}
	if plain, _ := io.ReadAll(z); parse[map[string]any](t, plain)["title"] != "Lab" {
		t.Fatalf("%s", plain)
	}
	if code, b, h = r.do("GET", "/api/diagrams/"+m.ID, nil, "Accept-Encoding", "identity"); h.Get("Content-Encoding") != "" || parse[map[string]any](t, b)["title"] != "Lab" {
		t.Fatal(code, h)
	}
}

func TestBackupRunsBesideSaving(t *testing.T) {
	r := newRig(t, nil)
	r.signIn()
	a, b := r.create("A"), r.create("B")
	for range 3 {
		a = r.save(a, "A", true, "")
	}
	// The receiver stops after the first bytes. Meanwhile versions are merged away and a diagram is deleted for good.
	pr, pw := io.Pipe()
	done := make(chan error, 1)
	go func() { err := r.srv.store.writeBackup(pw); pw.Close(); done <- err }()
	first := make([]byte, 10)
	if _, err := io.ReadFull(pr, first); err != nil {
		t.Fatal(err)
	}
	r.save(a, "A", true, "")
	r.want(200, "DELETE", "/api/diagrams/"+b.ID, nil)
	r.want(200, "DELETE", "/api/trash/"+b.ID, nil)
	if l := parse[[]Meta](t, r.want(200, "GET", "/api/trash", nil)); len(l) != 0 {
		t.Fatal("deleted for good, but still listed")
	}
	rest, _ := io.ReadAll(pr)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	z, err := zip.NewReader(bytes.NewReader(append(first, rest...)), int64(len(first)+len(rest)))
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	if err := os.CopyFS(dir, z); err != nil {
		t.Fatal(err)
	}
	st, _ := openStore(dir, time.Minute, 5)
	for _, id := range []string{a.ID, b.ID} {
		m, err := st.meta(id)
		if err != nil {
			t.Fatal(id, err)
		}
		for _, v := range m.Versions {
			if _, _, err := st.open(id, v.Rev); err != nil {
				t.Errorf("version %d is listed but not in the backup", v.Rev)
			}
		}
	}
	// Afterwards the files nobody refers to are gone.
	if f, _ := filepath.Glob(filepath.Join(r.srv.cfg.data, "gone", "*")); len(f) != 0 {
		t.Error("not removed after the backup:", f)
	}
	if f, _ := filepath.Glob(filepath.Join(r.srv.cfg.data, "diagrams", a.ID, "v", "*")); len(f) != 2 {
		t.Error("versions left behind:", f)
	}
}

func TestBackupKeepsWhatIsLeftOfADamagedDiagram(t *testing.T) {
	r := newRig(t, nil)
	r.signIn()
	a, b := r.create("A"), r.create("B")
	data := r.srv.cfg.data
	_ = os.WriteFile(filepath.Join(data, "diagrams", a.ID, "meta.json"), []byte("{"), 0o600)
	_ = os.Remove(filepath.Join(data, "diagrams", b.ID, "v", "000001.json.gz"))
	raw := r.want(200, "GET", "/api/backup", nil)
	z, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := z.Open("diagrams/" + a.ID + "/v/000001.json.gz"); err != nil {
		t.Error("the readable part of a damaged diagram is missing from the backup")
	}
	r.want(200, "GET", "/api/diagrams", nil)
	r.want(200, "GET", "/api/diagrams", nil)
	if n := strings.Count(r.log.String(), "cannot be listed"); n != 1 {
		t.Errorf("a damaged diagram was reported %d times, want once", n)
	}
}

func TestStartRemovesLeftovers(t *testing.T) {
	r := newRig(t, nil)
	data := r.srv.cfg.data
	_ = os.WriteFile(filepath.Join(data, ".backup-0011"), []byte("x"), 0o600)
	_ = os.MkdirAll(filepath.Join(data, "gone", "0123456789abcdef", "v"), 0o700)
	r.srv.store.tidy()
	for _, p := range []string{".backup-0011", "gone/0123456789abcdef"} {
		if _, err := os.Stat(filepath.Join(data, p)); err == nil {
			t.Error(p, "is still there")
		}
	}
}

func TestOnlyOneServerPerDirectory(t *testing.T) {
	r := newRig(t, nil)
	if err := r.srv.store.lock(0); err != nil {
		t.Fatal(err)
	}
	other, _ := openStore(r.srv.cfg.data, time.Minute, 5)
	if other.lock(0) == nil {
		t.Error("a second server got the same directory")
	}
}

func TestClockSetBackAndNamedAutosaves(t *testing.T) {
	r := newRig(t, func(c *config) { c.keep = 100 })
	r.signIn()
	m := r.create("Lab")
	r.clock = r.clock.AddDate(1, 0, 0) // a wrong clock
	m = r.save(m, "Lab", true, "")
	r.clock = r.clock.AddDate(-1, 0, 0)
	for range 5 {
		r.clock = r.clock.Add(24 * time.Hour)
		m = r.save(m, "Lab", true, "")
	}
	m = r.save(m, "Lab", true, "named")
	m = r.save(m, "Lab", true, "")
	if v := parse[Meta](t, r.want(200, "GET", "/api/diagrams/"+m.ID+"/versions", nil)).Versions; len(v) != 9 {
		t.Fatalf("%d versions, want 9", len(v))
	}
}

func TestFullDisk(t *testing.T) {
	r := newRig(t, nil)
	r.signIn()
	m := r.create("Lab")
	st := r.srv.store
	st.maxDiagrams = 1
	r.want(507, "POST", "/api/diagrams", map[string]any{"doc": doc("x", 1)})
	st.maxDiagrams = 5000
	if os.Getuid() != 0 { // root ignores the permission that stands in for a full disk here
		dir := filepath.Join(r.srv.cfg.data, "diagrams", m.ID)
		_ = os.Chmod(dir, 0o500)
		r.want(200, "DELETE", "/api/diagrams/"+m.ID, nil)
		_ = os.Chmod(filepath.Join(r.srv.cfg.data, "trash", m.ID), 0o700)
	} else {
		r.want(200, "DELETE", "/api/diagrams/"+m.ID, nil)
	}
	if l := parse[[]Meta](t, r.want(200, "GET", "/api/trash", nil)); len(l) != 1 || l[0].Deleted.IsZero() {
		t.Fatalf("%+v", l)
	}
}

// The whole way with a volume that really is full: tools/test/server-full.e2e.js.
func TestNoSpaceIsSaidAndDoesNotTakeTheServerAway(t *testing.T) {
	r := newRig(t, nil)
	for err, want := range map[error]int{
		&os.PathError{Op: "write", Path: "x", Err: syscall.ENOSPC}:                           507,
		fmt.Errorf("saving: %w", &os.PathError{Op: "write", Path: "x", Err: syscall.EDQUOT}): 507,
		&os.PathError{Op: "write", Path: "x", Err: syscall.EIO}:                              500,
	} {
		w := httptest.NewRecorder()
		r.srv.storeError(w, httptest.NewRequest("PUT", "/api/diagrams/x", nil), err)
		if w.Code != want || strings.Contains(w.Body.String(), "disk of the server is full") != (want == 507) {
			t.Error(err, w.Code, w.Body.String())
		}
	}
	for err, want := range map[error]string{syscall.ENOSPC: `200 {"status":"disk full"}`, syscall.EROFS: `503 {"error":"storage is not writable"}`} {
		r.srv.healthAt, r.srv.healthErr = time.Now(), fmt.Errorf("data directory is not writable: %w", err)
		code, body, _ := r.do("GET", "/healthz", nil)
		if got := fmt.Sprintf("%d %s", code, strings.TrimSpace(string(body))); got != want {
			t.Errorf("%s, want %s", got, want)
		}
	}
}

func TestSettings(t *testing.T) {
	for v, want := range map[string]bool{"1": true, "true": true, "YES": true, "0": false, "off": false} {
		t.Setenv("VC_SECURE_COOKIE", v)
		if c, err := loadConfig(); err != nil || c.secureCookie != want {
			t.Error(v, c.secureCookie, err)
		}
	}
	t.Setenv("VC_SECURE_COOKIE", "secure")
	if _, err := loadConfig(); err == nil {
		t.Error("an unknown value must not mean off")
	}
	t.Setenv("VC_SECURE_COOKIE", "1")
	t.Setenv("VC_ALLOWED_HOSTS", "Charts.lan:8443, [::1]:8080,10.0.0.5")
	if c, err := loadConfig(); err != nil || strings.Join(c.hosts, " ") != "charts.lan [::1] 10.0.0.5" {
		t.Error(c.hosts, err)
	}
	t.Setenv("VC_ALLOWED_HOSTS", "https://charts.lan")
	if _, err := loadConfig(); err == nil {
		t.Error("a URL is not a host name")
	}
}

func TestWithoutSignInOnlyPrivateNamesWork(t *testing.T) {
	r := newRig(t, func(c *config) { c.noAuth = true })
	for host, want := range map[string]int{"localhost:8080": 200, "127.0.0.1:8080": 200, "[::1]:8080": 200, "nas": 200, "charts.home.arpa": 200, "charts.lan.": 200, "rebind.example.com": 421, "evil.lan.example": 421, "1.2.3.4.nip.io": 421} {
		r.want(want, "GET", "/api/diagrams", nil, "Host", host)
	}
	for _, site := range []string{"cross-site", "same-site"} { // <img src=…/api/backup> on another page
		r.want(403, "GET", "/api/backup", nil, "Sec-Fetch-Site", site)
	}
	r.want(200, "GET", "/api/backup", nil, "Sec-Fetch-Site", "none")
	r2 := newRig(t, func(c *config) { c.noAuth = true; c.hosts = []string{"charts.example.com"} })
	r2.want(200, "GET", "/api/diagrams", nil, "Host", "charts.example.com")
	r2.want(421, "GET", "/api/diagrams", nil, "Host", "localhost")
}

func TestRefusalsCannotFloodTheLog(t *testing.T) {
	r := newRig(t, nil)
	for range 500 {
		r.want(403, "POST", "/"+strings.Repeat("a", 5000), nil, "Origin", "https://evil.example")
	}
	if n := len(r.log.String()); n > 20_000 {
		t.Fatalf("%d bytes of log", n)
	}
}

func TestATeamMaySignInAtOnce(t *testing.T) {
	r := newRig(t, nil)
	var wg sync.WaitGroup
	var bad atomic.Int32
	for range 30 {
		wg.Go(func() {
			if login(r.srv.auth, "proxy", testPassword) == "" {
				bad.Add(1)
			}
		})
	}
	wg.Wait()
	if bad.Load() > 0 {
		t.Fatalf("%d of 30 correct sign-ins were refused", bad.Load())
	}
	// Guessing in parallel is still stopped after the same number of attempts.
	var tried atomic.Int32
	for range 40 {
		wg.Go(func() {
			if _, tooMany := r.srv.auth.login("guesser", "nope"); !tooMany {
				tried.Add(1)
			}
		})
	}
	wg.Wait()
	if tried.Load() != failsPerPeer {
		t.Fatalf("%d guesses got through", tried.Load())
	}
}

func TestConnectionsAreLimited(t *testing.T) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	lim := limitListener{l, make(chan struct{}, 2)}
	got := make(chan net.Conn, 3)
	go func() {
		for range 3 {
			c, err := lim.Accept()
			if err != nil {
				return
			}
			got <- c
		}
	}()
	for range 3 {
		if _, err := net.Dial("tcp", l.Addr().String()); err != nil {
			t.Fatal(err)
		}
	}
	a := <-got
	<-got
	select {
	case <-got:
		t.Fatal("a third connection was accepted")
	case <-time.After(100 * time.Millisecond):
	}
	a.Close()
	a.Close() // closing twice frees one place
	<-got
	l.Close()
}
