# VisionChart architecture

This is a map for someone about to change the code. The comments in each source file go into
detail; this page explains how the pieces fit together.

## One file, one script, one scope

`build.py` stitches `src/` into `dist/visionchart.html`. All 40 JavaScript files end up,
in the order listed in `src/index.html`, inside one classic `<script>` that begins with
`'use strict'`. There is no module system and no bundler. Every top-level `function`, `const` and
`let` is visible to every file loaded after it, and top-level function declarations are also
properties of `window`.

Three consequences follow:

1. **Order matters.** A file may only use, at load time, names declared by files before it. Code
   that runs later (event handlers, functions called after start-up) can use anything.
   `i_init.js` is last and starts the app.
2. **Names are global.** Each file prefixes its private helpers (`hl…` for the homelab model,
   `vr…` for the visual report, `rpt…` for reports, `_x0` for saved originals) to avoid clashes.
3. **Features extend earlier code by wrapping it** (next section), rather than by editing it.

`build.py --target server` makes a second page from the same sources for the Docker image. It adds the
files on `{{server …}}` lines of `src/index.html` (`js/server/srv_store.js`) and sets `connect-src` to
`'self'`. The offline file never contains them. In both pages the policy's `script-src` is the SHA-256 of
the one script, computed by the build, so inline event handlers do not work: attach listeners from
JavaScript, never write `onclick="…"` into markup.

## The extension pattern

A later file saves the current function under a private name, then replaces it with a version
that calls the saved one:

```js
// l_net.js: Check diagram now also runs the network checks
const _cd0 = checkDiagram;
checkDiagram = function () {
  const seen = new Set();
  return _cd0().concat(networkIssues()).filter(/* de-duplicate */);
};
```

The behaviour you see is the composition of every wrapper in load order. The main extension
points, with the number of times each is reassigned (counting `name = function` forms):

| Function | Wrapped | Typical use |
|---|---|---|
| `renderProps` | 13× | add inspector sections and tabs |
| `showMenu` | 8× | 2 permanent (live key labels, wide menus); 6 one-shot swaps inside `openCtx` / `pageMenu` wrappers that append items |
| `nodeMarkup` | 7× | chips, highlight fading, charts, ports, rotated labels |
| `edgeMarkup` | 6× | VLAN colours and labels, port names at ends, line width from speed, trace highlight |
| `openCtx` | 5× | right-click menu items |
| `renderLegend` | 5× | VLAN, tag and colour-by legends, docking |
| `shapeMarkup` | 4× | custom shape families |
| `commit` | 4× | keep derived data in step before an undo step is recorded |
| `edgeNet` | 3× | what VLANs a link carries (routed links, switch-port VLANs) |

Conventions that keep this manageable:

- A wrapper always calls the previous version. Use `_x0.apply(this, arguments)` when the
  arguments pass through unchanged.
- A wrapper that changes how something is drawn copies the object first
  (`Object.assign({}, e, { style: … })`), so rendering never mutates the document.
- To add context-menu items, wrap `openCtx` and swap `showMenu` for one call. Restore it in
  `finally` (see `n_iface.js`, `u_drill.js`, `wp_ports.js`).
- To add menubar items, wrap the item builder of the menu you are extending, for example
  `MENUS[2][1]` for View. Builders run every time a menu opens, so check marks are always current.
- To add a keyboard command, push it to `KCMDS` with an id, a group, a label, default keys and an
  action, then call `rebuildKeys()`. It then appears in the shortcut editor and in menus.
- A file that needs extra CSS adds one `<style>` element from JavaScript. The CSP allows inline
  styles.

## Data model

A saved `.json` file is the document object itself:

```
doc   { app:'patchbay', version, title, pages:[page], active, tagGroups:[group], homelab? }
page  { id, name, nodes:[node], edges:[edge], layers:[layer], activeLayer,
        settings:{ grid, gridSize, snap, guides, bg, route, arrow, colorBy?, vlanLines?, … },
        view:{ x, y, z }, parent?, color? }
node  { id, kind, type, x, y, w, h, rot, label, style:{…}, data:{…}, layer,
        group?, locked?, tags?, src? (images), cells? (tables, charts),
        ifaces? (interfaces), portInfo? (per-port label / VLANs / speed) }
edge  { id, s:end, t:end, route:'ortho'|'straight'|'curved', pts:[{x,y}], label, labelPos?,
        style:{…}, data:{…}, layer, tags? }
end   { id, port } attached to a node (port: 'auto', n/e/s/w, p1…pN, if:<interface id>)
      or { x, y } free-floating
layer { id, name, visible, locked }
group { id, name, kind:'vlan'|'tag', chips, legend, multi?, tags:[{ id, name, color, hidden }] }
```

`kind` is one of `shape`, `icon`, `container`, `rackdev`, `iso`, `image`, `table`, `chart`, and
`type` selects the variant within the kind. Library item ids (`i_net_router`, `s_rect_basic`, …)
and glyph names are stored in files, so they must never be renamed. `app: 'patchbay'` and the
`patchbay.*` storage keys predate the product name and are kept for compatibility.

Network facts live in `node.data` (`host`, `ip`, `vlan`, `gateway`, `dns`, `mac`…), in
`node.ifaces`, and in zone containers (`data.cidr` / `data.vlan`, or the tag text such as
"VLAN 20 · 10.0.20.0/24", which `q_tags.js` / `x_hl.js` keep in step with the data). The homelab
fields are listed at the top of `hl_model.js`.

## Rendering

Rendering is string-based. `render()` (in `e_app.js`) asks `sceneItems()` (in `d_core.js`) for the
markup of every item in three layers: containers, edges and the other nodes. `patchLayer()` keeps the
element of each item whose markup is unchanged and replaces the others in the SVG layer groups
`gContainers`, `gEdges` and `gNodes`, inside the viewport group `#vp`, whose transform is the page view
(pan x / y, zoom z). Do not change those elements from elsewhere: the next redraw would not notice.

Callers never render directly. They ask for the least that is enough, and one `requestAnimationFrame`
does the most that was asked for:

| Call | Redraws | Use it for |
|---|---|---|
| `requestRender()` | everything whose markup changed | any change to the model |
| `requestRender(ids)` | these items and the connectors attached to them | the frames of a drag |
| `requestView()` | transform, grid, overlay, overview map frame, rulers | pan and zoom |
| `requestOverlay()` | selection chrome only | hover, selection, marquee |

Markup must not depend on the zoom, or panning and zooming would need a redraw. Click areas of
connectors use `vector-effect="non-scaling-stroke"` for that reason.

Three lookups are remembered because they are asked for every item: items by id (`byId_`), the
containers of a page (`containersOf`) and wrapped text (`wrap`). The first two check that they are still
right on every use and are dropped when `docRev` changes, which every commit and full redraw raises.

The same `nodeMarkup` / `edgeMarkup` functions produce exports. With `forExport = true` they
leave out editor-only parts (data-nid hooks, hit areas, tooltips). `exportSVG` then replaces CSS
variables with their computed values (`resolveVars`), so the file looks the same outside the app.
PNG is that SVG drawn onto a canvas with the embedded fonts inlined.

Diagram colours left on 'auto' use the theme's `--d-*` variables, which is how diagrams follow
the theme. Text is measured with an off-screen canvas using the same fonts, so wrapping decided
in code matches what the browser draws.

## Changes, undo and autosave

The rule is: mutate `doc`, then call `commit()`. `commit()` records an undo step if anything
changed (200 steps are kept), schedules an autosave, and updates the undo buttons. Inspector
fields preview live on `input` and commit once on `change`.

History entries share structure. `hsnap()` serialises each page and reuses the previous entry's
strings for anything unchanged. Strings over 32 KB (image data URIs) are stored once and replaced
by tokens, and `hprune()` forgets big strings no entry references any more. View state (pan and
zoom) is not part of history.

Autosave runs half a second after the last change. It writes to localStorage (`patchbay.doc`)
and to IndexedDB (`visionchart-doc`), each with the time (`patchbay.at`, `at`). localStorage is written at once, but the
browser puts it on the disk late (Chromium at most 60 times an hour), so after a crash IndexedDB may be newer. Start-up
(`i_init.js`) shows what localStorage holds and then takes the newer one, sanitising the document like an opened file;
whoever has begun to work by then finds it among the saved copies. A document too big for localStorage goes to IndexedDB
alone, with a pointer in localStorage, and the browser asks before it closes the page while that is being written. What
belongs to a server is compared with the server instead (`srv_store.js`).

Hiding or leaving the page saves at once. Tabs of one browser share the autosave, so a `storage` event from another tab
brings up a question. A save that replaces the version of another tab puts that one aside first (`DOCDB.keep`).

## Import and layout

`importFile()` in `jz_open.js` looks at the first bytes: archives and pictures are told apart there, everything else goes
to `importText()` as text. The readers for other tools (`jd_office.js`, `je_boards.js`, `jf_lang.js`, `jg_xml.js`,
`jh_notes.js`, `ji_picture.js`, `jk_graphs.js`) register in `FILE_READERS` with a test and a function that returns the simple form
described at the top of `jc_graph.js`: pages of nodes, edges and notes. `graphPage()` does the rest for all of them:
colours, icons, zones, data fields, cleaning, layout when there are no positions, cable routing, notes, one undo step
and the message about what was left out. A new format needs only a reader. `assemble()` in `jg_xml.js` makes such a page
out of loose boxes, lines and texts. Text is tidied before patterns are applied to it, and very long lines are not
parsed at all, so that no file can freeze the page.

`importText()` in `jb_import.js` decides what a file is. Each importer turns its format into plain nodes,
connectors and a map from shape to zone, then calls `finishImport()`, which cleans the items with
`cleanItems()`, lays them out, adds the page and commits once. To add a JSON format, push
`{ test, run }` to `JSON_IMPORTERS`; a homelab format only has to produce a spec for `hlyResolve()` and
gets the preview dialog, page building and undo for free (`hl_json.js` is an example).

`compoundLayout()` in `ja_layout.js` lays out the innermost zones first and then treats each zone as one
box in its parent. Within a level, connected items go into layers, unconnected ones into a grid. Arrange >
Auto layout uses the same code.

`routeAround()` in `ja_route.js` then looks for elbow connectors that would run through a shape and gives them
bends around it: A* on the lines beside the shapes, with a price for bends, for other shapes' labels and for sharing
a lane. The bends are ordinary waypoints with a mark (`edge.auto`), a fingerprint of where both ends were. If an end
moves, the fingerprint no longer fits: the bends are ignored while dragging and found again when the change is
recorded. Bends drawn or changed by hand have no mark and are never touched, and opening a diagram never changes its
connectors. The search has 2.5 seconds. When the pace so far says that this will not do, it leans more towards the
goal: that is many times faster, but more cables share a line. With several thousand shapes the longest cables can
still cross shapes.

## Moving things

`movingIds()` in `e_app.js` says what moves along when shapes move: a zone takes its contents, what is locked stays. Dragging, the
arrow keys, the X and Y fields, Align and Distribute all use it, and `shiftNodes()` moves the bends of connectors whose two
ends move by the same amount. For Align and Distribute a group is one piece, unless it is all there is in the selection.

Ids are unique across all pages, because reports and tags look shapes up without the page. `freshIds()` gives a copied page its
own; `sanitizeDoc()` does the same for pages that an older version copied without.

## Reports

`hlExtract()` turns the document into one model of devices, guests, links, networks and flows. Redaction
(`vrRedact`) works on a copy of that model, and every report style draws only from the redacted copy, so a
style cannot leak a value by forgetting to hide it. A style is a function
`(model, theme, options) => { svg, w, h }` registered in `vrBuild` (`hl_board.js`). It must use plain hex
colours and the `vrT` / `vrR` helpers, which escape text. Ordinary exports are redacted the same way by
`withRedaction()`, which runs the exporter against a redacted copy of the document (`redactDoc`). Redact before
layout, never in the finished picture: there a long name is already split over several lines. A new dialog that
exports something should show `shareField()` and run its exporter, file name included, through `withRedaction()`.

## Input

Pointer handling in `e_app.js` is a small state machine. `pointerdown` classifies what was hit and
stores an operation in `op` (pan, marquee, move, resize, rotate, connect, waypoint, draw, pinch…).
`pointermove` starts the drag after a small threshold, and `pointerup` finishes it and commits.
Mouse, pen and touch share the same path; touch adds long-press menus and pinch zoom.

Keyboard shortcuts go through one capture-phase dispatcher in `zk_keys.js`. It looks the key up
in the command registry (`KCMDS`), including the user's overrides, so the older per-module key
handlers only see keys the registry does not claim.

`zm_keyboard.js` makes the canvas a Tab stop. `kbStops()` gives the order (zones and shapes from top to bottom, then
connectors), `kbDescribe()` the sentence that goes to the status region `#say`. Tab past either end, or after Escape,
is left to the browser, so the focus is never caught. In the library, `roveTiles()` leaves one Tab stop per category.

## Network model

The VLANs on a link come from `edgeNet(e)`. `endInfo()` says what is known about each end, from the first source
that says anything: the settings of the port (`hl_model.js`), the interface, which for a switch port may be the interface
of the same name (`wp_ports.js`), the device, or its zone. The rules are those of switches: a trunk without a list allows
all VLANs, the untagged (native) VLAN has to be the same at both ends, and an access port fits a trunk only in that VLAN.

1. `n_iface.js` compares the two ends and names the mismatch.
2. `t_more.js` decides what is no contradiction: the management VLAN of a switch, links to routers without a chosen
   interface, named flows, and links that carry no VLAN (routed, power, console, tunnels).
3. `wp_ports.js` follows a cable through patch panels and wall jacks. The devices at the two ends of the whole run
   decide, for every cable of it.

While a page is drawn, the answer for a cable is worked out once (`oncePerDrawing`).

Subnets, inherited gateway / DNS / VLAN and the network checks are in `l_net.js`, extended by
`n_iface.js` (interfaces), `y_rack.js` (racks) and `x_hl.js` (zones with several VLANs).

An address field may hold several addresses and ranges. `ipParts()` and `addrsOf()` read it for the checks, the Subnets report, the
search and the IP plan alike, so they cannot disagree about what is in use. `netAssets()` counts devices, not interfaces.

## What leaves the app

Every export and report reads the diagram through `withRedaction()` or `buildReport()`, and both ask `shareDoc()` for the document:
first `shownDoc()` leaves out what is hidden (layers, tags, and notes that name a hidden shape), then `redactedDoc()` applies the
level of "Hide before sharing". A new export has to go through them, too. The JSON file is the exception described in `hl_board.js`.

## Security

- **Escaping.** User text is passed through `esc()` wherever it is interpolated into markup.
- **Sanitising.** `zs_sanitize.js` cleans every opened document and pasted fragment before it
  reaches the renderer. Style values must be plain CSS tokens, ids simple tokens, numbers
  numbers within limits (`NUM_RANGE`), data fields text (`TEXT_DATA`), and images `data:image` URIs. Names that
  every object has, such as `constructor`, are refused as types, ids and keys. `hl_model.js` extends it to the
  homelab fields. A new numeric style or data field belongs in these lists.
- **Staying usable.** `itemMarkup()` draws a crossed box for a shape that cannot be drawn, and `openDoc()` shows a
  document before it commits it, because the commit starts the autosave.
- **Size.** Importers call `checkSize()`, `inflateBytes()` counts what comes out, and patterns that run over file
  content must not let `\s*` meet another `\s*` or start with `^\s*` in multi-line mode (quadratic on blank text).
- **YAML.** Parsing uses js-yaml with the CORE schema, and `hlyCopy()` then bounds size, depth and
  alias expansion and drops prototype keys.
- **Importers.** They build items themselves, so they must pass them through `cleanItems()` before
  drawing; `finishImport()` does. `dashOf()` and `esc()` at the renderer are the second line.
- **No network.** The CSP (`default-src 'none'`, `connect-src 'none'`) means a bug cannot make the
  app fetch anything. Imported draw.io images that are links, not embedded data, become
  placeholders.
- **One script.** The CSP allows the application script by hash and nothing else, so markup that slipped
  through the lines above still cannot run code.
- **Links.** `openUrl()` is the only way to open an address from a document, and accepts http, https and
  mailto only.

## The server

`server/` is a Go program with no dependencies: `store.go` (files, versions, backup), `auth.go` (password and
sessions), `main.go` (HTTP), `scan.go` (reads title and counts out of a document without decoding it), `limits.go`
(connections, large requests, log lines) and `lock_*.go` (one server per data directory). It treats
documents as opaque JSON after a shape check; cleaning stays in the browser, where it runs on everything that is opened. A save names the version it is based on and is refused
if that is no longer the current one.

In the browser, `srv_store.js` keeps the link between the open diagram and the server outside the document,
under a session id (`doc.uid`) that travels with undo. That way undoing back to a previously open diagram
switches the link too, and never writes one diagram over another. [DEPLOYMENT.md](DEPLOYMENT.md) describes
the API and the security model.

## Adding a feature

1. Create `src/js/<name>.js` with a header comment saying what it does.
2. Add `{{include js/<name>.js}}` to `src/index.html` after every file whose names it uses at
   load time, and before `i_init.js`.
3. Extend behaviour by wrapping existing functions as described above. Register menu items and
   keyboard commands the same way the other files do.
4. If the feature reads anything from a file, extend the sanitiser to cover it.
5. Run `python3 build.py`, then `npm run check:static` and `npm test` in `tools/`. Add a test for the
   feature: `tools/test/lib.js` opens the app and fails on any page error.
