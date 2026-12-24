// Limits that keep a small container alive when many people, or someone who never signed in, ask a lot.
package main

import (
	"net"
	"net/http"
	"os"
	"runtime/debug"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	maxConns   = 500     // an open connection costs about 50 KB
	largeBody  = 1 << 20 // requests above this size wait for one of largeSlots
	largeSlots = 3
	slowest    = 32 << 10 // bytes per second a slow line is given time for
	logPerMin  = 30       // lines a minute about refused requests
)

// useMemoryLimit tells the garbage collector about the container's memory limit, of which it otherwise
// knows nothing. GOMEMLIMIT, if set, wins.
func useMemoryLimit() {
	if os.Getenv("GOMEMLIMIT") != "" {
		return
	}
	for _, f := range []string{"/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"} {
		b, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		if n, err := strconv.ParseInt(strings.TrimSpace(string(b)), 10, 64); err == nil && n > 0 && n < 1<<40 {
			debug.SetMemoryLimit(n / 4 * 3)
		}
		return
	}
}

// limitListener accepts at most cap(slots) connections at a time; more wait in the kernel's queue.
type limitListener struct {
	net.Listener
	slots chan struct{}
}

type limitConn struct {
	net.Conn
	free func()
}

func (l limitListener) Accept() (net.Conn, error) {
	l.slots <- struct{}{}
	c, err := l.Listener.Accept()
	if err != nil {
		<-l.slots
		return nil, err
	}
	return &limitConn{c, sync.OnceFunc(func() { <-l.slots })}, nil
}

func (c *limitConn) Close() error {
	defer c.free()
	return c.Conn.Close()
}

// allowTime extends the server's one-minute deadlines for n bytes on a slow line. Only signed-in requests
// get this far.
func allowTime(w http.ResponseWriter, n int64) {
	c, d := http.NewResponseController(w), time.Minute+time.Duration(n/slowest)*time.Second
	_ = c.SetReadDeadline(time.Now().Add(d))
	_ = c.SetWriteDeadline(time.Now().Add(d + time.Minute))
}

// refused logs something that anyone who can reach the port can cause. Past logPerMin lines a minute it
// only counts, so nobody can fill the disk with the log.
func (s *server) refused(event string, r *http.Request) {
	s.logMu.Lock()
	defer s.logMu.Unlock()
	if now := time.Now(); now.Sub(s.logFrom) > time.Minute {
		if s.logLines > logPerMin {
			s.log.Warn("more requests were refused than are logged", "count", s.logLines-logPerMin)
		}
		s.logFrom, s.logLines = now, 0
	}
	if s.logLines++; s.logLines <= logPerMin {
		p := r.URL.Path
		s.log.Warn(event, "client", peer(r), "path", p[:min(len(p), 100)])
	}
}
