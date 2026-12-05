# VisionChart

**An offline, single-file diagram editor that understands networks.** Draw networks, homelabs,
racks, structured cabling, circuits, cloud architecture and threat models in one HTML file that
runs from a double-click, a USB stick or an air-gapped machine, and never makes a network request.

![The VisionChart editor showing the example homelab: shape library on the left, a network split into VLAN zones on the canvas, a VLAN legend, and the page inspector on the right](docs/screenshots/overview.png)

## Quick start

1. Download [`dist/visionchart.html`](dist/visionchart.html).
2. Open it in a current browser. That is the whole installation.

Your work autosaves in the browser that has the file open (localStorage, with IndexedDB for
large diagrams). Use **File → Export** to keep a `.json` copy or move it to another machine.
Nothing is uploaded anywhere.

## Contents

- [Why VisionChart](#why-visionchart)
- [A tour in screenshots](#a-tour-in-screenshots)
- [How it works](#how-it-works)
- [Feature reference](#feature-reference)
- [Offline and privacy](#offline-and-privacy)
- [Building from source](#building-from-source)
- [Checks](#checks)
- [Repository layout](#repository-layout)
- [Module map (load order)](#module-map-load-order)
- [Browser support](#browser-support)
- [Verification for this release](#verification-for-this-release)
- [Licence](#licence)

## Why VisionChart

Network and security diagrams are sensitive documents. An IP plan, a VLAN map, a firewall rule
table or an attack path tells an intruder exactly where to go. The usual ways to draw them are a
hosted diagram service, which keeps that data on someone else's infrastructure, or a large desktop
suite that has to be installed, licensed and kept up to date. Neither fits a SOC analyst's jump
box, an OT network, an audit, or a homelab owner who would rather not upload their floor plan.
VisionChart is built around four decisions that follow from that.

**1. No network, enforced rather than promised.** The page's Content Security Policy forbids
every fetch, so not even a bug can send data anywhere. Two checks run in CI on every push: one
parses the built file and fails on any network-capable code, the other drives 57 features in
Chromium and fails on a single request. See [Offline and privacy](#offline-and-privacy) and
[Checks](#checks).

**2. One file, nothing to install, no dependencies.** Scripts, styles, fonts and icons are all
inlined into one HTML file. There is no server, no account, no package manager and no runtime
dependency to go stale or be compromised. The file can be copied onto an isolated machine, sent
to an auditor, or archived next to the diagrams it made, and it opens in any current browser.

**3. Diagrams that know what they are drawing.** A generic drawing tool sees boxes and lines.
VisionChart's model knows that a zone is a subnet and a VLAN, that a device has interfaces and an
address, and that a link carries particular VLANs between two particular ports. That makes a
diagram something you can lint, the way you lint code: duplicate IPs, addresses outside their
subnet, VLAN mismatches across a trunk, overlapping subnets, unattached cables. The same model
produces inventory reports, cable and port maps, and a shareable homelab poster.

**4. The source you read is the source you run.** There is no minifier, transpiler or bundler.
`build.py` stitches `src/` into `dist/` byte for byte, CI fails if the committed build differs
from the sources, and every file and function is commented. What you audit is what executes.

## A tour in screenshots

All of these were taken from `dist/visionchart.html` in headless Chromium with the network
switched off; [`tools/screenshots.js`](tools/screenshots.js) regenerates them.

### VLAN-aware network diagrams

![The Office network template with the firewall selected; links are coloured by VLAN, trunks are thicker, and the inspector's Data tab shows the firewall's VLANs, hostname and IP](docs/screenshots/vlans.png)

The *Office network (6 VLANs)* template. Each zone carries a subnet and a VLAN, every link is
coloured by the VLANs it carries, and trunks are drawn thicker (a red dashed line would mark a
VLAN mismatch between the two ends). The firewall is selected, and the inspector's **Data** tab
shows its VLAN membership, hostname `fw01` and address `203.0.113.2`. Devices inherit gateway,
DNS and VLAN from the zone they sit in.

### Diagram checks

![The Check diagram dialog listing 2 errors, 4 warnings and 19 notes for the Homelab template](docs/screenshots/checks.png)

**Reports → Check diagram** on the *Homelab network* template, after three mistakes were added
for this picture: a copy-pasted IP, an IoT device given an address from the Services subnet, and
a cable left unattached at one end. The duplicate address is an error; addresses outside their
zone's subnet and the loose cable are warnings; unconnected or unowned assets are notes.

### Cable tracing through patch panels

![The Structured cabling template with a cable path traced from a switch port, through a patch panel and a wall plate, to a desk PC](docs/screenshots/cabling.png)

The *Structured cabling* template: an access switch patched to a 24-port panel, horizontal runs
to wall plates on the office floor, and the devices on each jack. Every line lands on a real
port. Right-click a cable → **Trace cable path** follows it end to end: here from switch port
`Gi1/0/1`, through panel port `2.01A` and wall plate `2.01`, to the desk PC, three segments on
VLAN 10.

### Rack elevations

![Two 12U rack elevations with a patch panel, switches, firewall, hypervisors, NAS, GPU server, PDU and UPS](docs/screenshots/rack.png)

Rack devices snap to the nearest U when dropped into a rack and are labelled beside it. Names
that do not fit a 1U face move beside the rack; the inspector sets that per device or per rack.

### Homelab: YAML in, poster out

![The example homelab imported from YAML: internet, ONT, OPNsense firewall, a core switch with per-port VLAN colours, and four devices below](docs/screenshots/homelab.png)

[`examples/homelab-example.yaml`](examples/homelab-example.yaml) imported with **File → Import
homelab YAML…**. The import builds the firewall, switch ports coloured by VLAN, links whose width
follows their speed, and separate pages for the hypervisor's guests and the request path. The
reader also accepts the `inventory.yaml` of
[Goblinmine's homelab-diagram](https://github.com/Goblinmine/homelab-diagram), and the export
round-trips.

![The Visual report dialog: settings on the left, a dark poster of the homelab on the right with networks, legend, devices and services](docs/screenshots/poster.png)

**Reports → Visual report (poster)…** turns the same model into an r/homelab-style poster, with
options to hide your domain, public IPs, all IPs, MACs, SSIDs and owners before you share it.
It exports SVG, PNG or PDF.

### Security diagrams and themes

![The Attack path template in the dark SOC night theme: an intrusion chain across ATT&CK tactic columns with technique IDs on each step](docs/screenshots/threat.png)

The *Attack path* template in the *SOC night* theme: an illustrative intrusion laid out across
ATT&CK tactics with a technique ID on each hop. The other security templates cover STRIDE, Zero
Trust (NIST SP 800-207), a SOC telemetry pipeline, a DMZ, the ICS / OT Purdue model and incident
response (NIST SP 800-61r3). There are 50 themes, including high-contrast and colour-blind safe
ones, and a theme maker that checks contrast.

### 31 templates

![The Templates dialog with category filters and cards for Homelab network, SOC telemetry pipeline, DMZ web stack, Zero Trust architecture, Attack path and STRIDE threat model](docs/screenshots/templates.png)

## How it works

```mermaid
flowchart LR
  subgraph SRC["src/ : readable sources"]
    IDX["index.html<br/>CSP + include markers"]
    JS["js/*.js<br/>36 files, in load order"]
    CSS["css/, head/, html/<br/>styles, fonts, icons, markup"]
  end
  BUILD["build.py<br/>lossless stitch"]
  DIST["dist/visionchart.html<br/>one self-contained file"]
  subgraph BROWSER["Browser, CSP: no network"]
    APP["one 'use strict' script<br/>model → SVG"]
    STORE[("localStorage<br/>IndexedDB")]
  end
  USER["files you pick<br/>import / export"]
  subgraph CI["CI on every push"]
    C1["build.py --check"]
    C2["check-static.js"]
    C3["check-offline.js"]
  end
  SRC --> BUILD --> DIST --> APP
  APP <--> STORE
  USER <--> APP
  DIST -.-> CI
```

**Build: many sources, one file.** `src/index.html` is the page skeleton: the CSP, metadata and
`{{include path}}` markers. `build.py` (Python standard library only) replaces each marker with
the named file, byte for byte. Nothing is minified, stripped or reordered, every file in `src/`
must be used exactly once, and `build.py --check` fails if `dist/visionchart.html` differs from
what the sources produce. CI runs that check, so the committed build always matches the source.

**Runtime: one script, one scope, extension by wrapping.** The 36 JavaScript files end up in one
classic `<script>` that starts with `'use strict'`. There is no module system. Later files extend
earlier ones by saving a function and replacing it with a version that calls the original: for
example `l_net.js` wraps `checkDiagram` to add the network checks, and `renderProps` is wrapped
13 times to add inspector sections. What you see is the composition of those wrappers in load
order. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) lists the extension points and the
conventions that keep this manageable.

**Data model.** A saved `.json` file is the document object itself. Network facts live on the
shapes, so the diagram and the inventory are the same data:

```
doc   { app:'patchbay', version, title, pages:[page], tagGroups:[group], homelab? }
page  { id, name, nodes:[node], edges:[edge], layers:[layer], settings:{…}, view:{x,y,z} }
node  { id, kind, type, x, y, w, h, label, style:{…},
        data:{ host, ip, vlan, gateway, dns, mac, … }, ifaces?, portInfo? }
edge  { id, s:end, t:end, route:'ortho'|'straight'|'curved', pts:[{x,y}], label, style, data }
end   { id, port }   attached to a node: n/e/s/w, p1…pN, or if:<interface id>
      { x, y }       a loose end
```

Zones are container nodes whose `data.cidr` and `data.vlan` define a subnet. Devices inside a
zone inherit its gateway, DNS and VLAN unless they set their own.

**Rendering.** Rendering is string-based SVG. `render()` asks `sceneParts()` for three markup
strings (containers, edges, everything else) and sets them as the contents of three SVG layer
groups. Selection handles, guides and the marquee are drawn on a separate overlay, so dragging
does not rebuild the scene, and every redraw request is coalesced into one
`requestAnimationFrame`. Exports reuse the same `nodeMarkup` / `edgeMarkup` functions with the
editor-only parts left out, then replace theme CSS variables with their computed values, so an
exported SVG or PNG looks the same as the canvas.

**The network model.** The VLANs a link carries come from `edgeNet()`, which is built up in
layers: the interfaces at each end, or the devices' and zones' VLANs (`n_iface.js`); routed links
carry none (`t_more.js`); a cable on a switch port takes that port's interface (`wp_ports.js`);
and per-port VLAN settings on switches and patch panels win (`hl_model.js`). `checkDiagram()`
then walks the model and reports duplicate IPs and MACs, addresses outside their subnet,
off-subnet gateways, VLAN mismatches between link ends, overlapping subnets, loose connectors,
rack overlaps and more, each as an error, warning or note.

**Changes, undo and autosave.** Every edit mutates the document and then calls `commit()`, which
records an undo step (200 are kept; unchanged pages share storage between steps) and schedules
an autosave half a second later. Autosave writes to localStorage and moves to IndexedDB, leaving
a pointer behind, when a document outgrows the quota.

**Untrusted input.** Every opened file and pasted fragment passes through `zs_sanitize.js` before
it reaches the renderer: style values must be plain CSS tokens, ids simple tokens, numbers
numbers, and images `data:image` URIs. User text is escaped wherever it is interpolated into
markup. YAML is parsed with js-yaml's CORE schema and then bounded in size, depth and alias
expansion, with prototype keys dropped. Images in imported draw.io files that are links rather
than embedded data become placeholders instead of being fetched.

**Proving there is no network.** The CSP below makes the browser refuse every outbound request.
That alone could hide an app that keeps trying, so the live check also runs the app with the CSP
removed: zero requests there means the code never even attempts one. See [Checks](#checks).

## Feature reference

**Drawing.** 488 library items: 240 icons, 140 shapes (flowchart, DFD, UML, ERD, BPMN, circuit
and logic symbols, ladder logic, 3D solids), 23 containers (zones, VLANs, subnets, swimlanes,
racks), 25 rack devices, 36 isometric blocks, 14 tables and 10 chart types. Connectors can be
orthogonal, straight or curved, with waypoints, line jumps, labels, arrowheads and 20 presets.
There are layers, groups, align and distribute, auto layout (layered, grid, circle), smart guides,
rulers, a minimap, find and replace with a preview, a format painter, presentation mode, and
nested pages with drill-down from a shape to its detail page.

**Network model.** Zones define subnets (CIDR) and VLANs, and devices inherit gateway, DNS and
VLAN from the zone they sit in. Devices can list interfaces (access, trunk, VLAN-aware bridge,
routed sub-interfaces). Switches, patch panels and wall jacks have individual ports, so a cable
can be traced end to end through a patch panel. The checks flag duplicate IPs and MACs, addresses
outside their subnet, gateways off-subnet, VLAN mismatches between link ends, overlapping subnets,
loose connectors, rack overlaps and more.

**Homelab.** Hardware, services, apps, VMs and containers, storage pools, Wi-Fi networks, link
speeds and port forwards can be recorded. YAML import reads both
[Goblinmine's homelab-diagram](https://github.com/Goblinmine/homelab-diagram) `inventory.yaml` and
VisionChart's own homelab YAML (`examples/homelab-example.yaml`). The YAML export round-trips.
The visual report draws an r/homelab-style poster with optional redaction of your domain, IPs,
MACs, SSIDs and owners.

**Import and export.** Import VisionChart JSON, draw.io / diagrams.net files (including
compressed pages), CSV asset inventories, Mermaid flowcharts, a plain `a -> b : label` text
format, images, and vendor icon packs (SVG or PNG files, or a `.zip`). Export PNG, SVG (optionally
with fonts embedded), JSON, draw.io, CSV, Mermaid, Markdown and print / PDF. The report builder
writes PDF, Word (.docx), RTF, Excel (.xlsx), HTML, CSV, Markdown and JSON without any library.

**Look and feel.** 50 themes plus a theme maker that checks contrast, customisable keyboard
shortcuts (68 commands), touch support (pinch, long-press menus), and a layout that adapts from
phones to wide screens.

**31 templates.** Homelab, office VLANs, SOC pipeline, DMZ, Zero Trust, attack path, STRIDE,
incident response (NIST SP 800-61r3), ICS / OT Purdue model, SD-WAN, cloud VPC, landing zone,
serverless, Kubernetes, CI/CD, rack elevation, structured cabling, ERD, BPMN, UML sequence, org
chart, charts dashboard, mind map and several circuits.

## Offline and privacy

The page's Content Security Policy is

```
default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:;
img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'
```

so the browser itself refuses any fetch, script, stylesheet, font or image from the network.
Data leaves the page only when you act. Exports are files you save. A link you click (an
ATT&CK technique reference, or a URL you put on a shape) opens in a new tab. The "import from an
image" route gives you a prompt to paste into an AI tool of your choice. The app never sends
anything itself.

Opened files are treated as untrusted input. `src/js/zs_sanitize.js` whitelists every value that
reaches the markup, images must be `data:` URIs, and YAML is parsed with js-yaml's CORE schema
and then bounded in size and depth (`src/js/hl_yaml.js`).

Browser storage used (all local to the browser that has the file open):

| Where | Name | What |
|---|---|---|
| localStorage | `patchbay.doc` | autosaved diagram, or a pointer to IndexedDB when it is too large |
| localStorage | `patchbay.library` | "Save a copy in this browser" (30 newest) |
| localStorage | `patchbay.*` (17 more) | preferences: theme, custom themes, keys, legend, panels, recent shapes, My shapes, report settings… |
| IndexedDB | `visionchart-doc` | large autosaved diagrams |
| IndexedDB | `visionchart-icons` | imported icon sets |

The `patchbay` prefix and the file format's `app: "patchbay"` id predate the VisionChart name.
They are kept so existing files and storage still load.

## Building from source

`dist/visionchart.html` is built from `src/` by a dependency-free script (Python 3.8+, standard
library only):

```sh
python3 build.py            # writes dist/visionchart.html
python3 build.py --check    # exits 1 if dist/ is out of date with src/
```

These are the same in bash, zsh and fish. On Windows (PowerShell or cmd), run `py build.py`
or `python build.py` instead.

The build is a lossless stitch. `src/index.html` holds include markers, each one is replaced by
the named file, and nothing is minified, stripped or reordered. Every file in `src/` must be
included exactly once.

There is no bundler and no module system. The JavaScript files are concatenated, in the order
listed in `src/index.html`, into one classic `<script>` that starts with `'use strict'`. They
share one global scope, and later files extend earlier ones by wrapping their functions. See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Checks

Two scripts in `tools/` test the no-network promise. The workflow in
`.github/workflows/verify.yml` runs them, after `build.py --check`, on every push and pull
request. They are for development only: nothing in `tools/` ships in the app, and the app itself
has no dependencies.

**`tools/check-static.js`** reads the built file without running it. It fails if:

- the CSP no longer blocks network fetches
- any script, stylesheet, font, image or link in the markup or CSS points outside the file
- the JavaScript calls an API that reaches the network or loads code (`fetch`, `XMLHttpRequest`,
  `WebSocket`, `EventSource`, workers, `sendBeacon`, service workers, dynamic `import()`, `eval`,
  `new Function` and others)
- an `http(s)://` string has a host that has not been reviewed

The JavaScript is parsed with acorn rather than searched as text, so comments and strings cannot
fool the check. Three constructs do open or load URLs: `window.open` (a link the user clicks), `new Image`
(`data:` and `blob:` images) and `<a>` elements (`blob:` downloads). These were reviewed by hand
and their number of occurrences is recorded in the script. If the number changes, the check fails
until the new use has been reviewed and the number updated.

**`tools/check-offline.js`** opens the app in Chromium four ways:

- served over HTTP with the CSP
- served with the CSP removed
- from disk with the network switched off
- from disk with both the CSP removed and the network off

Each run goes through 57 steps: 25 dialogs; seven export formats; every report writer; the
poster; the YAML, draw.io, CSV, Mermaid, text, image and icon-pack imports; every theme;
presentation mode; drill-down; find; the diagram checks; print; a download through the app; undo
and redo; and autosave of a document too large for localStorage, which moves it to IndexedDB.
Before each run the script hovers over the links a user could follow, without clicking them.

The check fails on:

- any request other than the page itself
- any CSP violation
- any page or console error
- a download that is not a `blob:`
- an extra request reaching the local test server
- any host other than the local machine (127.0.0.1 or localhost) in Chromium's own network log,
  which also records DNS lookups and preconnects that the page never sees

One entry in that log is allowed, in exactly one form. Every Chromium host-resolver request,
including the one for `127.0.0.1` when the page is served in runs A and B, first checks whether
IPv6 is reachable. It does that by connecting a UDP socket to Google Public DNS,
`[2001:4860:4860::8888]:443`, and never sends anything on it (`kIPv6ProbeAddress` in Chromium's
`net/dns/host_resolver_manager.cc`). It only appears on machines with an IPv6 stack, such as
GitHub's runners, and does not depend on the page. The check accepts it only when the log also
holds the resolver's own reachability-check event, every mention is exactly that address and
port, and no socket that mentions it sent or received a byte. Anything else still fails.

The runs with the CSP removed matter most. Nothing is blocked there, so zero requests means the
app never even tries.

Both checks were run against deliberately broken copies of the build. The static check caught
every planted problem: an injected tracking image, a `fetch()` beacon, a same-origin image, a
weakened CSP, an external script and an external `@import`. The live check was run on the
tracking image, the beacon and the same-origin image, and caught all three.

To run them locally you need Node 20 or later:

```sh
cd tools
npm ci                              # exact versions from package-lock.json
npx playwright install chromium     # once: the Chromium build that Playwright 1.65.0 uses
npm run check                       # both checks; or npm run check:static / check:offline
```

These commands are the same in bash, zsh, fish and PowerShell. On Linux, if Chromium's system
libraries are missing, use `npx playwright install --with-deps chromium`, which installs them with
apt on Debian and Ubuntu. You can point either script at another build:
`node tools/check-static.js path/to/file.html`, or
`node tools/check-offline.js path/to/file.html [path/to/homelab.yaml]`.

### Regenerating the screenshots

The pictures in `docs/screenshots/` are made by `tools/screenshots.js`, with the same setup as
the checks. It opens the built file offline in Chromium at 1440 × 900 (2× pixel density), drives
the app through the same functions its menus call, writes one PNG per view, and fails if any page
makes a network request. Run it after a change to the interface:

```sh
cd tools
npm run screenshots                 # or: node tools/screenshots.js [file.html] [homelab.yaml] [out dir]
```

## Repository layout

```
build.py                    build script (src/ → dist/visionchart.html)
dist/visionchart.html       the built app: this is the file you run or ship
src/index.html              page skeleton: CSP, metadata, include markers in load order
src/head/icons.html         favicon and app icons (inline SVG data URIs)
src/css/fonts.css           IBM Plex Sans / Sans Condensed / Mono as WOFF2 data URIs
src/css/app.css             the editor's stylesheet
src/html/body.html          the editor's static markup
src/js/*.js                 the application, one file per feature area (36 files, load order below)
src/js/vendor/              js-yaml 4.1.0 (MIT), unmodified, in a private scope
docs/ARCHITECTURE.md        data model, rendering, history, extension pattern, security
docs/screenshots/           the README's pictures, made by tools/screenshots.js
examples/                   a homelab YAML example for File → Import homelab YAML
licenses/                   third-party licence texts
THIRD_PARTY_NOTICES.md      what is bundled, from where, under which licence
LICENSE                     MIT licence for VisionChart itself
tools/check-static.js       static check: no external references, no network or code-loading APIs
tools/check-offline.js      live check: drives the app in Chromium and fails on any request
tools/screenshots.js        regenerates docs/screenshots/ from the built app
tools/package.json          the tools' dependencies (acorn, acorn-walk, Playwright), pinned
tools/package-lock.json     exact versions and sha512 hashes for npm ci
.github/workflows/verify.yml  CI: build --check and both checks on every push and pull request
```

## Module map (load order)

| File | Area |
|---|---|
| `c_lib.js` | icon glyphs and the shape library |
| `c2_lib.js` | circuits, logic, UML, ERD, BPMN, charts, cloud architecture, clip art, 3D, more isometric devices |
| `d_core.js` | data model, geometry, SVG rendering of nodes and edges |
| `e_app.js` | editor core: render loop, undo history, autosave, view, selection, pointer and keyboard |
| `f_ui.js` | toolbar, menus, context menu, quick insert, library panel, inspector, page tabs, dialogs |
| `g_tpl.js` | templates, exports, reports, import from text |
| `h_ctx.js` | floating selection toolbar, format painter, legend, presentation mode |
| `j_more.js` | tables, zones, drill-down links, rulers, checks, saved copies, draw.io / CSV / Mermaid import, print |
| `k_themes.js`, `kk_themes2.js` | theme engine, themes, picker, theme maker |
| `l_net.js` | subnets, inherited network settings, network checks and report |
| `m_find.js` | find and replace across every field |
| `n_iface.js` | interfaces, VLANs on links, VLAN colouring and highlighting |
| `o_shapes.js` | custom shape renderers, charts, per-pin ports, more templates |
| `q_tags.js`, `r_tagsel.js` | tag groups, chips, show / hide, highlight, tag dropdowns |
| `s_samples.js`, `t_more.js` | sample diagrams and more templates |
| `u_drill.js` | drill-down pages and Back |
| `w_iso3d.js` | detailed isometric device models |
| `wp_ports.js` | port-level patching, cable tracing, cable & port map |
| `x_hl.js` | multi-VLAN zones, multi-highlight |
| `y_rack.js`, `yb_names.js` | rack elevations, device name placement |
| `z_icons.js` | imported icon sets |
| `zz_subtabs.js` | nested pages, breadcrumb, second tab row |
| `zk_keys.js` | customisable shortcuts |
| `zm_menus.js` | wide menus, blank workspace, dialog focus, accessible names |
| `zl_legend.js` | legend show / hide and docking |
| `zr_reports.js` | report builder and its writers |
| `zs_sanitize.js` | import sanitiser |
| `vendor/js-yaml-4.1.0.js` | YAML parser |
| `hl_model.js`, `hl_yaml.js`, `hl_report.js` | homelab model, YAML import / export, visual report |
| `i_init.js` | start-up |

Every file starts with a header comment describing its job, and every function and data
structure carries a comment. The comments were added without changing a single code token (see
Verification below).

## Browser support

The app targets current Chromium-based browsers (Chrome, Edge) and Safari (WebKit). It needs
ES2020 syntax (optional chaining, nullish coalescing), Pointer Events, ResizeObserver and
IndexedDB. Older browsers are not a goal. Firefox should work but was not part of the test
matrix for this release.

## Verification for this release

The commented sources were checked against the previously tested build:

- **JavaScript.** Every module, and the built `<script>` as a whole (338,911 tokens), tokenises
  to exactly the same token stream as before (acorn tokenizer). Only comments and whitespace
  changed.
- **HTML and CSS.** Removing the added comments restores the previous text exactly. In
  Chromium the CSSOM of all 26 style sheets and the DOM (ignoring comment nodes and script or
  style text) are identical.
- **Runtime** (Chromium 158, light and dark colour schemes). The start screen is pixel-identical,
  SVG exports of all 31 templates are identical, there are no console errors or warnings, and the
  page makes zero network requests.
- `examples/homelab-example.yaml` imports with no warnings (10 devices, 6 guests, 9 links). Its
  export re-imports to the same counts, a second export is identical to the first, and the
  poster renders.
- **No network.** Both checks in `tools/` pass on this build. In the live check (Chromium 158),
  all four runs completed 57 of 57 steps with zero requests, zero CSP violations and zero errors,
  and Chromium's network log shows no host but 127.0.0.1.

The functional, visual, fuzz and accessibility test suites used during development are not part
of this repository; the two checks above are.

## Licence

VisionChart is released under the [MIT License](LICENSE). The bundled third-party components
(js-yaml under MIT, the IBM Plex fonts under the SIL Open Font License 1.1) keep their own
licences; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
