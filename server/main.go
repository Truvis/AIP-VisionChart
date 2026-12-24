// VisionChart server: serves the editor and stores diagrams with their history.
//
// Standard library only, one static binary, one data directory. It is meant for one person or a team
// that trusts each other: there is one shared password and no roles. Put it behind a TLS-terminating
// reverse proxy when it is reachable from anywhere but your own network.
//
// Settings are environment variables; see config below and docs/DEPLOYMENT.md.
package main

import (
	"archive/zip"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

var version = "dev" // set by the Docker build

type config struct {
	addr, data, page string
	password         string
	noAuth           bool
	secureCookie     bool
	hosts            []string
	maxBytes         int64
	merge            time.Duration
	keep             int
}

func env(k, def string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return def
}

func envInt(k string, def, lo, hi int) (int, error) {
	n, err := strconv.Atoi(env(k, strconv.Itoa(def)))
	if err != nil || n < lo || n > hi {
		return 0, fmt.Errorf("%s must be a number from %d to %d", k, lo, hi)
	}
	return n, nil
}

func loadConfig() (config, error) {
	c := config{addr: env("VC_ADDR", ":8080"), data: env("VC_DATA", "/data"), page: env("VC_PAGE", "/app/visionchart.html")}
	c.password = os.Getenv("VC_PASSWORD")
	if f := env("VC_PASSWORD_FILE", ""); f != "" { // Docker / Kubernetes secret
		b, err := os.ReadFile(f)
		if err != nil {
			return c, err
		}
		if c.password = strings.TrimRight(string(b), "\r\n"); c.password == "" {
			return c, errors.New("VC_PASSWORD_FILE is empty")
		}
	}
	switch a := env("VC_AUTH", "password"); a {
	case "password":
	case "none":
		c.noAuth = true
	default:
		return c, fmt.Errorf("VC_AUTH must be password or none, not %q", a)
	}
	c.secureCookie = env("VC_SECURE_COOKIE", "0") == "1"
	for _, h := range strings.Split(env("VC_ALLOWED_HOSTS", ""), ",") {
		if h = strings.ToLower(strings.TrimSpace(h)); h != "" {
			c.hosts = append(c.hosts, h)
		}
	}
	mb, err := envInt("VC_MAX_MB", 25, 1, 500)
	if err != nil {
		return c, err
	}
	c.maxBytes = int64(mb) << 20
	min, err := envInt("VC_AUTOSAVE_MERGE_MINUTES", 10, 0, 1440)
	if err != nil {
		return c, err
	}
	c.merge = time.Duration(min) * time.Minute
	c.keep, err = envInt("VC_KEEP_AUTOSAVES", 100, 1, 10000)
	return c, err
}

type server struct {
	cfg   config
	store *Store
	auth  *Auth
	page  []byte
	csp   string
	log   *slog.Logger

	healthMu sync.Mutex
	healthAt time.Time
	healthOK bool
}

// healthy tests the volume at most every ten seconds, so asking for it cannot be used to wear the disk.
func (s *server) healthy() bool {
	s.healthMu.Lock()
	defer s.healthMu.Unlock()
	if time.Since(s.healthAt) > 10*time.Second {
		err := s.store.writable()
		if s.healthAt, s.healthOK = time.Now(), err == nil; err != nil {
			s.log.Error("health", "err", err.Error())
		}
	}
	return s.healthOK
}

var (
	appScript = regexp.MustCompile(`(?s)<script>(.*?)</script>`)
	metaCSP   = regexp.MustCompile(`http-equiv="Content-Security-Policy" content="([^"]*)"`)
)

// loadPage reads the editor and derives the Content-Security-Policy header from the page's own policy,
// after checking that the script hash in it is right. The header adds frame-ancestors, which a meta tag
// cannot set.
func (s *server) loadPage(b []byte) error {
	m, c := appScript.FindSubmatch(b), metaCSP.FindSubmatch(b)
	if m == nil || c == nil {
		return errors.New("the page has no application script or no policy; build it with: python3 build.py --target server --out …")
	}
	sum := sha256.Sum256(m[1])
	if want := "script-src 'sha256-" + base64.StdEncoding.EncodeToString(sum[:]) + "'"; !strings.Contains(string(c[1]), want) {
		return errors.New("the script hash in the page's policy does not match its script")
	}
	if !strings.Contains(string(c[1]), "connect-src 'self'") {
		return errors.New("this is the offline build, which cannot talk to a server; build it with --target server")
	}
	s.page, s.csp = b, string(c[1])+"; frame-ancestors 'none'"
	return nil
}

func (s *server) fail(w http.ResponseWriter, code int, msg string) {
	s.json(w, code, map[string]string{"error": msg})
}

func (s *server) json(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func (s *server) storeError(w http.ResponseWriter, r *http.Request, err error) {
	var c conflictError
	switch {
	case errors.As(err, &c):
		s.json(w, http.StatusConflict, map[string]any{"error": err.Error(), "current": c.Current.summary()})
	case errors.Is(err, errNotFound):
		s.fail(w, http.StatusNotFound, "not found")
	case errors.Is(err, errBadDoc):
		s.fail(w, http.StatusUnprocessableEntity, err.Error())
	case errors.Is(err, errTooMany):
		s.fail(w, http.StatusInsufficientStorage, err.Error())
	default:
		// The cause goes to the log, not to the client.
		s.log.Error("storage", "path", r.URL.Path, "err", err.Error())
		s.fail(w, http.StatusInternalServerError, "the server could not read or write its storage")
	}
}

// body reads a request of at most the configured size: { "doc": …, "note": "…", "auto": true }.
func (s *server) body(w http.ResponseWriter, r *http.Request) (doc []byte, note string, auto, ok bool) {
	var in struct {
		Doc  json.RawMessage `json:"doc"`
		Note string          `json:"note"`
		Auto bool            `json:"auto"`
	}
	err := json.NewDecoder(http.MaxBytesReader(w, r.Body, s.cfg.maxBytes)).Decode(&in)
	var big *http.MaxBytesError
	if errors.As(err, &big) {
		s.fail(w, http.StatusRequestEntityTooLarge, fmt.Sprintf("the diagram is larger than %d MB", s.cfg.maxBytes>>20))
		return
	}
	if err != nil {
		s.fail(w, http.StatusBadRequest, "the request is not valid JSON")
		return
	}
	n := []rune(strings.TrimSpace(in.Note))
	return in.Doc, string(n[:min(len(n), 200)]), in.Auto, true
}

func (s *server) routes() http.Handler {
	open, api := http.NewServeMux(), http.NewServeMux()
	open.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Security-Policy", s.csp)
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(s.page)
	})
	open.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		if !s.healthy() {
			s.fail(w, http.StatusServiceUnavailable, "storage is not writable")
			return
		}
		s.json(w, 200, map[string]string{"status": "ok"})
	})
	open.HandleFunc("GET /api/me", func(w http.ResponseWriter, r *http.Request) {
		s.json(w, 200, map[string]any{"signedIn": s.auth == nil || s.auth.valid(r), "password": s.auth != nil, "version": version, "maxBytes": s.cfg.maxBytes})
	})
	open.HandleFunc("POST /api/login", s.login)
	open.HandleFunc("POST /api/logout", func(w http.ResponseWriter, r *http.Request) {
		if s.auth != nil {
			s.auth.logout(r)
		}
		http.SetCookie(w, s.cookie("", -1))
		s.json(w, 200, map[string]bool{"ok": true})
	})

	api.HandleFunc("GET /api/diagrams", s.lists("diagrams"))
	api.HandleFunc("GET /api/trash", s.lists("trash"))
	api.HandleFunc("POST /api/diagrams", func(w http.ResponseWriter, r *http.Request) {
		doc, note, _, ok := s.body(w, r)
		if !ok {
			return
		}
		m, err := s.store.create(doc, note)
		if err != nil {
			s.storeError(w, r, err)
			return
		}
		s.log.Info("diagram created", "id", m.ID, "client", peer(r))
		s.json(w, http.StatusCreated, m.summary())
	})
	api.HandleFunc("GET /api/diagrams/{id}", s.read)
	api.HandleFunc("GET /api/diagrams/{id}/versions/{rev}", s.read)
	api.HandleFunc("GET /api/diagrams/{id}/versions", func(w http.ResponseWriter, r *http.Request) {
		m, err := s.store.meta(r.PathValue("id"))
		if err != nil {
			s.storeError(w, r, err)
			return
		}
		s.json(w, 200, m)
	})
	api.HandleFunc("PUT /api/diagrams/{id}", func(w http.ResponseWriter, r *http.Request) {
		base, err := strconv.Atoi(strings.Trim(r.Header.Get("If-Match"), `"`))
		if err != nil {
			s.fail(w, http.StatusPreconditionRequired, "If-Match must carry the revision this change is based on")
			return
		}
		doc, note, auto, ok := s.body(w, r)
		if !ok {
			return
		}
		m, err := s.store.save(r.PathValue("id"), base, doc, note, auto)
		if err != nil {
			s.storeError(w, r, err)
			return
		}
		if !auto {
			s.log.Info("diagram saved", "id", m.ID, "rev", m.Rev, "client", peer(r))
		}
		s.json(w, 200, m.summary())
	})
	move := func(from, to, event string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			m, err := s.store.move(r.PathValue("id"), from, to)
			if err != nil {
				s.storeError(w, r, err)
				return
			}
			s.log.Info(event, "id", m.ID, "client", peer(r))
			s.json(w, 200, m.summary())
		}
	}
	api.HandleFunc("DELETE /api/diagrams/{id}", move("diagrams", "trash", "diagram moved to trash"))
	api.HandleFunc("POST /api/trash/{id}/restore", move("trash", "diagrams", "diagram restored"))
	api.HandleFunc("DELETE /api/trash/{id}", func(w http.ResponseWriter, r *http.Request) {
		if err := s.store.purge(r.PathValue("id")); err != nil {
			s.storeError(w, r, err)
			return
		}
		s.log.Info("diagram deleted for good", "id", r.PathValue("id"), "client", peer(r))
		s.json(w, 200, map[string]bool{"ok": true})
	})
	api.HandleFunc("GET /api/backup", s.backup)
	open.Handle("/api/", s.signedIn(api))
	return s.guard(open)
}

func (s *server) lists(area string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		l, err := s.store.list(area)
		if err != nil {
			s.storeError(w, r, err)
			return
		}
		s.json(w, 200, l)
	}
}

// read answers with the stored document and its revision in the ETag header.
func (s *server) read(w http.ResponseWriter, r *http.Request) {
	rev := 0
	if v := r.PathValue("rev"); v != "" {
		var err error
		if rev, err = strconv.Atoi(v); err != nil || rev < 1 {
			s.fail(w, http.StatusNotFound, "not found")
			return
		}
	}
	m, data, err := s.store.read(r.PathValue("id"), rev)
	if err != nil {
		s.storeError(w, r, err)
		return
	}
	if rev == 0 {
		rev = m.Rev
	}
	w.Header().Set("ETag", `"`+strconv.Itoa(rev)+`"`)
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, _ = w.Write(data)
}

// writeBackup puts a ZIP of all diagrams and the trash into w. The password file is not included.
func (s *Store) writeBackup(w io.Writer) error {
	s.mu.RLock()
	defer s.mu.RUnlock()
	z, fsys := zip.NewWriter(w), s.root.FS()
	for _, area := range []string{"diagrams", "trash"} {
		err := fs.WalkDir(fsys, area, func(p string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() || strings.HasSuffix(p, ".tmp") {
				return err
			}
			f, err := fsys.Open(p)
			if err != nil {
				return err
			}
			defer f.Close()
			e, err := z.CreateHeader(&zip.FileHeader{Name: p, Method: zip.Store, Modified: time.Now()})
			if err == nil {
				_, err = io.Copy(e, f)
			}
			return err
		})
		if err != nil {
			return err
		}
	}
	return z.Close()
}

// backup builds the ZIP in a temporary file first, so a slow download does not hold up saving.
func (s *server) backup(w http.ResponseWriter, r *http.Request) {
	raw := make([]byte, 8)
	_, _ = rand.Read(raw)
	name := ".backup-" + hex.EncodeToString(raw)
	f, err := s.store.root.OpenFile(name, os.O_CREATE|os.O_RDWR|os.O_EXCL, 0o600)
	if err != nil {
		s.storeError(w, r, err)
		return
	}
	defer func() { f.Close(); _ = s.store.root.Remove(name) }()
	if err := s.store.writeBackup(f); err != nil {
		s.storeError(w, r, err)
		return
	}
	size, err := f.Seek(0, io.SeekCurrent)
	if err == nil {
		_, err = f.Seek(0, io.SeekStart)
	}
	if err != nil {
		s.storeError(w, r, err)
		return
	}
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(30 * time.Minute))
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Length", strconv.FormatInt(size, 10))
	w.Header().Set("Content-Disposition", `attachment; filename="visionchart-backup-`+time.Now().UTC().Format("2006-01-02")+`.zip"`)
	_, _ = io.Copy(w, f)
	s.log.Info("backup downloaded", "client", peer(r), "bytes", size)
}

func (s *server) cookie(v string, maxAge int) *http.Cookie {
	return &http.Cookie{Name: cookieName, Value: v, Path: "/", MaxAge: maxAge, HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: s.cfg.secureCookie}
}

func (s *server) login(w http.ResponseWriter, r *http.Request) {
	if s.auth == nil {
		s.json(w, 200, map[string]bool{"ok": true})
		return
	}
	var in struct {
		Password string `json:"password"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&in) != nil {
		s.fail(w, http.StatusBadRequest, "the request is not valid JSON")
		return
	}
	client := peer(r)
	if !s.auth.allow(client) {
		s.log.Warn("sign-in blocked", "client", client)
		w.Header().Set("Retry-After", "600")
		s.fail(w, http.StatusTooManyRequests, "too many attempts, try again in ten minutes")
		return
	}
	token := s.auth.login(client, in.Password)
	if token == "" {
		s.log.Warn("sign-in failed", "client", client)
		s.fail(w, http.StatusUnauthorized, "wrong password")
		return
	}
	s.log.Info("signed in", "client", client)
	http.SetCookie(w, s.cookie(token, int(sessionMax/time.Second)))
	s.json(w, 200, map[string]bool{"ok": true})
}

func (s *server) signedIn(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.auth != nil && !s.auth.valid(r) {
			s.fail(w, http.StatusUnauthorized, "sign in first")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// guard runs before everything else: security headers, the Host allowlist, and protection against
// requests that another web site makes with the visitor's cookie.
func (s *server) guard(next http.Handler) http.Handler {
	cross := http.NewCrossOriginProtection() // Sec-Fetch-Site, or Origin against Host
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		h.Set("Permissions-Policy", "camera=(), geolocation=(), microphone=(), payment=(), usb=()")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		h.Set("Cache-Control", "no-store")
		if len(s.cfg.hosts) > 0 && r.URL.Path != "/healthz" && !s.hostAllowed(r.Host) {
			s.fail(w, http.StatusMisdirectedRequest, "unknown host name")
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			if err := cross.Check(r); err != nil {
				s.log.Warn("cross-site request refused", "client", peer(r), "path", r.URL.Path)
				s.fail(w, http.StatusForbidden, "cross-site request refused")
				return
			}
			// A plain HTML form cannot send this type, so old browsers without the headers above are covered too.
			if ct := r.Header.Get("Content-Type"); r.ContentLength != 0 && !strings.HasPrefix(ct, "application/json") {
				s.fail(w, http.StatusUnsupportedMediaType, "send application/json")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func (s *server) hostAllowed(host string) bool {
	host = strings.ToLower(host)
	if i := strings.LastIndex(host, ":"); i > strings.LastIndex(host, "]") {
		host = host[:i]
	}
	for _, h := range s.cfg.hosts {
		if h == host {
			return true
		}
	}
	return false
}

// healthcheck is what the container's HEALTHCHECK runs: the image has no shell or curl.
func healthcheck(addr string) int {
	if strings.HasPrefix(addr, ":") {
		addr = "127.0.0.1" + addr
	}
	c := http.Client{Timeout: 3 * time.Second}
	r, err := c.Get("http://" + addr + "/healthz")
	if err != nil || r.StatusCode != 200 {
		return 1
	}
	return 0
}

func run() error {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg, err := loadConfig()
	if err != nil {
		return err
	}
	page, err := os.ReadFile(cfg.page)
	if err != nil {
		return err
	}
	st, err := openStore(cfg.data, cfg.merge, cfg.keep)
	if err != nil {
		return err
	}
	s := &server{cfg: cfg, store: st, log: log}
	if err := s.loadPage(page); err != nil {
		return err
	}
	if cfg.noAuth {
		log.Warn("sign-in is switched off (VC_AUTH=none): anyone who can reach this address can read and change every diagram")
	} else {
		a, generated, err := setupAuth(st, cfg.password)
		if err != nil {
			return err
		}
		if s.auth = a; generated != "" {
			// Plain text on purpose: this is the one moment the password exists, and it has to be found.
			fmt.Printf("\n  No VC_PASSWORD was set, so one was generated. It is shown only now:\n\n      %s\n\n", generated)
		}
	}
	srv := &http.Server{Addr: cfg.addr, Handler: s.routes(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 60 * time.Second, WriteTimeout: 60 * time.Second, IdleTimeout: 2 * time.Minute, MaxHeaderBytes: 16 << 10}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	errc := make(chan error, 1)
	go func() { errc <- srv.ListenAndServe() }()
	log.Info("listening", "addr", cfg.addr, "version", version, "signIn", !cfg.noAuth)
	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
		c, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		defer cancel()
		return srv.Shutdown(c)
	}
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "-health" {
		os.Exit(healthcheck(env("VC_ADDR", ":8080")))
	}
	if err := run(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		fmt.Fprintln(os.Stderr, "visionchart:", err)
		os.Exit(1)
	}
}
