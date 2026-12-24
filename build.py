#!/usr/bin/env python3
"""
VisionChart build script
========================

VisionChart ships as ONE self-contained HTML file: every script, stylesheet, font and icon is
inlined, so the app runs from a double-click, a USB stick or an air-gapped machine and never makes
a network request (the Content-Security-Policy in src/index.html enforces that).

The source lives in src/ as ordinary files so it can be read, reviewed and diffed. This script
stitches them back together:

    src/index.html   the page skeleton. It holds include markers of the form {{include path}}.
    src/...          the files those markers point at (paths are relative to src/).

Two marker forms, both exact and lossless:

  * A line that contains nothing but a marker is replaced, together with its line break, by the
    file's content. Source files end with a newline, so the output keeps one line per line.
  * A marker in the middle of a line is replaced in place, character for character.

Nothing else is rewritten: no minifying, no comment stripping, no reordering.

Two targets come from the same sources:

  standalone (default)  dist/visionchart.html, the single offline file. Its Content-Security-Policy
                        forbids every network request, and lines marked {{server path}} are left out.
  server                the page the Docker image serves. It adds the {{server path}} modules (saving to
                        the VisionChart server) and allows requests to its own origin only.

In both, {{script-hash}} in the Content-Security-Policy becomes the SHA-256 of the application
script, so the browser runs that script and nothing else.

Usage
-----
    python3 build.py                 # writes dist/visionchart.html
    python3 build.py --out other.html
    python3 build.py --check         # build in memory and compare with dist/visionchart.html
    python3 build.py --target server --out build/server.html

Only the Python 3 standard library is needed (3.8 or later).
"""

import argparse
import base64
import hashlib
import os
import re
import sys

# Repository root = the folder this script sits in, so the build works from any working directory.
ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')
DEFAULT_OUT = os.path.join(ROOT, 'dist', 'visionchart.html')

# {{include some/path.ext}}: the path may not contain spaces or braces.
MARKER = re.compile(r'\{\{include ([^\s{}]+)\}\}')
# {{server some/path.js}}: on a line of its own; only the server target includes it.
SERVER_MARKER = re.compile(r'\{\{server ([^\s{}]+)\}\}')
# The application script: the only <script> without a type attribute.
APP_SCRIPT = re.compile(r'<script>(.*?)</script>', re.S)


def read_text(path):
    """Read a UTF-8 source file exactly as stored (newline='' keeps \\r\\n untouched if a file ever
    has them, so the build never changes bytes behind the author's back)."""
    with open(path, encoding='utf-8', newline='') as fh:
        return fh.read()


def resolve(rel):
    """Turn a marker path into a file path under src/, refusing anything that escapes src/."""
    path = os.path.normpath(os.path.join(SRC, rel))
    if not path.startswith(SRC + os.sep):
        raise SystemExit('include outside src/: %s' % rel)
    if not os.path.isfile(path):
        raise SystemExit('missing include: %s' % rel)
    return path


def build(target='standalone'):
    """Return (html, included) where included lists the files in the order they were stitched in."""
    skeleton = read_text(os.path.join(SRC, 'index.html'))
    included = []
    out = []
    # keepends=True: each piece keeps its own line break, so whole-line markers can drop theirs.
    for line in skeleton.splitlines(keepends=True):
        bare = line.rstrip('\r\n')
        only_server = SERVER_MARKER.fullmatch(bare)
        if only_server:
            included.append(only_server.group(1))
            if target == 'server':
                out.append(read_text(resolve(only_server.group(1))))
            continue
        whole = MARKER.fullmatch(bare)
        if whole:
            # Whole-line marker: the included file brings its own trailing newline.
            rel = whole.group(1)
            included.append(rel)
            out.append(read_text(resolve(rel)))
            continue

        # Inline markers (for example inside <style id="pbFonts">…</style>) are swapped in place.
        def swap(match):
            included.append(match.group(1))
            return read_text(resolve(match.group(1)))

        out.append(MARKER.sub(swap, line))
    html = ''.join(out)
    # The policy names the script by its hash, so it is filled in last, once the script is complete.
    scripts = APP_SCRIPT.findall(html)
    if len(scripts) != 1:
        raise SystemExit('expected exactly one application script, found %d' % len(scripts))
    digest = base64.b64encode(hashlib.sha256(scripts[0].encode('utf-8')).digest()).decode('ascii')
    for marker, value in (('{{script-hash}}', "'sha256-%s'" % digest),
                          ('{{connect-src}}', "'self'" if target == 'server' else "'none'")):
        if html.count(marker) != 1:
            raise SystemExit('expected exactly one %s, found %d' % (marker, html.count(marker)))
        html = html.replace(marker, value)
    return html, included


def main():
    ap = argparse.ArgumentParser(description='Build dist/visionchart.html from src/.')
    ap.add_argument('--out', default=DEFAULT_OUT, help='where to write the single-file app')
    ap.add_argument('--check', action='store_true',
                    help='do not write; exit 1 if the build differs from the file at --out')
    ap.add_argument('--target', choices=('standalone', 'server'), default='standalone',
                    help='standalone: the offline file; server: the page for the Docker image')
    args = ap.parse_args()
    if args.target == 'server' and args.out == DEFAULT_OUT:
        ap.error('--target server needs --out: dist/visionchart.html is the offline file')

    html, included = build(args.target)
    data = html.encode('utf-8')
    digest = hashlib.sha256(data).hexdigest()

    # Every file under src/ should be used exactly once; a forgotten file is almost always a bug.
    on_disk = sorted(os.path.relpath(os.path.join(d, f), SRC).replace(os.sep, '/')
                     for d, _, files in os.walk(SRC) for f in files)
    unused = [f for f in on_disk if f != 'index.html' and f not in included]
    twice = sorted({f for f in included if included.count(f) > 1})
    if unused or twice:
        raise SystemExit('unused files: %s  included twice: %s' % (unused, twice))

    if args.check:
        current = open(args.out, 'rb').read() if os.path.exists(args.out) else b''
        same = current == data
        print('%s: %s (%d bytes, sha256 %s)' % (args.out, 'up to date' if same else 'DIFFERS',
                                                len(data), digest[:16]))
        sys.exit(0 if same else 1)

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, 'wb') as fh:
        fh.write(data)
    print('wrote %s: %d files, %d bytes, sha256 %s' % (args.out, len(included), len(data), digest[:16]))


if __name__ == '__main__':
    main()
