// Reading what the lists need out of a document without building it in memory. A diagram may be 25 MB, and
// decoding it into Go values takes several times that; a few people saving at once would exceed the
// container's memory. The input has passed json.Valid, so this only has to find its way around in it.
package main

import (
	"encoding/json"
	"strings"
)

type scanner struct {
	b []byte
	i int
}

func (s *scanner) space() {
	for s.i < len(s.b) && (s.b[s.i] == ' ' || s.b[s.i] == '\t' || s.b[s.i] == '\n' || s.b[s.i] == '\r') {
		s.i++
	}
}

// peek returns the first byte of the next value or delimiter, 0 at the end.
func (s *scanner) peek() byte {
	if s.space(); s.i < len(s.b) {
		return s.b[s.i]
	}
	return 0
}

// skip passes over one value of any kind and returns its bytes. It counts brackets instead of calling
// itself, so deep nesting costs nothing.
func (s *scanner) skip() []byte {
	s.space()
	s.i = min(s.i, len(s.b))
	from, depth := s.i, 0
	for s.i < len(s.b) {
		switch c := s.b[s.i]; c {
		case '"':
			for s.i++; s.i < len(s.b) && s.b[s.i] != '"'; s.i++ {
				if s.b[s.i] == '\\' {
					s.i++
				}
			}
			s.i++
		case '{', '[':
			depth++
			s.i++
		case '}', ']':
			depth--
			s.i++
		case ',', ':', ' ', '\t', '\n', '\r':
			s.i++
			continue
		default: // number, true, false, null
			for s.i < len(s.b) && !strings.ContainsRune(",:]} \t\r\n", rune(s.b[s.i])) {
				s.i++
			}
		}
		if depth == 0 {
			break
		}
	}
	s.i = min(s.i, len(s.b))
	return s.b[from:s.i]
}

// object calls f for every key; f must consume the value. Anything but an object is skipped.
func (s *scanner) object(f func(key string)) {
	if s.peek() != '{' {
		s.skip()
		return
	}
	for s.i++; s.peek() == '"'; {
		key := text(s.skip())
		s.space()
		s.i++ // the colon
		f(key)
		if s.peek() == ',' {
			s.i++
		}
	}
	s.i++
}

// array calls f for every element; f must consume it. Anything but an array is skipped.
func (s *scanner) array(f func()) {
	if s.peek() != '[' {
		s.skip()
		return
	}
	for s.i++; s.peek() != ']' && s.i < len(s.b); {
		f()
		if s.peek() == ',' {
			s.i++
		}
	}
	s.i++
}

// text decodes a JSON string; any other value gives "".
func text(raw []byte) string {
	var t string
	if len(raw) == 0 || raw[0] != '"' || json.Unmarshal(raw, &t) != nil {
		return ""
	}
	return t
}
