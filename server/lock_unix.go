//go:build unix

package main

import (
	"errors"
	"syscall"
	"time"
)

// lock makes sure that only one server uses the data directory: two would accept the same revision twice.
// The old container may still be stopping when a new one starts, so it waits a little. A file system
// without locks (some network volumes) is accepted as it is.
func (s *Store) lock(wait time.Duration) error {
	f, err := s.root.Create(".lock")
	if err != nil {
		return err
	}
	for end := time.Now().Add(wait); ; time.Sleep(200 * time.Millisecond) {
		err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
		if !errors.Is(err, syscall.EWOULDBLOCK) {
			s.lockFile = f // held until the process ends
			return nil
		}
		if time.Now().After(end) {
			f.Close()
			return errors.New("another VisionChart server is using this data directory")
		}
	}
}
