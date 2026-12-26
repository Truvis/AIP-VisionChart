# VisionChart architecture

This is a map for someone about to change the code. The comments in each source file go into
detail; this page explains how the pieces fit together.

## One file, one script, one scope

`build.py` stitches `src/` into `dist/visionchart.html`. All 58 JavaScript files and js-yaml end up,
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
| `renderProps` | 15× | add inspector sections and tabs; the last but one updates the panel (see [The inspector](#the-inspector)) |
| `showMenu` | 9× | 2 permanent (live key labels, wide menus); 7 one-shot swaps inside `openCtx` / `pageMenu` wrappers that append items |
| `nodeMarkup` | 7× | chips, highlight fading, charts, ports, rotated labels |
| `edgeMarkup` | 6× | VLAN colours and labels, port names at ends, line width from speed, trace highlight |
| `openCtx` | 7× | right-click menu items; the last wrapper gives the builders an empty selection on empty canvas |
| `renderLegend` | 5× | VLAN, tag and colour-by legends, docking |
| `shapeMarkup` | 4× | custom shape families |
| `commit` | 7× | keep derived data in step before an undo step is recorded; bring the inspector up to date afterwards |
| `edgeNet` | 2× | what VLANs a link carries (routed links, switch-port VLANs) |

Conventions that keep this manageable:

- A wrapper that draws something differently draws a copy and never changes the item of the document, not even for the length of the
  call: the ways of the cables may be worked out in the middle of it.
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
        settings:{ grid, gridSize, snap, guides, bg, route, arrow ('auto': none between devices), colorBy?, vlanLines?, … },
        view:{ x, y, z }, parent?, color? }
node  { id, kind, type, x, y, w, h, rot, label, style:{…}, data:{…}, layer,
        group?, locked?, tags?, src? (images), cells? (tables, charts),
        ifaces? (interfaces), portInfo? (per-port label / VLANs / speed) }
edge  { id, s:end, t:end, route:'ortho'|'straight'|'curved', pts:[{x,y}], label, labelPos?,
        style:{…}, data:{…}, layer, tags? }
end   { id, port } attached to a node (port: 'auto', n/e/s/w, p1…pN, if:<interface id>, or on a zone a place on its
      border: side and ten-thousandths along it, e.g. w-2500, a quarter of the way down on the left)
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
markup of every item in four layers: containers, edges, the other nodes, and in front of them the cables
that are plugged into a faceplate. `patchLayer()` keeps the element of each item whose markup is unchanged,
changes only the place of a shape that was moved and replaces the others in the SVG layer groups `gContainers`, `gEdges`, `gNodes` and `gFront`, inside the viewport group `#vp`, whose transform is the page view
(pan x / y, zoom z). Do not change those elements from elsewhere: the next redraw would not notice.

Callers never render directly. They ask for the least that is enough, and one `requestAnimationFrame`
does the most that was asked for:

| Call | Redraws | Use it for |
|---|---|---|
| `requestRender()` | everything whose markup changed | any change to the model |
| `requestRender(ids)` | these items and the connectors attached to them | the frames of a drag |
| `requestRender(ids, true)` | the same, but what only moved keeps its elements | the frames of a drag in which nothing but places changes |
| `requestView()` | transform, grid, overlay, overview map frame, rulers | pan and zoom |
| `requestOverlay()` | selection chrome only | hover, selection, marquee |

Markup must not depend on the zoom, or panning and zooming would need a redraw. Click areas of
connectors use `vector-effect="non-scaling-stroke"` for that reason, and the numbers on ports are always there but
shown by classes on the SVG (`pz0`, `pz1`… in `wp_ports.js`) once the zoom makes them readable.

While shapes are dragged, what moves as a whole is not drawn again (`keptItems()` in `e_app.js`). A shape gets another place. The markup of
a connector holds places on the page, so its element is shifted with a `transform` until the full redraw at the end of the drag, provided
that everything it was drawn from (`_look`: its way, what covers it, the place of its label) lies as it did, only elsewhere. Connectors
with names at their ends and shapes with badges are always drawn again, because these make room for other cables, and so is
everything when a shape comes into a zone or leaves one. Whatever makes the drawing depend on the place of an item in a new way
has to be looked at there. The markup in `drawn` is that of the place where the element was made.

A cable that is plugged into a faceplate has an `edgeGeom()` of its own (`yc_ways.js`), because it lies in front of the devices and must
not look as if it were plugged into anything else. Between two devices above each other it runs between the columns of sockets, also
across the devices in between, each cable in a lane of its own (`layCords`). Any other cable whose plain way would cross ports is led
around them through the seams between the devices (`waysAround`, `spreadLegs`). Where there is no way around, and where bends were set by hand,
the pieces over ports are drawn thin and translucent (`cutsOf`); a shape that is no device covers the cable as it covers any line. Nothing
of this is stored. The ways of a page are worked out together and kept in a plan (`planOf`), which finds out by itself what has moved.
The next plan goes on from the last one: devices and cables that have not changed are the same objects in both, and what was found out
about a cable is looked up again only where something near it has changed. The line itself is worked out when that cable is drawn
(`drawnWay`), so a frame of a drag costs what moves. Whatever you add there must give the same plan as one made from nothing.

The labels of these cables have no room on them in a rack. `cordLabels()` in `yc_cords.js` finds a place for each bundle, in the nearest
free unit, beside the rack or as small flags at the sockets, unless `labelPos` was set by hand. Such a search is slow, so the places are
remembered by what they depend on (`surroundings`): dragging a rack places no bundle again. Typing changes the surroundings of every
bundle near that label; those that did not look where it stands keep their places as well (`_searched`).

What a line is drawn with may differ from its style: a cord between two sockets has no arrow tips. The canvas and every export ask
`tipsOf()`.

Three lookups are remembered because they are asked for every item: items by id (`byId_`), the
containers of a page (`containersOf`) and wrapped text (`wrap`). The first two check that they are still
right on every use and are dropped when `docRev` changes, which every commit and full redraw raises. Widths of texts (`measure`) and the
sockets of a faceplate (`portsSVG`) are kept by everything they depend on. `forgetAll()` empties what is remembered, so that the tests can compare
a picture with one from nothing; a new memory has to join in.

The same `nodeMarkup` / `edgeMarkup` functions produce exports. With `forExport = true` they
leave out editor-only parts (data-nid hooks, hit areas, tooltips). `exportSVG` then replaces CSS
variables with their computed values (`resolveVars`), so the file looks the same outside the app, and `plainSVG()` replaces what only
browsers know: the outline of a text (`paint-order`) becomes a text of its own, and invisible areas have no colour.
PNG is that SVG drawn onto a canvas with the embedded fonts inlined.

The size of a picture is measured, not calculated: `pictureBox()` lets the browser lay out the markup of the items that stand near the
edge (`pageEdge()`, `inkBoxes()`), so names, badges, tags, notes and labels outside of their shapes are always in it. That takes long for a
rack full of sockets and numbers, so what cannot reach the edge is left out: `inkReach()` says how far the ink of a rack device or a
connector can reach at most. Whoever draws something new outside of them has to look there; `quick-export.test.js` compares it with the
real ink. `pageBounds()` is the quick answer for the view and the overview map, which is asked for with every redraw: it counts the names, the badges, the tags and the
labels. What several items ask for while a page is drawn is kept in `_ends`: the way of each cable (`drawnGeom()`) and the cable
ends at each shape (`endsAt()`). Do not look through all connectors for every shape.

Three marks say something about a shape that would otherwise be hidden in its data: the criticality dot, `publicMark()`
(exposure "public") and `noteMark()` (a note, also on connectors; View > Note marks). They are part of the drawing, so
exports have them, but the text of a note is only in the editor.

Diagram colours left on 'auto' use the theme's `--d-*` variables, which is how diagrams follow
the theme. Text is measured with an off-screen canvas using the same fonts, so wrapping decided
in code matches what the browser draws.

## The inspector

`renderProps()` builds the panel as markup, section by section, through all its wrappers. `zp_panel.js` lets them build it
beside the panel (a hidden element stands in for `#propBody`) and then brings what is on the screen up to date with it: what
is the same stays, so focus, caret, scroll position and a text that is just being typed survive. That is why the panel can be
redrawn after every `commit()`, and always shows real values. Consequences for a new section:

- Listen on `#propBody`, never on an element inside a section: the element may stay while the shape behind it is replaced.
- Whatever the markup says is what will be shown, so keep state such as "this list is open" in a variable, not in the DOM.
- Values that change without a commit (position while dragging) follow with every frame, see `LIVE_FIELDS`.
- A field or list that only counts once a button is pressed (the name of a new tag) is marked `data-draft`, and a redraw leaves it alone.

Text in an open field belongs to what the panel was drawn for: `propSel` on the page and in the diagram of `propAt`. A press outside
the panel stores it (`storeField()`), and whatever adds, opens or replaces something calls `leaveField()` or `finishText()` first, so that
the text is an undo step of its own, before that of the action. A new way to do such a thing without going through `addNodes()`, `switchPage()`,
`openDoc()`, `leaveDemo()` or `openDialog()` has to do the same. Should a field be left later all the same, `forPanel()` runs its
events with the old selection and page, so a handler can go on reading `sel` and `pg()`. Because text can be finished by the press on a button,
what that redraws waits until the press is over when it holds that button (`afterPress()`: page tabs, legend); otherwise the click is lost.

What is on a locked or hidden layer can be selected by the search and the Tab key, but not changed: `lockPanel()` says so in the panel and
switches its controls off, and `sayLocked()` answers commands. When a button removes itself (remove an interface, delete a layer), people
who work with the keyboard find the focus on the next one of its kind (`focusNext()`). In a very low window the title and the
tabs scroll along with the sections, so ask `scrollerOf()` for what scrolls.

On the Data tab the order of the sections is `PANEL_ORDER`, by heading. A section nobody has filled starts folded
(`FOLD_NEVER`, `FOLD_DEFAULT` and `secValues()` in `q_tags.js`), what somebody folds or opens is remembered by heading, and
menu entries lead to a section with `showSection()`. Sample texts in empty fields come from `eg()`, so that they start with
"e.g."; a hint without it is a value that is really in effect, such as a gateway from the zone.

## Changes, undo and autosave

The rule is: mutate `doc`, then call `commit()`. `commit()` records an undo step if anything
changed (200 steps are kept), schedules an autosave, and updates the undo buttons. It also asks for a redraw, because it may
have changed something itself: cables find their way around shapes only then. Inspector
fields preview live on `input` and commit once on `change`.

History entries share structure. `hsnap()` serialises each page and reuses the previous entry's
strings for anything unchanged. Strings over 32 KB (image data URIs) are stored once and replaced
by tokens, and `hprune()` forgets big strings no entry references any more. View state (pan and
zoom) is not part of history. Undo and redo say what the step did: `stepName()` compares the two entries, so `commit()` needs
no name.

Autosave runs half a second after the last change. It writes to localStorage (`patchbay.doc`)
and to IndexedDB (`visionchart-doc`), each with the time (`patchbay.at`, `at`). localStorage is written at once, but the
browser puts it on the disk late (Chromium at most 60 times an hour), so after a crash IndexedDB may be newer. Start-up
(`i_init.js`) shows what localStorage holds and then takes the newer one, sanitising the document like an opened file;
whoever has begun to work by then finds it among the saved copies. `DOCDB.newer()` compares and reads in one transaction, or the first
save after the start could replace the version that is to be rescued. A document too big for localStorage goes to IndexedDB
alone, with a pointer in localStorage, and the browser asks before it closes the page while that is being written. What
belongs to a server is compared with the server instead (`srv_store.js`).

Opening something else goes through `replaceDoc()` or `keepAside()` in `zo_start.js`, never straight through `openDoc()`: the
diagram on screen is put among the saved copies first. That holds when the list is full (then IndexedDB takes it), after a
crash (the newest copies are in both places) and with a server (what the server has as it is needs no copy). Beyond ten
automatic copies, or when localStorage is full, an older state of a diagram makes room for a newer one of the same diagram,
recognised by its page ids and its name: a drawing that was opened, renamed and developed further is one of its own. The
last copy of a diagram never goes. The start page and the list of copies show both places by date (`ownList()`, `keptAway`). The untouched examples carry `doc.demo`: an importer calls `leaveDemo()` before it makes
pages, and `demoGuard()` brings the examples back when the import fails.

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

Pages added to a diagram must not change what it says about itself. `hlyVlanClash()` finds the VLAN numbers that mean another network
here (`vlansHere()`: the list, the zones and what the pages use), `whereField()` asks the question for homelab files and inventories in
the same words, and `holdVlans()` writes the names of this diagram down before the pages come, because a VLAN that is in no list yet
takes its name from the first zone that has it.

Text has two readers: `parseTopology()` for the notation (`a -> b : label`) and `readNotes()` for everything else. A text in the notation
goes to the second one as soon as a line is a sentence (`isSentence()`): that one finds the connections in sentences and keeps the others as notes.
`bracketAddr()` takes an address in brackets out of a name, for all readers of text.

`compoundLayout()` in `ja_layout.js` lays out the innermost zones first and then treats each zone as one
box in its parent. Within a level, connected items go into layers, unconnected ones into a grid. Arrange >
Auto layout uses the same code.

`routeAround()` in `ja_route.js` then looks for elbow connectors that would run through a shape and gives them
bends around it: A* on the lines beside the shapes, with a price for bends, for other shapes' labels and for sharing
a lane. The bends are ordinary waypoints with a mark (`edge.auto`), a fingerprint of where both ends were. If an end
moves, the fingerprint no longer fits: the bends are ignored while dragging and found again when the change is
recorded. Bends drawn or changed by hand have no mark and are never touched, and opening a diagram never changes its
connectors. A line drawn by hand goes through `drawnLine()`, which hands it to the same search once, when it is recorded; other lines
without bends stay as they are. The search has 2.5 seconds. When the pace so far says that this will not do, it leans more towards the
goal: that is many times faster, but more cables share a line. With several thousand shapes the longest cables can
still cross shapes.

## Moving things

`movingIds()` in `e_app.js` says what moves along when shapes move: a zone takes its contents, what is locked stays. Dragging, the
arrow keys, the X and Y fields, Align and Distribute all use it, and `shiftNodes()` moves the bends of connectors whose two
ends move by the same amount. For Align and Distribute a group is one piece, unless it is all there is in the selection.

A connector fixed to a side of a shape keeps that side. Only when a move makes it run back through one of its own two shapes,
`freeSides()` puts it on the nearest side that is free, in the same undo step. Ports, interfaces, the terminals of circuit symbols and
lines with bends set by hand are left alone.

What is locked can still be copied by dragging (`movingIds(…, true)`): the original stays, and the copy is locked as well.

A line ends on a zone at the side that faces its other end ('auto'), or at a place on the border: `zoneBorder()` finds the zone whose
border is under the pointer while the end of a line is dragged, `borderPort()` the place. `reverseLines()` turns lines around. Whatever
belongs to an end has to be swapped there.

Elbow lines are changed piece by piece: `takePiece()` looks at the line as it is drawn, `pullPiece()` moves one piece at right angles and
writes all corners as bends, or none when the result is the line without bends. A corner right beside a shape goes along when
the shape moves (`nearCorner()`) or gets another size (`holdCorners()`, asked before the change and called after it).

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
`shareStays()` says beside the field what the chosen level leaves visible, and `shareCount()` what it hides.

Host names and Wi-Fi names are collected by `hostNames()` and `ssidNames()` from the whole document, hidden parts and other pages
included, before anything is replaced (`wholeNames()`), so that host-1 is the same machine in every format. A name counts because of
where it stands (`HOST_KEY`, `HOST_COLUMN`, the label of a device with an address) or because of how it looks (`hostLabel()` for a
whole label or cell, the stricter `hostInText()` inside a text). `NOT_HOST` lists what only looks like one: VLAN10, WPA2-PSK, postgres-16.
Once known, it is replaced everywhere as a whole word. `plainIds()` exchanges ids that are names, `withDoc()` takes the selection and what
is dimmed along. `personNames()` does the same for people: only what was entered in a field or column that is meant for a person
(`personKey()`) is a name, apart from teams and general words (`NO_PERSON`), and it is replaced after hosts and Wi-Fi names.
Every picture that is shared goes through `cleanPic()` (`hl_pics.js`), which must not change how it looks: a test compares the
points before and after.

Which pages a check, a list or a report covers is one choice for all of them (`repScope` in `g_tpl.js`), kept until the app is
closed: the current page with its sub-pages, or all. A dialog shows `scopeBar()` as its first line, takes its rows from `repPages()`
and has a Page column when that is more than one. Checks run through `findingsOn()`, on a document that holds only those pages, so
that nothing on another page can lead to a finding. `pagesDoc()` does the same for exports and keeps only the VLANs, networks and
other facts that these pages use. A row leads to its shapes with `selectAbout()`, which
outlines the zone of a device instead of selecting it: a drag would move the zone. `listButtons` with `onList()` gives a list its Copy and Export buttons.

## Input

Pointer handling in `e_app.js` is a small state machine. `pointerdown` classifies what was hit and
stores an operation in `op` (pan, marquee, move, resize, rotate, connect, waypoint, piece, label, draw, pinch…).
`pointermove` starts the drag after a small threshold, and `pointerup` finishes it and commits.
Mouse, pen and touch share the same path; touch adds long-press menus and pinch zoom. When the press is on a socket of a
faceplate, `hitTest()` adds the port (`pid`): on the selected device that starts a cable, provided that the socket is large enough on the screen to be
meant (`aimedAt`: 14 px, 24 px for a finger); otherwise, and on any other device, it moves the device. A finger moves only what was
tapped before: on anything else a swipe is a pan with `pick`, the shape that a tap would select. `handRoom()` keeps the handles off small
shapes then. `smallWindow()` says when panels have to keep out of the way of the drawing (up to 760 px wide or 800 px high).

Keyboard shortcuts go through one capture-phase dispatcher in `zk_keys.js`. It looks the key up
in the command registry (`KCMDS`), including the user's overrides, so the older per-module key
handlers only see keys the registry does not claim. Before that, `typeToName()` takes letters and digits when exactly one
shape or line was picked by mouse or touch: they start its text. Right after Enter has closed a text (`closedText`) they go on with it
on a new line instead of replacing it, until any other key or press. For people who use Tab (`html.kbd`) they stay shortcuts. After a cable was drawn from a socket the device stays selected, but the name
goes to the cable (`lineIsLast()`).

Which keys belong to the control that has the focus is decided in one place, `keepsKey()`: a text field keeps all of them, a list, tick
box, slider or colour field only those it works with, so undo, Delete and the other shortcuts act on the drawing from there. Use it in
a new key handler, not `isTyping()`. A press on the canvas always gives it the focus, and so does a choice made with the mouse in a list or a
tick box. For people who use Tab the focus stays in the field.

While presenting nothing can be changed: there is no context menu, and the key handler in `h_ctx.js` lets only paging, zooming, printing and Escape
through. A new way to change the document that does not go through these two has to look at `presenting`.

Escape takes back one thing at a time. `closeTop()` in `f_ui.js` sees the key first and closes an open menu, quick insert, a
pop-up of the selection toolbar or the format painter. Only when there was none it goes on to cancel a drag, then to
clear the selection, then to end a highlight. A new kind of pop-up belongs in `closeTop()`.

The selection toolbar has a fixed place at the top centre of the canvas (`--bartop` in `app.css`). `barEnd()` in `h_ctx.js` is its
lower edge, and whatever puts something on the canvas or moves the view keeps it below: `fit()`, `belowBar()` for new shapes, the
Tab key. `freeSpot()` in `e_app.js` finds the place for something that was added without a position. The hint on the canvas looks for
its own place (`placeHint()` in `f_ui.js`), so that it covers no name.

`zm_keyboard.js` makes the canvas a Tab stop. `kbStops()` gives the order (zones and shapes from top to bottom, then
connectors), `kbDescribe()` the sentence that goes to the status region `#say`. Tab past either end, or after Escape,
is left to the browser, so the focus is never caught. In the library, `roveTiles()` leaves one Tab stop per category.

## Network model

The VLANs on a link come from `edgeNet(e)`. `endInfo()` says what is known about each end, from the first source
that says anything: the interface that belongs to the port, which for a switch port may be the one of the same name
(`wp_ports.js`), the settings of the port (`hl_model.js`), any other interface chosen for the cable, the device, or its zone.
What a port itself says is `portSays()`, for its colour, the hover card, the port list and `endInfo()` alike; `portClash()` finds
where interface and settings differ. The rules are those of switches: a trunk without a list allows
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
first `shownDoc()` leaves out what is hidden (layers, tags, and port forwards, flows and notes that name a hidden shape
by its label, host name or address), then `redactDoc()` applies the level of "Hide before sharing". A new export has to go
through them, too. A connector whose shape is missing in the export carries the way, the label place, the sockets and the VLANs it has on
its page under the symbol `WAY` (`asOnPage()`, also for "Selection only"), so it is drawn exactly as on the canvas; no file
contains it. Nothing can be calculated with `x.x.x.1`: the summary, the subnets and the findings of a report are worked out with the
real values, and `sayHidden()` then hides them cell by cell. When the user wants what is hidden as well, the document is only marked
(`EVERYTHING`), and `asDrawn()` shows a picture every layer and tag. Before a picture is made, `nothingOn()` says whether anything
is on it; an empty file is never saved without a word. What is highlighted or dimmed does not show in an export, unless the box in the
export dialog wants what is dimmed to stay faded: `asFaded()` runs an exporter that draws with that answer. The JSON file
is the exception described in `hl_board.js`, and the CSV of a list in a dialog the other one: it says so (`rawList()`).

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
