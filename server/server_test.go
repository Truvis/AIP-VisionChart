package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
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
	r.srv = &server{cfg: cfg, store: st, log: slog.New(slog.NewTextHandler(io.Discard, nil))}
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
	return parse[Meta](r.t, r.want(200, "PUT", "/api/diagrams/"+m.ID, map[string]any{"doc": doc(title, 3), "auto": auto, "note": note}, "If-Match", fmt.Sprint(m.Rev)))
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
	if got, _, err := st.read(m.ID, 1); err != nil || got.Rev != 2 {
		t.Fatalf("%+v %v", got, err)
	}
	if left, _ := filepath.Glob(filepath.Join(r.srv.cfg.data, ".backup-*")); len(left) != 0 {
		t.Error("temporary backup left behind")
	}
}

func TestGeneratedPasswordIsShownOnceAndStoredHashed(t *testing.T) {
	st, err := openStore(t.TempDir(), time.Minute, 5)
	if err != nil {
		t.Fatal(err)
	}
	a, pw, err := setupAuth(st, "")
	if err != nil || len(pw) < 20 || a.login("x", pw) == "" {
		t.Fatal(pw, err)
	}
	b, _ := st.root.ReadFile("password.json")
	if strings.Contains(string(b), pw) {
		t.Fatal("password stored in clear")
	}
	a2, pw2, err := setupAuth(st, "")
	if err != nil || pw2 != "" || a2.login("x", pw) == "" {
		t.Fatal("second start must keep the password", pw2, err)
	}
	if _, _, err := setupAuth(st, "short"); err == nil {
		t.Fatal("short password accepted")
	}
}
