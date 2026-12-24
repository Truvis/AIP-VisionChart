// VisionChart server: serves the editor and stores diagrams with their history.
//
// Standard library only, one static binary, one data directory. It is meant for one person or a team
// that trusts each other: there is one shared password and no roles. Put it behind a TLS-terminating
// reverse proxy when it is reachable from anywhere but your own network.
//
// Settings are environment variables; see config below and docs/DEPLOYMENT.md.
package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"regexp"
	"slices"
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
	switch v := strings.ToLower(env("VC_SECURE_COOKIE", "0")); v {
	case "1", "true", "yes", "on":
		c.secureCookie = true
	case "0", "false", "no", "off":
	default:
		return c, fmt.Errorf("VC_SECURE_COOKIE must be 1 or 0, not %q", v)
	}
	for _, h := range strings.Split(env("VC_ALLOWED_HOSTS", ""), ",") {
		if h = strings.TrimSpace(h); h == "" {
			continue
		}
		if strings.ContainsAny(h, "/* ") {
			return c, fmt.Errorf("VC_ALLOWED_HOSTS takes host names such as charts.example.com, not %q", h)
		}
		c.hosts = append(c.hosts, hostName(h))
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

	healthMu  sync.Mutex
	healthAt  time.Time
	healthErr error

	logMu    sync.Mutex
	logFrom  time.Time
	logLines int

	large chan struct{} // see largeSlots
}

// healthy tests the volume at most every ten seconds, so asking for it cannot be used to wear the disk.
func (s *server) healthy() error {
	s.healthMu.Lock()
	defer s.healthMu.Unlock()
	if time.Since(s.healthAt) > 10*time.Second {
		s.healthAt, s.healthErr = time.Now(), s.store.writable()
		if s.healthErr != nil {
			s.log.Error("health", "err", s.healthErr.Error())
		}
	}
	return s.healthErr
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
	case diskFull(err):
		s.log.Error("storage", "path", r.URL.Path, "err", err.Error())
		s.fail(w, http.StatusInsufficientStorage, "the disk of the server is full; delete diagrams and empty the trash, or give it more space")
	default:
		// The cause goes to the log, not to the client.
		s.log.Error("storage", "path", r.URL.Path, "err", err.Error())
		s.fail(w, http.StatusInternalServerError, "the server could not read or write its storage")
	}
}

// body reads { "doc": …, "note": "…", "auto": true, "own": true }, at most the configured size. doc is a part of the
// buffer the request was read into, so a diagram is in memory once.
func (s *server) body(w http.ResponseWriter, r *http.Request, use func(doc []byte, note string, auto, own bool)) {
	n := r.ContentLength
	if n > s.cfg.maxBytes {
		s.fail(w, http.StatusRequestEntityTooLarge, fmt.Sprintf("the diagram is larger than %d MB", s.cfg.maxBytes>>20))
		return
	}
	if n < 0 || n > largeBody { // unknown counts as large
		select {
		case s.large <- struct{}{}:
			defer func() { <-s.large }()
		case <-time.After(20 * time.Second):
			w.Header().Set("Retry-After", "15")
			s.fail(w, http.StatusServiceUnavailable, "the server is busy with other large diagrams")
			return
		case <-r.Context().Done():
			return
		}
	}
	allowTime(w, max(n, 0))
	var buf bytes.Buffer
	buf.Grow(int(max(n, 0)) + bytes.MinRead)
	_, err := buf.ReadFrom(http.MaxBytesReader(w, r.Body, s.cfg.maxBytes))
	var big *http.MaxBytesError
	if errors.As(err, &big) {
		s.fail(w, http.StatusRequestEntityTooLarge, fmt.Sprintf("the diagram is larger than %d MB", s.cfg.maxBytes>>20))
		return
	}
	if err != nil || !json.Valid(buf.Bytes()) {
		s.fail(w, http.StatusBadRequest, "the request is not valid JSON")
		return
	}
	var doc []byte
	note, auto, own, in := "", false, false, &scanner{b: buf.Bytes()}
	in.object(func(key string) {
		switch v := in.skip(); key {
		case "doc":
			doc = v
		case "note":
			note = strings.TrimSpace(text(v))
		case "auto":
			auto = string(v) == "true"
		case "own":
			own = string(v) == "true"
		}
	})
	short := []rune(note)
	use(doc, string(short[:min(len(short), 200)]), auto, own)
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
		switch err := s.healthy(); {
		case err == nil:
			s.json(w, 200, map[string]string{"status": "ok"})
		case diskFull(err): // still 200: a proxy that takes the server away would also take away the way to make room
			s.json(w, 200, map[string]string{"status": "disk full"})
		default:
			s.fail(w, http.StatusServiceUnavailable, "storage is not writable")
		}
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
		s.body(w, r, func(doc []byte, note string, _, _ bool) {
			m, err := s.store.create(doc, note)
			if err != nil {
				s.storeError(w, r, err)
				return
			}
			s.log.Info("diagram created", "id", m.ID, "client", peer(r))
			s.json(w, http.StatusCreated, m.summary())
		})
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
		s.body(w, r, func(doc []byte, note string, auto, own bool) {
			m, err := s.store.save(r.PathValue("id"), base, doc, note, auto, own)
			if err != nil {
				s.storeError(w, r, err)
				return
			}
			if !auto {
				s.log.Info("diagram saved", "id", m.ID, "rev", m.Rev, "client", peer(r))
			}
			s.json(w, 200, m.summary())
		})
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

// read answers with the stored document and its revision in the ETag header. It passes the file on piece by
// piece, still compressed if the client takes that, so reading costs next to no memory.
func (s *server) read(w http.ResponseWriter, r *http.Request) {
	rev := 0
	if v := r.PathValue("rev"); v != "" {
		var err error
		if rev, err = strconv.Atoi(v); err != nil || rev < 1 {
			s.fail(w, http.StatusNotFound, "not found")
			return
		}
	}
	m, f, err := s.store.open(r.PathValue("id"), rev)
	if err != nil {
		s.storeError(w, r, err)
		return
	}
	defer f.Close()
	if rev == 0 {
		rev = m.Rev
	}
	body, h := io.Reader(f), w.Header()
	h.Set("ETag", `"`+strconv.Itoa(rev)+`"`)
	h.Set("Content-Type", "application/json; charset=utf-8")
	h.Set("Vary", "Accept-Encoding")
	if a := r.Header.Get("Accept-Encoding"); strings.Contains(a, "gzip") && !strings.Contains(a, "gzip;q=0") {
		h.Set("Content-Encoding", "gzip")
	} else if body, err = gzip.NewReader(f); err != nil {
		s.storeError(w, r, err)
		return
	}
	for _, v := range m.Versions {
		if v.Rev == rev {
			allowTime(w, int64(v.Bytes))
		}
	}
	s.send(w, r, body)
}

// send copies a stored file to the client. If the file turns out to be damaged the connection is cut, so
// the client sees an error and not a short but complete looking answer.
func (s *server) send(w http.ResponseWriter, r *http.Request, body io.Reader) {
	if _, err := io.Copy(w, body); err != nil && r.Context().Err() == nil {
		s.log.Error("sending failed", "path", r.URL.Path, "err", err.Error())
		panic(http.ErrAbortHandler)
	}
}

// backup streams a ZIP. Nothing is written to the volume, so it also works when the volume is full.
func (s *server) backup(w http.ResponseWriter, r *http.Request) {
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(2 * time.Hour))
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", `attachment; filename="visionchart-backup-`+time.Now().UTC().Format("2006-01-02")+`.zip"`)
	if err := s.store.writeBackup(w); err != nil {
		s.log.Error("backup not completed", "client", peer(r), "err", err.Error())
		panic(http.ErrAbortHandler) // the browser reports a failed download
	}
	s.log.Info("backup downloaded", "client", peer(r))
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
	_ = http.NewResponseController(w).SetReadDeadline(time.Now().Add(10 * time.Second))
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&in) != nil {
		s.fail(w, http.StatusBadRequest, "the request is not valid JSON")
		return
	}
	client := peer(r)
	token, tooMany := s.auth.login(client, in.Password)
	if tooMany {
		s.refused("sign-in blocked", r)
		w.Header().Set("Retry-After", "600")
		s.fail(w, http.StatusTooManyRequests, "too many attempts, try again in ten minutes")
		return
	}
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
		if r.URL.Path != "/healthz" && !s.hostAllowed(r.Host) {
			s.refused("unknown host name", r)
			s.fail(w, http.StatusMisdirectedRequest, "this server does not answer to that host name; add it to VC_ALLOWED_HOSTS")
			return
		}
		// Nothing below /api is meant to be linked to or embedded by another site, reading included.
		if f := r.Header.Get("Sec-Fetch-Site"); (f == "cross-site" || f == "same-site") && strings.HasPrefix(r.URL.Path, "/api/") {
			s.refused("cross-site request refused", r)
			s.fail(w, http.StatusForbidden, "cross-site request refused")
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			if err := cross.Check(r); err != nil {
				s.refused("cross-site request refused", r)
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

// hostName reduces a Host header or a setting to the bare name: no port, no trailing dot, lower case.
func hostName(host string) string {
	if i := strings.LastIndex(host, ":"); i > strings.LastIndex(host, "]") && strings.Count(host, ":") == 1 || i > 0 && host[i-1] == ']' {
		host = host[:i]
	}
	return strings.TrimSuffix(strings.ToLower(host), ".")
}

// hostAllowed checks the name a request came in under. Without a list every name is fine as long as people
// sign in: the session cookie belongs to one name. Without sign-in only names are accepted that nobody can
// register, because a web site could otherwise point its own name at this server and read everything (DNS
// rebinding).
func (s *server) hostAllowed(host string) bool {
	host = hostName(host)
	if len(s.cfg.hosts) > 0 {
		return slices.Contains(s.cfg.hosts, host)
	}
	if !s.cfg.noAuth || !strings.Contains(host, ".") || net.ParseIP(strings.Trim(host, "[]")) != nil {
		return true
	}
	for _, private := range []string{".local", ".localhost", ".lan", ".home", ".internal", ".home.arpa"} {
		if strings.HasSuffix(host, private) {
			return true
		}
	}
	return false
}

// healthcheck is what the container's HEALTHCHECK runs: the image has no shell or curl.
func healthcheck(addr string) int {
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return 1
	}
	if ip := net.ParseIP(host); host == "" || ip != nil && ip.IsUnspecified() {
		host = "127.0.0.1"
	}
	c := http.Client{Timeout: 3 * time.Second, Transport: &http.Transport{}} // no proxy, whatever the environment says
	r, err := c.Get("http://" + net.JoinHostPort(host, port) + "/healthz")
	if err != nil || r.StatusCode != 200 {
		return 1
	}
	return 0
}

func newServer(cfg config, st *Store, log *slog.Logger) *server {
	return &server{cfg: cfg, store: st, log: log, large: make(chan struct{}, largeSlots)}
}

func run() error {
	useMemoryLimit()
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
	st.log = log
	if err := st.lock(15 * time.Second); err != nil {
		return err
	}
	st.tidy()
	s := newServer(cfg, st, log)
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
	srv := &http.Server{Addr: cfg.addr, Handler: s.routes(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 60 * time.Second, WriteTimeout: 60 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16 << 10}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	errc := make(chan error, 1)
	l, err := net.Listen("tcp", cfg.addr)
	if err != nil {
		return err
	}
	go func() { errc <- srv.Serve(limitListener{l, make(chan struct{}, maxConns)}) }()
	log.Info("listening", "addr", cfg.addr, "version", version, "signIn", !cfg.noAuth)
	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
		c, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		defer cancel()
		if srv.Shutdown(c) != nil { // someone is still downloading
			return srv.Close()
		}
		return nil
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
