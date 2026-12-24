# Browser requirements

VisionChart is one HTML file without a build step for older browsers, so what a browser has to support is exactly
what the source uses.

| Browser | Minimum | Released | How it was checked |
|---|---|---|---|
| Chrome, Chromium | **80** | February 2020 | original builds: 79 does not start; 80, 83, 84, 86, 87, 88, 90 and later pass |
| Edge | **80** | February 2020 | same engine as Chrome 80; real Edge 95 (the oldest Microsoft still offers) and 159 pass |
| Firefox | **78** | June 2020 | original builds: 77 does not start; 78, 84, 102, 162 and others pass |
| Safari on macOS | **13.1** | March 2020 | WebKit builds of the same generation: 14.0 to 26 pass; see the note on 13.1 |
| Safari and every browser on iPhone and iPad | **iOS 13.4** | March 2020 | from the feature data; touch checked on an emulated iPhone and iPad |
| Chrome on Android, Android WebView | **80** | February 2020 | from the feature data; touch checked on two emulated phones |
| Samsung Internet | 13 | December 2020 | from the feature data |
| Firefox on Android | 79 | July 2020 | from the feature data |
| Opera | 67 | March 2020 | from the feature data |
| Internet Explorer | none | | does not run |

An older browser shows a short message that says so after a few seconds. Diagrams stored in it are not touched.

The Docker version has the same requirements for the browsers that connect to it.

## What sets the limit

| Feature | Chrome | Firefox | Safari |
|---|---|---|---|
| `?.` and `??` | **80** | 74 | **13.1** |
| regular expressions with the `s` flag and `\p{…}` | 64 | **78** | 11.1 |
| Pointer Events | 55 | 59 | 13 |
| `ResizeObserver` | 64 | 69 | 13.1 |

The numbers come from [MDN's browser compatibility data](https://github.com/mdn/browser-compat-data) and agree with
what the test runs found. None of these can be filled in from outside: the first two are syntax, and a browser that
does not know them refuses the whole script.

## What is different in older browsers

Everything works from the minimum up. These are the details:

- **Before Chrome 84 and Safari 14.1** some rows are spaced a little differently (no `gap` in flexible boxes).
- **Before Chrome 111, Firefox 113 and Safari 16.2** coloured page tabs and tags have a plain background
  (`color-mix()`).
- **Before Firefox 113 and Safari 16.4** ZIP-based files (Word, Excel, several CSV files) are larger,
  because the browser cannot compress; compressed draw.io files are read with a decoder in the app.
- **Chrome is the fastest with very large pages.** Firefox and Safari draw large SVG more slowly. With 1000 shapes
  and no graphics card, a frame while panning takes about 25 ms in Chrome, 60 ms in Firefox and 115 ms in WebKit.

**Safari 13.1.** Its engine was tested as WebKitGTK 2.28, the Linux port of that generation. 23 of 24 checks pass.
The last one, drawing with the mouse, cannot be tested there, because that port has no Pointer Events; Apple's
Safari has had them since version 13. WebKit 14.0, a build that has them, passes all 24. No test here ran on a real
Mac or iPhone.

## How the versions were tested

`tools/compat.js` goes through the app in one browser: start, dialogs, every import format, undo, layout, search,
checks, themes, every export format, the visual reports, redaction, autosave, drawing by hand with real mouse and
keyboard input, and a reload. It runs in old versions, too, and reports 29 checks: 24 at first, and five more since
the import of other tools' formats, notes and pictures was added. The table below is from the run with 24. The run
with 29 was repeated in Chrome 80 and 86, Firefox 78, WebKit 14.0 and Chromium 159; all pass.

```bash
node tools/compat.js chromium
```

```bash
node tools/compat.js firefox /path/to/a/firefox
```

The second argument is optional. For older versions, the Docker images of older Playwright releases contain a
matching set of Chromium, Firefox and WebKit. On 24 December 2026 these passed 24 of 24 checks:

| Playwright image | WebKit (Safari) | Firefox | Chromium |
|---|---|---|---|
| 1.3.0 | 14.0 | 78¹ | 86 |
| 1.8.1 | 14.1 | 85¹ | 90 |
| 1.12.3 | 14.2 | 89 | 93 |
| 1.17.2 | 15.4 | 94 | 98 |
| 1.22.2 | 15.4 | 99 | 102 |
| 1.25.2 | 16.0 | 103 | 105 |
| 1.32.3 | 16.4 | 111 | 112 |
| 1.38.1 | 17.0 | 117 | 117 |
| 1.45.3 | 17.4 | 127 | 127 |
| 1.52.0 | 18.4 | 137 | 136 |
| 1.58.2 | 26.0 | 146 | 145 |

¹ With the tab icon removed: these two modified builds crash on any SVG tab icon. Mozilla's original 78 and 84 do
not, and pass with the unchanged file.

The full test suite also runs in current Firefox and WebKit for every change (job `browsers` in
`.github/workflows/verify.yml`).
