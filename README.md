# VisionChart

**A diagram editor that understands networks.** Draw or import networks, homelabs, racks, structured
cabling, cloud architecture and threat models, check them for mistakes, and turn them into reports. Runs as
**one offline HTML file**, or as a **small Docker container** with storage and version history.

![An architecture board generated from a homelab file: internet, gateway and remote access on top, two Proxmox hosts with their containers and apps, a storage shelf with a gauge per disk, other devices, coloured flows and a legend](docs/screenshots/report-board.png)

*Generated from [`examples/architecture-board.yaml`](examples/architecture-board.yaml). Nothing was placed by hand.*

## Quick start

**Offline file.** Download [`dist/visionchart.html`](dist/visionchart.html) and open it in Chrome or Edge 80, Firefox 78,
Safari 13.1 or anything newer ([tested versions](docs/BROWSERS.md)).
That is the whole installation: no server, no account, no network requests. Work autosaves in that browser;
**File → Export** keeps a copy as a file.

**Docker.** Diagrams live on your server, with history:

```bash
docker compose up -d
```

```bash
docker compose logs visionchart
```

The log shows a generated password once. Open <http://localhost:8080>. Settings, reverse proxy, backup and
the security model are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

**Where to begin.** The first page is empty and yours. Drag a shape onto it, double-click it, paste a list, open a file or
take a template. **File → Open the examples** shows finished diagrams in a workspace of their own; whatever you add or
import from there starts your own diagram, and opening another one keeps the diagram on screen among the saved copies.

**Try it with an example.** Drag one of these files onto the canvas, then open **Reports → Visual report**:

| File | Shows |
|---|---|
| [`architecture-board.yaml`](examples/architecture-board.yaml) | two hypervisors, containers, apps, disks, flows |
| [`enterprise-network.csv`](examples/enterprise-network.csv) | 51 assets in 8 zones from a spreadsheet |
| [`hybrid-platform.mmd`](examples/hybrid-platform.mmd) | a Mermaid flowchart with nested subnets |
| [`topology.txt`](examples/topology.txt) | the quickest way to type a network |
| [`homelab-example.yaml`](examples/homelab-example.yaml) | switch ports, VLANs, port forwards, a request path |

## Contents

- [What you can do with it](#what-you-can-do-with-it)
- [Import](#import) · [Reports and export](#reports-and-export) · [Search and checks](#search-and-checks) · [Server and history](#server-and-history)
- [Why VisionChart](#why-visionchart)
- [A tour in screenshots](#a-tour-in-screenshots)
- [How it works](#how-it-works)
- [Feature reference](#feature-reference)
- [Offline and privacy](#offline-and-privacy)
- [Building from source](#building-from-source)
- [Checks and tests](#checks-and-tests)
- [Repository layout](#repository-layout) · [Module map](#module-map-load-order)
- [Browser support](#browser-support) · [Verification](#verification-for-this-release) · [Licence](#licence)

## What you can do with it

| You have | Do this | You get |
|---|---|---|
| an asset list in Excel | copy the cells, **File → Import CSV** | zones by subnet, icons, links, and a check for duplicate or misplaced addresses |
| a drawing from another tool | open or drop the file: Visio, PowerPoint, LibreOffice Draw, draw.io, Lucidchart, Excalidraw, tldraw, Obsidian Canvas, Gliffy, yEd, Gephi, BPMN, mind maps, SVG, or a PNG with the diagram inside | the same drawing with real shapes and connectors |
| a chart as code | open or paste Mermaid, PlantUML, Graphviz DOT or D2 | an editable diagram with nested zones |
| notes of a meeting, a list, a mail | paste them on the canvas | the things in them and how they are connected; everything else as notes beside them |
| a draw.io file | drag it onto the canvas | the same pages, with shapes, containers and shape data |
| a homelab | describe it in YAML, or import a `.homelab.json` | diagram, host pages, architecture board, IP plan |
| only a picture of a diagram | **Import from a picture** | the boxes and lines as shapes (you type the names), a layer to trace, or the answer of an AI you choose |
| a change to plan | save a named version, change the diagram | history with previews and one-click restore (Docker) |
| to post it publicly | choose **Hide before sharing** | internet names, addresses, MACs, Wi-Fi names and owners, on request also host names, hidden in the export; look it over before you post it (see below) |

### Import

Type this under **File → Import from text or notes**, or paste anything else there:

```text
internet -> fw01 : WAN
fw01 [firewall] 192.168.10.1
fw01 -- core-sw-1 : trunk
fw01 -- core-sw-2 : trunk
core-sw-1 -- core-sw-2 : MLAG
core-sw-1 -- pve01 -- nas01
zone Servers 192.168.20.0/24: pve01, nas01
```

and you get a laid-out page with icons, a Servers zone that knows its subnet, and the two core switches side
by side. The layout keeps zones around their members and follows the traffic, and everything stays editable:
connectors follow when you move a shape, zones carry their contents, one undo removes the import.

![The enterprise CSV after import](docs/screenshots/import.png)

CSV, Mermaid, text, draw.io, homelab YAML, homelab-diagram projects and pictures are described with examples
in **[docs/IMPORTING.md](docs/IMPORTING.md)**.

### Reports and export

**Reports → Visual report** draws four kinds of report from the diagram's data, in five colour schemes, as
SVG, PNG or PDF:

| Style | For |
|---|---|
| **Architecture board** | the whole system on one page: hosts, VMs, containers, apps with ports, disks, flows |
| **Cabling poster** | switch ports, VLANs, cable speeds, trunks, bonds and hardware |
| **Service catalogue** | what runs where, on which port, and what is public |
| **IP plan** | a map of every /24, who uses which address (also ranges such as `10.0.0.50 to .77`), what is free |

![The visual report dialog with the four styles on the left and a live preview](docs/screenshots/report-dialog.png)

<table><tr>
<td><img src="docs/screenshots/report-catalogue.png" alt="Service catalogue: cards per category listing each service with host, address, port and exposure"></td>
<td><img src="docs/screenshots/report-ipplan.png" alt="IP plan: one card per subnet with an address map and a list of hosts"></td>
</tr></table>

A device without a recorded state gets a neutral dot; the board never claims that something runs. The same
goes for exposure: a database in a public container is listed as "on a public host", not as public.

**File → Export** writes the VisionChart file for someone who edits the diagram further, PNG, SVG, print / PDF, which spreads
a big drawing over several sheets if you like, and homelab YAML; draw.io, CSV, Mermaid and Markdown are under *More formats*.
The **report builder** makes PDF, Word, Excel, RTF, HTML and CSV documents with tables and pictures, and shows them first if
you like.

Checks, lists and reports start with the page you are looking at and its sub-pages; *All pages* is one click away and stays
chosen until you close the app. Every list has **Copy**, for a spreadsheet or a document, and **Export…**, which opens the
report builder with just that list. The ATT&CK list names each technique (Enterprise, ICS and Mobile) and the shapes that carry it.

What is hidden on the canvas (a hidden layer, a hidden tag) also stays out of every export and report. The dialog says how
many shapes that are and can include them, in pictures as well as in lists. A cable that leads to a hidden device stays where it
is, with a loose end. Only the VisionChart file is always complete, unless something is to be hidden before sharing.

**Hide before sharing** is offered by the export dialog (print and file names included), the homelab YAML export,
the report builder and the visual reports. It hides internet names, public addresses, MACs, Wi-Fi names, names of
people, e-mail addresses, passwords and keys and, if you want, all private addresses except their last number, and
private networks written short (`10.20.x`, `10.20.30/24`). Below the choice you read what stays visible, and how many addresses,
names and pictures were hidden.

The name of a person is what you entered as one: in **Owner** or *Author*, or in a custom field or table column such as *Contact* or
*Responsible*. The field is emptied, and the whole name becomes person-1, person-2… wherever else it stands: in labels, notes, tables, tags
and titles. A first name alone is replaced only when you entered just that, and one that is an ordinary word as well (*Will*, *Mark*) only
where it has a capital. Common departments (*Payments*, *IT*, *Retail*) stay in other texts; any other team name is replaced like the name of a person. In the visual reports the author stays, and a box of their own
hides notes.

The last level hides that number, too, and replaces host names by host-1, host-2… wherever they stand, always the same one for
the same name. A host name is what you entered as one (a **Host** field, a custom field or table column such as *Hostname* or
*Server*, also `R1` or `Backup`), the label of a device with an address when it has a number or a hyphen in it, and any word that
looks like one, such as `srv-01`, `DC01` or `hr-prod-02`, in a label, table, note or port label. Wi-Fi names are taken from every
access point, on other pages and hidden layers as well; general ones such as *Guest* stay.

Pictures are left out, too, among them the photo under a diagram that was made from it; a checkbox keeps them for one export. What
a picture says besides what it shows is removed from every picture that goes along: place, camera, comments, thumbnails, the names
that a drawing program gave to file, folder and layers (PNG, JPEG, GIF, WebP, AVIF and SVG).

It works on patterns, so read the result before you publish it: a company or street name in a label, a serial number in a note or
a host called `atlas` that is only written in a note stays. The quick **Copy** and **Download CSV** buttons under the lists always give
you the full data, hidden shapes included; the dialog says so.

### Search and checks

The search box finds labels, hosts, addresses, VLANs, owners, notes, tags, apps, services, port labels, custom fields and connector labels on every page, best
match first, and moves to them; Enter goes on, Shift+Enter back. A subnet such as `10.0.20.0/24` finds the devices in it,
IPv6 and MAC addresses are found in any notation, and `zurich` finds “Zürich”. **Find & replace** works across all pages, on one field or all, with regular
expressions and a preview of every change.

**Reports → Check diagram** lints the network, IPv4 and IPv6: duplicate addresses and MACs, addresses outside their subnet,
wrong gateways, static addresses inside the DHCP range, VLANs that do not fit at the two ends of a cable (also through patch
panels) or native VLANs that differ, overlapping subnets, loose cables, rack overlaps, flows across a trust boundary
without a protocol. Normal designs are left alone: a switch's management VLAN, a subnet drawn inside its
supernet, and the same device on an overview and a detail page are not findings.

### Server and history

![Version history in the Docker deployment](docs/screenshots/history.png)

The Docker version adds saving to your own server, version history with previews, named versions, a trash,
one-click backup and a check that two people never overwrite each other unnoticed. The image is built from
scratch, runs without privileges on a read-only file system, and idles at about 6 MB of memory. See
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Why VisionChart

Network and security diagrams are sensitive documents. An IP plan, a VLAN map, a firewall rule
table or an attack path tells an intruder exactly where to go. The usual ways to draw them are a
hosted diagram service, which keeps that data on someone else's infrastructure, or a large desktop
suite that has to be installed, licensed and kept up to date. Neither fits a SOC analyst's jump
box, an OT network, an audit, or a homelab owner who would rather not upload their floor plan.
VisionChart is built around four decisions that follow from that.

**1. No network, enforced rather than promised.** The offline file's Content Security Policy forbids
every fetch, so not even a bug can send data anywhere. Two checks run in CI for every change: one
parses the built file and fails on any network-capable code, the other drives 60 features in
Chromium and fails on a single request. See [Offline and privacy](#offline-and-privacy) and
[Checks and tests](#checks-and-tests). The Docker image is a separate build for people who want their
own server; it talks to that server and nothing else.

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

These were taken from `dist/visionchart.html` in headless Chromium with the network
switched off; [`tools/screenshots.js`](tools/screenshots.js) regenerates them.

The first page: drag a shape onto it, open a file, paste a list, or begin with a template.

![The empty first page: buttons to open a file, start blank, paste text or import an inventory, and six templates with a small picture each](docs/screenshots/start.png)

The finished examples, one click away:

![The VisionChart editor showing the example homelab: shape library on the left, a network split into VLAN zones on the canvas, a VLAN legend, and the page inspector on the right](docs/screenshots/overview.png)

### VLAN-aware network diagrams

![The Office network template with the firewall selected; links are coloured by VLAN, trunks are thicker, and the inspector's Data tab shows the firewall's VLANs, hostname and IP](docs/screenshots/vlans.png)

The *Office network (6 VLANs)* template. Each zone carries a subnet and a VLAN, every link is
coloured by the VLANs it carries, and trunks are drawn thicker (a red dashed line would mark a
VLAN mismatch between the two ends). The firewall is selected, and the inspector's **Data** tab
shows its VLAN membership, hostname `fw01` and address `203.0.113.2`. Devices inherit gateway,
DNS and VLAN from the zone they sit in.

### Diagram checks

![The Check diagram dialog listing 1 error, 4 warnings and 19 notes for the Homelab template](docs/screenshots/checks.png)

**Reports → Check diagram** on the *Homelab network* template, after three mistakes were added
for this picture: a copy-pasted IP, an IoT device given an address from the Services subnet, and
a cable left unattached at one end. The duplicate address is an error; addresses outside their
zone's subnet and the loose cable are warnings; unconnected or unowned assets are notes.

### Cable tracing through patch panels

![The Structured cabling template with a cable path traced from a switch port, through a patch panel and a wall plate, to a desk PC](docs/screenshots/cabling.png)

The *Structured cabling* template: an access switch patched to a 24-port panel, horizontal runs
to wall plates on the office floor, and the devices on each jack. Every line lands on a real
port. Right-click a cable → **Trace cable path** follows it end to end: here from switch port
`Gi1/0/1`, through panel port `1 (2.01A)` and wall plate `2.01`, to the desk PC, three segments on
VLAN 10. Cables on ports lie in front of the devices and keep clear of the ports they are not plugged
into. To patch, select a device, zoom in until its ports are easy to hit, and drag from one of them to a
port of another device; while the ports are small, the same drag moves the device. A double-click on a
port opens its row in the port list, and **Connect…** there goes on from pair to pair at any zoom.

### Rack elevations

![Two 12U rack elevations with a patch panel, switches, firewall, hypervisors, NAS, GPU server, PDU and UPS](docs/screenshots/rack.png)

Rack devices snap to the nearest U when dropped into a rack and are labelled beside it. Names
that do not fit a 1U face move beside the rack; the inspector sets that per device or per rack.

### Homelab: YAML in, diagram out

![The example homelab imported from YAML: internet, ONT, OPNsense firewall, a core switch with per-port VLAN colours, and four devices below](docs/screenshots/homelab.png)

[`examples/homelab-example.yaml`](examples/homelab-example.yaml) imported with **File → Import
homelab YAML…**. The import builds the firewall, switch ports coloured by VLAN, links whose width
follows their speed, and separate pages for the hypervisor's guests and the request path. The
reader also accepts projects of
[Goblinmine's homelab-diagram](https://github.com/Goblinmine/homelab-diagram) (`.homelab.json` and the
older `inventory.yaml`), and the export round-trips.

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
    JS["js/*.js<br/>41 files, in load order"]
    CSS["css/, head/, html/<br/>styles, fonts, icons, markup"]
  end
  BUILD["build.py<br/>lossless stitch"]
  DIST["dist/visionchart.html<br/>one self-contained file"]
  SRV["Docker image<br/>page + Go server + /data"]
  subgraph BROWSER["Browser, CSP: no network"]
    APP["one 'use strict' script<br/>model → SVG"]
    STORE[("localStorage<br/>IndexedDB")]
  end
  USER["files you pick<br/>import / export"]
  subgraph CI["CI for every change"]
    C1["build.py --check"]
    C2["check-static.js"]
    C3["check-offline.js"]
    C4["tests: app and container"]
  end
  SRC --> BUILD --> DIST --> APP
  BUILD -->|target server| SRV
  APP <--> STORE
  USER <--> APP
  DIST -.-> CI
```

**Build: many sources, one file.** `src/index.html` is the page skeleton: the CSP, metadata and
`{{include path}}` markers. `build.py` (Python standard library only) replaces each marker with
the named file, byte for byte. Nothing is minified, stripped or reordered, every file in `src/`
must be used exactly once, and `build.py --check` fails if `dist/visionchart.html` differs from
what the sources produce. CI runs that check, so the committed build always matches the source. The
only value it computes is the hash of the script for the Content Security Policy. With `--target
server` the same sources give the page for the Docker image, with one more module.

**Runtime: one script, one scope, extension by wrapping.** The 58 JavaScript files end up in one
classic `<script>` that starts with `'use strict'`. There is no module system. Later files extend
earlier ones by saving a function and replacing it with a version that calls the original: for
example `l_net.js` wraps `checkDiagram` to add the network checks, and `renderProps` is wrapped
15 times to add inspector sections. What you see is the composition of those wrappers in load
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

**Rendering.** Rendering is string-based SVG. `render()` asks `sceneItems()` for the markup of every
shape and connector and replaces only the elements whose markup changed. Panning and zooming move the
viewport without touching a shape, and a drag redraws just the moved shapes and their connectors.
Requests are coalesced into one `requestAnimationFrame`. [docs/PERFORMANCE.md](docs/PERFORMANCE.md) has
the measurements. Exports reuse the same `nodeMarkup` / `edgeMarkup` functions with the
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
an autosave half a second later. Autosave writes to localStorage and to IndexedDB. The first counts when the page is
closed, the second when the browser crashes, because browsers put localStorage on the disk late; at the start the newer
one wins. A document that outgrows localStorage goes to IndexedDB alone. Leaving the page saves at once. A change made in
another tab is announced, and a version that another tab replaces is kept under **File → Open a saved copy**. So is the
diagram on screen whenever you open another one or start a new one.

**Untrusted input.** Every opened, imported or pasted item passes through `zs_sanitize.js` before
it reaches the renderer: style values must be plain CSS tokens, ids simple tokens, numbers
numbers, and images `data:image` URIs. User text is escaped wherever it is interpolated into
markup. YAML is parsed with js-yaml's CORE schema and then bounded in size, depth and alias
expansion, with prototype keys dropped. Images in imported draw.io files that are links rather
than embedded data become placeholders instead of being fetched. Should something still get through, the
Content Security Policy names the one script that may run by its hash, so injected script is refused by the
browser.

**Proving there is no network.** The CSP below makes the browser refuse every outbound request.
That alone could hide an app that keeps trying, so the live check also runs the app with the CSP
removed: zero requests there means the code never even attempts one. See [Checks](#checks-and-tests).

## Feature reference

**Drawing.** 488 library items: 241 icons, 140 shapes (flowchart, DFD, UML, ERD, BPMN, circuit
and logic symbols, ladder logic, 3D solids), 22 containers (zones, VLANs, subnets, swimlanes,
racks), 25 rack devices, 36 isometric blocks, 14 tables and 10 chart types. Connectors can be
orthogonal, straight or curved, with waypoints, line jumps, labels, arrowheads and 20 presets.
There are layers, groups, align and distribute, auto layout (layered with zones, grid, circle), smart
guides, rulers, a minimap, find and replace with a preview, a format painter, presentation mode, and
nested pages: double-click a shape that has a linked detail page to open it, and create such a page
from the right-click menu. Typing on a selected shape or line names it, and after Enter it goes on
with the next line. Ctrl + drag copies a shape, and **Dim everything else** in the right-click menu
shows one path at a time; the export dialog can keep the rest faded in PNG, SVG and print.

**Network model.** Zones define subnets (CIDR) and VLANs, and devices inherit gateway, DNS and
VLAN from the zone they sit in. Devices can list interfaces (access, trunk, VLAN-aware bridge,
routed sub-interfaces). Switches, patch panels and wall jacks have individual ports, so a cable
can be traced end to end through a patch panel.

**Notes and marks.** *Note…* in the right-click menu writes a note on a shape or a cable. A small mark shows that there is one,
and pointing at it shows the text; the mark is in SVG and PNG exports, too, and *View → Note marks* switches it off. What is
recorded as public carries a *public* mark, and *Colour by → Exposure* colours the page by who can reach what.

**Homelab.** Hardware, services and apps with ports, categories and states, VMs and containers with their
resources, storage pools and single disks, Wi-Fi networks, link speeds, bonded and power links, named traffic
flows, groups of devices and port forwards can be recorded in the inspector or in YAML.

**Import and export.** See [docs/IMPORTING.md](docs/IMPORTING.md) for imports. Export PNG, SVG (optionally
with fonts embedded), JSON, draw.io, CSV, Mermaid, Markdown, homelab YAML and print / PDF, with optional
redaction. The report builder writes PDF, Word (.docx), RTF, Excel (.xlsx), HTML, CSV, Markdown and JSON
without any library.

**Without a mouse.** A diagram can be made and edited with the keyboard alone. On the canvas, Tab goes from shape to shape and a
screen reader hears what each one is; C, Tab, Enter connects two of them; Escape and Tab leaves. An automated audit
(axe-core, WCAG 2.2 A and AA) of 47 views (main window, menus, dialogs, pop-ups) finds no violations, and texts have enough contrast in all of
them in all 50 themes. Every control stays within reach in a page zoomed to 400 %, and in high contrast mode palettes keep their colours.

**Look and feel.** 50 themes plus a theme maker that checks contrast, customisable keyboard
shortcuts (69 commands), touch support (pinch, long-press menus, tap a shape and then drag it), and a layout that adapts from
phones to wide screens.

**31 templates.** Homelab, office VLANs, SOC pipeline, DMZ, Zero Trust, attack path, STRIDE,
incident response (NIST SP 800-61r3), ICS / OT Purdue model, SD-WAN, cloud VPC, landing zone,
serverless, Kubernetes, CI/CD, rack elevation, structured cabling, ERD, BPMN, UML sequence, org
chart, charts dashboard, mind map and several circuits.

## Offline and privacy

This section is about the offline file. The Docker deployment has its own
[security notes](docs/DEPLOYMENT.md#security-of-the-docker-deployment).

The page's Content Security Policy is

```
default-src 'none'; script-src 'sha256-…'; style-src 'unsafe-inline'; font-src data:;
img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'
```

so the browser itself refuses any fetch, script, stylesheet, font or image from the network, and runs exactly
one script: the application, named by its hash.
Data leaves the page only when you act. Exports are files you save. A link you click (an
ATT&CK technique reference, or a URL you put on a shape) opens in a new tab; only `http`, `https` and
`mailto` links are opened. "Import from a picture"
can give you a prompt to paste into an AI tool of your choice; the app never sends anything itself.

Opened files are treated as untrusted input. `src/js/zs_sanitize.js` whitelists every value that
reaches the markup, images must be `data:` URIs, and YAML is parsed with js-yaml's CORE schema
and then bounded in size and depth (`src/js/hl_yaml.js`). The test suite puts script payloads into every
field of every template and every import format and checks that none becomes live, and replaces single fields by
odd values (wrong types, huge numbers, names such as `constructor`) to check that the app keeps working. A file is
shown before it is stored, so one that cannot be shown never replaces your autosave.

One thing no file can protect itself from: browsers let pages opened from disk (`file://`) share their storage, so
another HTML file you open from your disk could read the autosaved diagram. If you open HTML files from people you
do not trust, host VisionChart (any static web server will do) or use the Docker version.

Browser storage used (all local to the browser that has the file open):

| Where | Name | What |
|---|---|---|
| localStorage | `patchbay.doc` | autosaved diagram, or a pointer to IndexedDB when it is too large |
| localStorage | `patchbay.library` | "Save a copy in this browser" (at most 30) |
| localStorage | `patchbay.at`, `patchbay.by` | when the diagram was saved, and by which tab |
| localStorage | `patchbay.*` (18 more) | preferences: theme, custom themes, keys, legend, panels, recent shapes, My shapes, report settings… |
| localStorage | `patchbay.srv` | Docker only: which open diagram belongs to which one on the server |
| IndexedDB | `visionchart-doc` | a second copy of the autosaved diagram, which survives a crash of the browser; up to five versions that another tab replaced, for 30 days |
| IndexedDB | `visionchart-icons` | imported icon sets |

The `patchbay` prefix and the file format's `app: "patchbay"` id predate the VisionChart name.
They are kept so existing files and storage still load.

## Building from source

`dist/visionchart.html` is built from `src/` by a dependency-free script (Python 3.8+, standard
library only):

```bash
python3 build.py
```

```bash
python3 build.py --check
```

The second form exits with 1 if `dist/` is out of date with `src/`. On Windows, run `py build.py` or
`python build.py` instead. `docker build -t visionchart .` builds the server page and the server; nothing has
to be installed for it.

There is no bundler and no module system. The JavaScript files are concatenated, in the order
listed in `src/index.html`, into one classic `<script>` that starts with `'use strict'`. They
share one global scope, and later files extend earlier ones by wrapping their functions. See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Checks and tests

`.github/workflows/verify.yml` runs all of this for every pull request and after every merge. Everything is in `tools/`
and `server/`; nothing in `tools/` ships in the app.

| What | Command (in `tools/`) | Proves |
|---|---|---|
| Static check | `npm run check:static` | the built file has no network-capable code and its policy is intact |
| Live offline check | `npm run check:offline` | 60 features in four modes, not a single request |
| Functional tests | `npm test` | 389 tests: importing, files of other tools, editing with real mouse, keyboard and touch input, the hurdles that played users met, reports, exports and redaction, hostile files, saving to a server that is slow or down, speed |
| Server tests | `go test ./...` in `server/` | sign-in, conflicts, history, trash, backup beside saving, damaged data, overload, refused requests |
| Compatibility | `npm run test:compat` | a scenario of 29 checks that also runs in browsers from 2020 |
| Container test | `npm run test:server` | two browsers against a running container, including a restart and an outage |
| Full disk | `npm run test:server-full` | a browser against a server whose volume really is full, including a restart |
| Measurement | `npm run measure` | the numbers in [docs/PERFORMANCE.md](docs/PERFORMANCE.md) |

To run them you need Node 20 or later:

```bash
cd tools && npm ci && npx playwright install chromium
```

On Linux, `npx playwright install --with-deps chromium` also installs Chromium's system libraries. To use a
Chromium or Chrome you already have, set `VISIONCHART_CHROMIUM` to its path.

**The static check** (`tools/check-static.js`) reads the built file without running it. It fails if the policy no
longer blocks network fetches or allows any script but the application, if anything in the markup or CSS
points outside the file, if the JavaScript calls an API that reaches the network or loads code (`fetch`,
`XMLHttpRequest`, `WebSocket`, workers, `sendBeacon`, dynamic `import()`, `eval` and others), or if an
`http(s)://` string has a host that has not been reviewed. The JavaScript is parsed with acorn rather than
searched as text, so comments and strings cannot fool it. Constructs that open or load URLs legitimately
(`window.open`, `new Image`, download links) were reviewed by hand and their number is recorded; a new one
fails the check until it has been reviewed. With `--server` it checks the page of the Docker image, which may
contain exactly one `fetch`, to `/api` on its own origin.

**The live check** (`tools/check-offline.js`) opens the app in Chromium four ways: served with the policy, served
with the policy removed, from disk with the network off, and from disk with both removed. Each run goes
through 60 steps and fails on any request, policy violation, error, download that is not a `blob:`, or any host
other than the local machine in Chromium's own network log. The runs without the policy matter most: nothing
is blocked there, so zero requests means the app never even tries. The one log entry that is allowed,
Chromium's own IPv6 reachability probe, is explained in the script.

**Screenshots.** `npm run screenshots` regenerates `docs/screenshots/` from the built file, offline.

## Repository layout

```
build.py                    build script (src/ → dist/visionchart.html, or the server page)
dist/visionchart.html       the built app: this is the file you run or ship
Dockerfile, compose.yaml    the Docker deployment
server/                     the server (Go, standard library only) and its tests
src/index.html              page skeleton: CSP, metadata, include markers in load order
src/head, src/css, src/html icons, fonts and styles, static markup
src/js/*.js                 the application, one file per feature area (load order below)
src/js/server/              the browser side of server storage (Docker build only)
src/js/vendor/              js-yaml 4.3.3 (MIT), unmodified, in a private scope
examples/                   files to import: CSV, Mermaid, text and homelab YAML
docs/IMPORTING.md           every import format with examples
docs/BROWSERS.md            minimum browser versions and how they were tested
docs/DEPLOYMENT.md          offline file, Docker, settings, proxy, backup, API, security
docs/PERFORMANCE.md         measurements and what keeps it fast
docs/ARCHITECTURE.md        data model, rendering, history, extension pattern, security
docs/screenshots/           the pictures in these documents, made by tools/screenshots.js
tools/                      checks, tests, measurement and screenshots; exact versions in package-lock.json
licenses/, LICENSE, THIRD_PARTY_NOTICES.md   what is bundled and under which licence
```

## Module map (load order)

| File | Area |
|---|---|
| `a_compat.js` | small gaps in browsers from 2020 |
| `c_lib.js` | icon glyphs and the shape library |
| `c2_lib.js` | circuits, logic, UML, ERD, BPMN, charts, cloud architecture, clip art, 3D, more isometric devices |
| `d_core.js` | data model, geometry, SVG rendering of nodes and edges |
| `e_app.js` | editor core: render loop, undo history, autosave, view, selection, pointer and keyboard |
| `f_ui.js` | toolbar, menus, context menu, quick insert, library panel, inspector, page tabs, dialogs |
| `g_tpl.js` | templates, exports, reports, import from text |
| `h_ctx.js` | selection toolbar, format painter, legend, presentation mode |
| `j_more.js` | tables, zones, drill-down links, rulers, checks, saved copies, draw.io import and export, print |
| `jd_dio.js` | what draw.io cannot say (ports, interfaces, theme colours, tags) and how it comes back |
| `ja_layout.js` | automatic layout that keeps zones around their members |
| `ja_route.js` | after an import or Auto layout: leads cables around shapes and names, keeps twin cables and labels apart |
| `jb_import.js` | text, Mermaid flowchart and CSV import, CSV export, icon guessing |
| `jc_graph.js` | shared part of all readers for other tools: ZIP, XML, colours, building the page, the report |
| `jd_office.js` | Visio, PowerPoint, LibreOffice Draw, Excel, Word |
| `je_boards.js` | Excalidraw, tldraw, JSON Canvas, Gliffy, Lucidchart CSV |
| `jf_lang.js` | Graphviz DOT, PlantUML, D2, further Mermaid charts |
| `jg_xml.js` | GraphML (yEd), BPMN, mind maps, SVG drawings and the sources in them |
| `jh_notes.js` | loose notes, lists, tables, drawings made of characters |
| `ji_picture.js` | shapes in pictures, naming them, built-in AI |
| `jk_graphs.js` | graph data: JSON with nodes and edges, GEXF, GML, lists of pairs |
| `jz_open.js` | opening and pasting anything |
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
| `yc_ways.js` | the way of a cable that is plugged into a faceplate, past the ports of other devices |
| `yc_cords.js` | how patch cords look and where their labels go, ports under the pointer |
| `z_icons.js` | imported icon sets |
| `zz_subtabs.js` | nested pages, breadcrumb, second tab row |
| `zk_keys.js` | customisable shortcuts |
| `zm_keyboard.js` | working without a mouse: Tab through shapes, connect, screen reader messages |
| `zm_menus.js` | wide menus, dialog focus, accessible names |
| `zl_legend.js` | legend show / hide and docking |
| `zp_panel.js` | inspector: order and folding of sections, keeps focus and scroll position, what is on a locked layer, notes |
| `zr_attack.js` | names of the ATT&CK techniques |
| `zr_reports.js` | report builder and its writers |
| `zs_sanitize.js` | import sanitiser |
| `vendor/js-yaml-4.3.3.js` | YAML parser |
| `hl_model.js`, `hl_yaml.js`, `hl_json.js` | homelab model, YAML import / export, homelab-diagram import |
| `hl_report.js`, `hl_board.js` | visual reports: poster; board, service catalogue, IP plan, redacted exports |
| `hl_pics.js` | takes place, camera, names and paths out of pictures that are shared |
| `server/srv_store.js` | saving to the server and version history (Docker build only) |
| `zo_start.js` | the empty first page, examples, keeping the diagram on screen when another is opened |
| `i_init.js` | start-up |

Every file starts with a header comment describing its job, and every function and data
structure carries a comment.

## Browser support

| | Chrome, Chromium | Edge | Firefox | Safari | iPhone, iPad |
|---|---|---|---|---|---|
| Minimum | 80 | 80 | 78 | 13.1 | iOS 13.4 |
| Released | February 2020 | February 2020 | June 2020 | March 2020 | March 2020 |

These are measured, not estimated: the version before each limit does not start, and original builds from the limit
up to today pass the same scenario. An older browser shows a message instead of an empty page. Current Chromium,
Firefox and WebKit (the engine of Safari) run the full test suite for every change. Details, mobile browsers and how to
repeat it: [docs/BROWSERS.md](docs/BROWSERS.md).

## Verification for this release

Run on 26 December 2026 in Chromium 159 on Linux; everything can be repeated with the commands above.

- **No network.** The static check passes for both builds. In the live check all four runs completed 60 of 60
  steps with zero requests, zero policy violations and zero errors, and Chromium's network log shows no host
  but 127.0.0.1.
- **Functional tests.** 389 of 389 pass; twelve that need touch input run in Chromium only. Every example file imports without
  warnings; a 51-asset CSV comes back the same after export and import.
- **Working with it.** Eight played users (first-time user, network engineer, SOC analyst, somebody used to Visio and draw.io,
  occasional reader, phone user, rack technician, security architect) did the same tasks before and after the changes of this
  release, in the running app with mouse, keyboard and touch only. Tasks done without trouble: 46 of 76 before, 55 of 73 after;
  wrong turns: 83 before, 51 after. Of the 39 larger hurdles of the first round 27 are gone, 8 are better, one was still there
  (sentences in pasted notes became boxes) and three on the phone were not checked again; what the second round found has been
  worked on since. These users were simulated and each role was played once: this finds hurdles, it does not prove how real
  people fare.
- **Other tools' formats.** 24 Mermaid, Graphviz and D2 sources give the same shapes, zones and connections as in the
  original libraries, apart from how a shape without a name is shown. Mermaid itself reads 42 charts exported from
  here, among them 37 with difficult names, and mxgraph, the library behind draw.io, reads 71 draw.io exports. Two to six
  charts each, saved by Graphviz, D2, Mermaid, PlantUML, Excalidraw, tldraw, NetworkX, graphology, Cytoscape.js, GoJS,
  JointJS and bpmn-moddle themselves, come back with every name, area, connector and label; a selection of these files is
  part of the tests. Visio, PowerPoint and LibreOffice files were tested with samples written after the
  specifications, Gliffy files and Lucidchart CSV with samples from general knowledge only.
- **Pictures.** In 28 drawn test pictures (line widths, colours, areas, dashes, labels, arrow heads) every shape and
  connector is found. In 72 simulated photos that were not used for tuning, all 432 boxes and 315 of 324 lines are
  found, with 9 wrong lines. Real photos were not measured; look the result over.
- **Readable drawings.** In 48 imported diagrams and the 24 templates that are not drawn line by line no cable runs through a
  shape or a name, and no label covers a shape, a name or another label, apart from one port name on its own switch. In made-up
  networks of 800, 2,000 and 3,000 hosts every cable finds a way around, too; with 5,000 the search runs out of time (2.5
  seconds) and a third of the cables still cross shapes.
- **Round trips.** All 36 templates and examples are the same after a trip through JSON or draw.io: every shape, colour, port,
  interface, tag and bend. 116 shapes and connectors were also loaded and saved by mxgraph, the library behind draw.io, and none
  changed; what is edited there wins. draw.io itself was not part of the test. CSV brings back devices, zones, cables and
  STRIDE flags, Mermaid the shapes and connections of one page.
- **Arranging.** 1,790 random steps (align, distribute, arrow keys, X and Y fields, rotate, lock, match size, order) agree with a
  second calculation, and 304 resizes with the mouse keep the opposite corner in place, also on turned shapes.
- **Charts.** In 1,920 charts with random numbers, bars, points and slices were measured in the drawing: each has the size of its
  number, however it is written (`1,234.5`, `1.234,5`, `1’234`, `(5)`), and no text covers another or leaves the chart. What
  cannot be read as a number or date is named under the data. `1,234` alone can mean two things; it is read as 1234.
- **Find & replace.** 389 replacements agree with a second calculation, one undo brings everything back, and references between
  shapes are never touched.
- **Address checks.** 300 random networks with 2,216 mistakes give exactly the findings that Python's `ipaddress` module gives,
  as do 4,000 IPv4 and 5,000 IPv6 calculations. 1,490 searches find the same as a second, simple search.
- **VLAN checks and cable tracing.** 7,000 made-up links, with interfaces, port settings and up to three patch panels in
  between, give exactly the findings of a second calculation that follows the
  [rules for VLAN trunks](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-13/configuration_guide/vlan/b_1713_vlan_9300_cg/configuring_vlan_trunks.html),
  and 11,306 cables lead to the right two ends.
- **Numbers in reports.** Assets, addresses, VLANs, subnets, free addresses, links, ports, cable runs, racked devices and tags: 607
  numbers from all templates and examples equal a second count that reads nothing but the stored JSON.
- **Racks.** 4,200 random steps (insert, drag, stack, resize, scale): the picture, the report and the free units always agree,
  and no two devices share a unit.
- **Printing.** 31 templates on A4, A3 and Letter, upright and across: each on one sheet, with every text on the paper.
- **Fingers.** Moving, panning, pinching, long press, double tap, connecting and adding work with simulated fingers on two phones,
  a tablet and a phone held sideways. Not on real devices.
- **Crash.** The whole browser was killed during work. In Chromium, 42 seconds of work were gone before, now it is what was
  not yet saved: less than a second. In Firefox it was 5 seconds, in WebKit less than one second already.
- **Exported SVG.** 36 drawings were also drawn by [resvg](https://github.com/linebender/resvg), which is not a browser, and
  compared text by text and pixel by pixel: the same picture apart from the finest lines.
- **Damaged files.** 6,139 files, made by cutting, shuffling and mixing real ones at random: each is opened, or refused with a
  message, and none stops the app. All regular expressions were checked with
  [recheck](https://makenowjust-labs.github.io/recheck/); the two whose run time grew exponentially are gone.
- **Odd values.** 14,924 variants of six diagrams, each with one field replaced by something it should not be, all
  open, draw, export and check without an error.
- **Files made to do harm.** 42 files with deep nesting, 60,000 shapes, entity bombs or names such as `__proto__` are opened
  or refused with a plain message, the slowest in three seconds.
- **Hostile files.** No script payload became live in any template, dialog, report or import format, and with the
  app's own escaping bypassed the policy still stopped all of them. Files in 16 formats of other tools were
  also opened with the policy switched off: nothing ran.
- **Docker.** The server's tests pass with the race detector. The two-browser test passes against a container
  with a read-only file system, no capabilities and 256 MB of memory. In that memory, eight 25 MB diagrams can be
  saved at once (peak about 170 MB), and 6,000 half-open sign-ins leave it at 16 MB. The backup was restored into a
  new Compose volume with the documented command.
- **Full disk.** With the volume really full nothing stored was damaged, all diagrams stayed readable, the server
  started again, and the waiting change was saved once two diagrams were deleted.
- **Upgrades.** 32 pages made with each of three earlier versions, among them all templates, keep their contents in this one
  and open again in the old version after editing. The container was updated from the same three versions with the commands
  in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#updating), and set back again: diagrams, versions, trash and the generated password are
  kept, and a tab that was open meanwhile stored its change after signing in.
- **Known vulnerabilities.** `govulncheck` finds none in the server, and none is listed for js-yaml 4.3.3.
- **Several people.** Six browsers changed one diagram at the same time, with 26 conflicts: every confirmed change is
  in the history or was replaced by the same person's next one.
- **Long sessions.** 3,000 edits on a 300-shape page leave memory and speed where they were.
- **Power cuts.** The disk was copied after each of ten confirmed changes, as a power cut would leave it; nothing
  was lost. The same test on a build without the directory sync loses work in eight of ten cases.
- **Reverse proxies.** The two-browser test passes over HTTPS behind nginx and Caddy with the setups from
  [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), as does saving a 24 MB diagram.
- **Speed.** See [docs/PERFORMANCE.md](docs/PERFORMANCE.md).

- **Browsers.** The functional tests pass in Chromium, Firefox and WebKit. A shorter scenario passes in 42 versions
  back to Chrome 80, Firefox 78 and WebKit 14.0; see [docs/BROWSERS.md](docs/BROWSERS.md).
- **Reports.** Word, Excel, RTF, CSV and PDF files were read back with LibreOffice, python-docx, openpyxl and
  poppler: every cell matches, including Polish, Greek, Cyrillic, Japanese and Arabic text, emoji, `=1+1`, `00123`
  and a row taller than a page. Microsoft Office itself was not used.

Not tested: Safari on a real Mac or iPhone, and work with a screen reader by someone who relies on one.

## Licence

VisionChart is released under the [MIT License](LICENSE). The bundled third-party components
(js-yaml under MIT, the IBM Plex fonts under the SIL Open Font License 1.1) keep their own
licences; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The technique names in the ATT&CK list are those of MITRE ATT&CK® v20.2. © 2026 The MITRE Corporation. This work is
reproduced and distributed with the permission of The MITRE Corporation. The MITRE Corporation (MITRE) hereby grants you a
non-exclusive, royalty-free license to use ATT&CK® for research, development, and commercial purposes. Any copy you make for
such purposes is authorized provided that you reproduce MITRE's copyright designation and this license in any such copy.
