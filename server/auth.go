// Sign-in: one shared password, server-side sessions, a brake on guessing.
//
// The password is stored as PBKDF2-HMAC-SHA256 with 600 000 iterations and a random salt. Sessions are
// random 256-bit tokens; the server keeps only their SHA-256, in memory, so a restart signs everyone
// out and a copy of the data directory contains no usable session.
package main

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"os"
	"sync"
	"time"
)

const (
	cookieName   = "visionchart_session"
	sessionIdle  = 12 * time.Hour
	sessionMax   = 7 * 24 * time.Hour
	pbkdf2Rounds = 600_000
	failsPerPeer = 8
	failsInAll   = 60
	failWindow   = 10 * time.Minute
	minPassword  = 10
	maxSessions  = 1000
)

type session struct{ created, seen time.Time }

type passwordFile struct {
	Salt   []byte `json:"salt"`
	Hash   []byte `json:"hash"`
	Rounds int    `json:"rounds"`
}

// Auth is nil when sign-in is switched off (VC_AUTH=none).
type Auth struct {
	mu       sync.Mutex
	pw       passwordFile
	sessions map[[32]byte]session
	fails    map[string][]time.Time
	slots    chan struct{} // hashing is expensive on purpose; bound how many run at once
	now      func() time.Time
}

func hashPassword(pw string, salt []byte, rounds int) []byte {
	key, err := pbkdf2.Key(sha256.New, pw, salt, rounds, 32)
	if err != nil {
		panic(err) // only for invalid parameters, which are constants here
	}
	return key
}

func newAuth(pf passwordFile) *Auth {
	return &Auth{pw: pf, sessions: map[[32]byte]session{}, fails: map[string][]time.Time{}, slots: make(chan struct{}, 2), now: time.Now}
}

func newPasswordFile(pw string, rounds int) passwordFile {
	salt := make([]byte, 16)
	_, _ = rand.Read(salt)
	return passwordFile{Salt: salt, Hash: hashPassword(pw, salt, rounds), Rounds: rounds}
}

// setupAuth uses the configured password, else the one generated at first start, else generates one and
// returns it so main can print it once. There is no state in which the server runs open by accident.
func setupAuth(s *Store, password string) (a *Auth, generated string, err error) {
	if password != "" {
		if len(password) < minPassword {
			return nil, "", errors.New("the password must have at least 10 characters")
		}
		return newAuth(newPasswordFile(password, pbkdf2Rounds)), "", nil
	}
	b, err := s.root.ReadFile("password.json")
	if err == nil {
		var pf passwordFile
		if json.Unmarshal(b, &pf) != nil || len(pf.Hash) != 32 || pf.Rounds < 100_000 {
			return nil, "", errors.New("password.json is damaged; delete it to get a new password at the next start")
		}
		return newAuth(pf), "", nil
	}
	if !errors.Is(err, os.ErrNotExist) {
		return nil, "", err
	}
	raw := make([]byte, 15)
	_, _ = rand.Read(raw)
	generated = base64.RawURLEncoding.EncodeToString(raw)
	pf := newPasswordFile(generated, pbkdf2Rounds)
	if b, err = json.Marshal(pf); err != nil {
		return nil, "", err
	}
	return newAuth(pf), generated, s.writeFile("password.json", asIs(b))
}

func peer(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// allow counts recent failures for this client and for everyone. The attempt is recorded before the
// password is checked, so parallel guesses cannot slip through.
func (a *Auth) allow(client string) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	now, total := a.now(), 0
	for k, l := range a.fails {
		i := 0
		for i < len(l) && now.Sub(l[i]) > failWindow {
			i++
		}
		if l = l[i:]; len(l) == 0 {
			delete(a.fails, k)
			continue
		}
		a.fails[k] = l
		total += len(l)
	}
	if len(a.fails[client]) >= failsPerPeer || total >= failsInAll {
		return false
	}
	a.fails[client] = append(a.fails[client], now)
	return true
}

// login returns a new session token, "" for a wrong password, or tooMany. The brake is asked only when it is
// this attempt's turn, so a team that signs in at the same moment does not count as many guesses.
func (a *Auth) login(client, password string) (token string, tooMany bool) {
	a.slots <- struct{}{}
	if !a.allow(client) {
		<-a.slots
		return "", true
	}
	ok := subtle.ConstantTimeCompare(hashPassword(password, a.pw.Salt, a.pw.Rounds), a.pw.Hash) == 1
	if ok {
		a.mu.Lock()
		delete(a.fails, client)
		a.mu.Unlock()
	}
	<-a.slots
	if !ok {
		return "", false
	}
	raw := make([]byte, 32)
	_, _ = rand.Read(raw)
	token = base64.RawURLEncoding.EncodeToString(raw)
	a.mu.Lock()
	defer a.mu.Unlock()
	now := a.now()
	for k, s := range a.sessions {
		if a.expired(s, now) || len(a.sessions) >= maxSessions {
			delete(a.sessions, k)
		}
	}
	a.sessions[sha256.Sum256([]byte(token))] = session{now, now}
	return token, false
}

func (a *Auth) expired(s session, now time.Time) bool {
	return now.Sub(s.seen) > sessionIdle || now.Sub(s.created) > sessionMax
}

// valid reports whether the request carries a live session and extends its idle time.
func (a *Auth) valid(r *http.Request) bool {
	c, err := r.Cookie(cookieName)
	if err != nil {
		return false
	}
	k := sha256.Sum256([]byte(c.Value))
	a.mu.Lock()
	defer a.mu.Unlock()
	s, ok := a.sessions[k]
	now := a.now()
	if !ok || a.expired(s, now) {
		delete(a.sessions, k)
		return false
	}
	s.seen = now
	a.sessions[k] = s
	return true
}

func (a *Auth) logout(r *http.Request) {
	if c, err := r.Cookie(cookieName); err == nil {
		a.mu.Lock()
		delete(a.sessions, sha256.Sum256([]byte(c.Value)))
		a.mu.Unlock()
	}
}
