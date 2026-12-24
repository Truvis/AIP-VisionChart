//go:build !unix

package main

import "time"

func (s *Store) lock(time.Duration) error { return nil }
