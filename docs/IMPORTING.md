# Importing diagrams

**File → Open or import a file** (or dropping a file on the canvas) reads every format below and works out by
itself which one it is, from the contents and not from the name. Pasting works, too: diagrams of other tools are
read at once, and for a text that names connected things VisionChart asks whether you want a diagram of it.

Whatever the source, the result is an ordinary page:

- Every shape can be moved, edited and restyled, and connectors stay attached when a shape moves.
- Zones carry their contents. Subnets and VLANs in the file become zone data, so gateway, DNS and VLAN
  are inherited and **Reports → Check diagram** works straight away.
- The import is one undo step. A file that cannot be read changes nothing and says why.
- Cables lead around shapes and around the names below icons. Several cables between the same two shapes run side
  by side, and labels move along their cable to a free place. A place you choose yourself stays.
- **Two networks stay two.** When a homelab file or an inventory gives a VLAN number another name or subnet than the diagram on the
  screen, the import asks first and suggests a diagram of its own. Added all the same, it changes no name, subnet, title or author.
- **Nothing disappears silently.** Text without a place becomes a note beside the drawing, and everything else that
  could not be carried over is named in the message, for example “Not carried over: freehand strokes (3)”.

| Format | Files | What comes across |
|---|---|---|
| **Office** | | |
| [Visio](#visio-powerpoint-libreoffice) | `.vsdx`, `.vsdm`; Lucidchart exports it, too | pages, layers, shapes by stencil name, groups, containers, connectors, shape data, pictures |
| [PowerPoint](#visio-powerpoint-libreoffice) | `.pptx` | a page for every slide: shapes, connectors, groups, tables, pictures, theme colours |
| [LibreOffice Draw, Impress](#visio-powerpoint-libreoffice) | `.odg`, `.odp`, `.fodg` | pages, shapes, connectors, groups, tables, pictures |
| [Excel](#excel-and-word) | `.xlsx` | sheets with a name or host column as an inventory, others as tables |
| [Word](#excel-and-word) | `.docx` | read like [notes](#notes-and-loose-text) |
| **Online editors** | | |
| [draw.io](#drawio) | `.drawio`, `.xml`, `.svg` with a diagram inside | pages, layers, shapes, containers, connectors, stencils, shape data |
| [Lucidchart](#whiteboards-and-online-editors) | CSV of shape data | shapes, lines, containers, fields (the CSV has no positions) |
| [Excalidraw](#whiteboards-and-online-editors) | `.excalidraw`, copied elements | shapes, texts, frames, arrows, pictures |
| [tldraw](#whiteboards-and-online-editors) | `.tldr` | pages, shapes, notes, frames, arrows, pictures |
| [JSON Canvas](#whiteboards-and-online-editors) | `.canvas` (Obsidian) | cards, files, links, groups, edges |
| [Gliffy](#whiteboards-and-online-editors) | `.gliffy` | shapes, texts, lines |
| **Languages** | | |
| [Mermaid](#mermaid) | `.mmd`, `.mermaid`, `.md` | flowcharts, and sequence, class, state, ER, mind map, C4 and architecture charts |
| [PlantUML](#plantuml-graphviz-d2) | `.puml`, `.plantuml`, `.iuml` | deployment, component, use case, class, state, sequence, activity, network, mind map, C4 |
| [Graphviz](#plantuml-graphviz-d2) | `.dot`, `.gv` | nodes, clusters, edges, labels, styles, positions if there are any |
| [D2](#plantuml-graphviz-d2) | `.d2` | shapes, containers, connections, tables, classes, styles |
| **XML** | | |
| [GraphML](#graphml-bpmn-mind-maps) | `.graphml` (yEd and others) | nodes, nested groups, edges, positions, data |
| [BPMN](#graphml-bpmn-mind-maps) | `.bpmn` | events, tasks, gateways, pools, lanes, flows, positions |
| [Mind maps](#graphml-bpmn-mind-maps) | `.opml`, `.mm` (FreeMind), `.xmind` | the tree and its notes |
| **Graph data** | | |
| [JSON with nodes and edges](#graph-data) | `.json` | React Flow, Cytoscape.js, vis.js, D3, NetworkX, graphology, GoJS, JointJS |
| [GEXF, GML](#graph-data) | `.gexf` (Gephi), `.gml` | nodes, groups, edges, positions, colours, attributes |
| [Lists of pairs](#graph-data) | `.txt`, `.csv`, `.tsv` | one connection in every line |
| **Everything else** | | |
| [CSV inventory](#csv-inventory) | `.csv`, `.tsv`, pasted cells | assets, zones, subnets, links, owners, criticality |
| [Text topology](#text) | `.txt` | devices, addresses, zones, links |
| [Notes and loose text](#notes-and-loose-text) | `.txt`, `.md`, `.html`, `.rtf`, `.docx`, pasted text | things and how they are connected; the rest as notes |
| [Drawings made of characters](#drawings-made-of-characters) | in any text | boxes, nested boxes, lines, arrows, labels |
| [SVG drawings](#svg-drawings) | `.svg` | the embedded source, the marks of the tool, or rebuilt from the geometry |
| [Pictures](#pictures) | PNG, JPEG, WebP, GIF | the embedded source, boxes and lines, a layer to trace, or read by an AI of your choice |
| [Homelab YAML](#homelab-yaml) | `.yaml` | devices, ports, VLANs, VMs, containers, apps, storage, flows |
| [homelab-diagram](#homelab-diagram-projects) | `.homelab.json`, older `inventory.yaml` | the same, from Goblinmine's editor |
| VisionChart | `.json` | everything |

The examples below are in [`examples/`](../examples) and are imported by the test suite for every change.

## CSV inventory

```csv
Name,Type,Hostname,IP,VLAN,Zone,Subnet,Criticality,Owner,Connects to
Edge firewall,firewall,fw01,10.0.0.1,,Perimeter,10.0.0.0/24,critical,NetOps,core-sw (trunk)
core-sw,switch,core-sw,10.0.10.2,10,Core,10.0.10.0/24,high,NetOps,pve01; nas01
```

- Separators: comma, semicolon (Excel in many European locales), tab (cells pasted from a sheet) or pipe.
- Only a name or hostname column is needed. Other columns are matched by name with common synonyms:
  `Mgmt IP`, `Operating system`, `Team`, `Site`, `Uplink`, `Remarks` and so on.
- When several columns could be the type (NetBox writes `Role` and `Type`), the one whose values are understood
  best is used, and the other becomes the model.
- **Connects to** takes names, hostnames or IPs separated by `;`, each with an optional label in brackets. A device listed twice gets two
  cables. A cable listed on both of its devices is drawn once, unless the two labels differ.
  A zone name works too. Put a name that itself contains `;`, `,`, `|` or brackets in double quotes. Names that
  are not in the file are listed after the import.
- **Zone** can be a path from the outside in: `Site A 10.1.0.0/16 > Guest`. Zones with the same name and different
  subnets stay separate.
- A **Page** column splits the file into pages.
- **Export → Asset inventory** writes the same columns, so you can edit in a spreadsheet and import again.
  Cells that a spreadsheet would run as a formula are neutralised with a leading apostrophe, which the
  import removes.

[`examples/enterprise-network.csv`](../examples/enterprise-network.csv) has 51 assets in 8 zones.

![The enterprise CSV after import: WAN, perimeter, core, security, DMZ, users and servers as zones, laid out left to right](screenshots/import.png)

## Mermaid

```mermaid
flowchart TB
  user([Remote user]) -->|HTTPS 443| waf
  subgraph onprem ["On-prem · 10.10.0.0/16"]
    subgraph dmz ["DMZ · 10.10.1.0/24"]
      waf[WAF<br/>10.10.1.5] --> web1[web-01] & web2[web-02]
    end
    db[(PostgreSQL)]
  end
  web1 & web2 ==>|5432| db
```

Supported: chains (`a --> b --> c`), `&` lists, all link styles with either label form
(`-->|text|`, `-- text -->`), node shapes, nested subgraphs, `classDef`, `class`, `style`, front matter,
comments and the direction. Of the other chart types, sequence, class, state, ER, mind map, C4 and architecture
charts are read as shapes and connectors (messages of a sequence are numbered). A CIDR in a subgraph title becomes the zone's subnet and an address on the last
line of a label becomes the shape's IP. When at least half of the plain boxes name a device, they become
icons; an ordinary flowchart keeps its boxes. Charts that show numbers or dates (Gantt, pie…) are refused with a
message. In a Markdown file with charts, every chart becomes a page of its own and the text around it is ignored. Links from a
shape to itself are left out, with a note.

Longer example: [`examples/hybrid-platform.mmd`](../examples/hybrid-platform.mmd).

## Text

```text
internet -> fw01 : WAN
fw01 [firewall] 192.168.10.1
fw01 -- core-sw-1 : trunk
core-sw-1 -- core-sw-2 : MLAG
core-sw-2 -- ap-lobby -- laptops [laptop]
zone Servers 192.168.20.0/24: pve01, nas01
```

`->`, `<-` and `<->` draw arrows, `--` a plain line; links can be chained; `# ` starts a comment.
`[type]` picks an icon, otherwise the name does (`fw`, `core-sw`, `nas`, `siem`, `okta`, `proxmox`…).
An address may also stand in brackets behind the name (`user DB (10.20.5.12)`), in front of it, or between commas
(`Core switch, HP 2930F, server room, 10.0.0.2`). A sentence between such lines becomes a sticky note, unless it says which two of the
machines are connected (`web01 talks to db01 on 5432.`). A text that is mostly sentences is read as [notes](#notes-and-loose-text).
Two names that differ only in a last number or letter and are joined with `--` are placed side by side, as
redundant pairs usually are drawn. Example: [`examples/topology.txt`](../examples/topology.txt).

## draw.io

Plain and compressed files, every page and layer (hidden and locked ones stay so). Containers, and rectangles that
lie behind other shapes, become zones, so connectors stay visible on top of them; Cisco, AWS, Azure, GCP and other network stencils become the closest icon; shape properties
named `ip`, `host`, `vlan` and so on become data fields. Pictures are kept only when they are embedded in
the file: a linked picture becomes a placeholder, because VisionChart never fetches anything.

**There and back.** Export a diagram, change it in draw.io, import it again: rack devices, ports, interfaces, tags, page links
and theme colours are still there, and whatever you changed in draw.io (names, colours, places, data, bends) wins.

- Host, IP, VLAN and the other plain fields are shape properties (Edit → Edit Data in draw.io). What draw.io has no field for
  is in one more property, `visionchart`, as readable JSON. Nothing is hidden in the file, so check it there before you pass
  it on, or choose a level under **Hide before sharing**: it applies to these properties, too.
- Type and look are style keys that draw.io ignores (`vc`, `vcs`). A shape that you turn into another one in draw.io becomes that
  other shape here.
- Page links and tags use draw.io's own [link and tag attributes](https://www.drawio.com/docs/reference/file-format/), so they
  work in draw.io as well.
- Title, author and port forwards of the homelab reports are not in the file; JSON or YAML keep them.

## Visio, PowerPoint, LibreOffice

The files are ZIP archives with XML inside and are read directly, on your computer.

- **Visio:** the name of the stencil decides what a shape becomes: “Firewall” or “Router” an icon, “Decision” a
  diamond. Containers become zones, shape data become fields (IP address, host name, VLAN…) or custom fields. The old
  binary `.vsd` has to be saved as `.vsdx` first. Themes and background pages are not carried over.
- **PowerPoint:** connectors that are glued to shapes stay attached. SmartArt and charts are not carried over.
- **LibreOffice:** the flat format `.fodg` works as well.

## Excel and Word

In a workbook, every sheet with a column such as Name, Host or Device is read as an [inventory](#csv-inventory); a
title above the table does no harm. Several such sheets become a page each. A Word document is read like notes:
headings, lists, tables and sentences.

## Whiteboards and online editors

- **Excalidraw:** save as `.excalidraw`, or copy elements there and paste them here.
- **tldraw:** save or export the board as `.tldr`; the `.tldraw` files of its desktop app are not read.
  **Obsidian Canvas:** the `.canvas` file from the vault.
- **Lucidchart:** [Export](https://help.lucid.co/hc/en-us/articles/16324571257492-Export-or-print-a-Lucid-document)
  → Visio (VSDX) keeps the positions and is the better way. Export → CSV of shape data has none, so VisionChart lays
  the shapes out.
- **Miro and FigJam** export [pictures, PDF and lists](https://help.figma.com/hc/en-us/articles/4407699832855-Export-your-FigJam-board)
  only: use the [picture](#pictures) import, or a CSV.
- **Not proven yet:** Gliffy does not document its format, and Lucidchart does not document the columns of its CSV.
  These two readers were written from general knowledge and tested only with samples made for the purpose, never with a
  file from the real program. Compare the result with the original, and please report files that fail.

Freehand strokes are counted in the message, not converted.

## PlantUML, Graphviz, D2

```plantuml
@startuml
cloud "The Internet" as net
node "Server 1" as s1 {
  database "MySQL" as db
  [Web app] as app
}
net --> app : HTTPS
app -> db
@enduml
```

VisionChart reads the structure (things, nesting, connections, labels, colours, line styles) and does its own layout.
Includes, macros of other libraries and layout hints are left out; lines that are not understood become notes. The
readers for Graphviz, D2 and Mermaid were compared with the original libraries on two dozen sample charts: the same
shapes, zones and connections, apart from how a shape without a name is shown.

## Graph data

Libraries and scripts that draw graphs name the same things differently: `nodes` and `edges` or `links`, `source` and
`target` or `from` and `to`. VisionChart looks for each piece under all its names. Parents and groups become areas, other
fields become data, positions are kept if there are any. An arrow is drawn when the file says that the graph is directed.

In a **list of pairs**, every line holds two names and perhaps a label, separated by a tab, a comma or a semicolon:

```text
sw01,pc1
sw01,pc2,port 3
pc2,printer
```

At least one name has to stand on both sides. Otherwise it could just as well be a list of servers and their owners, and
it becomes a table.

## GraphML, BPMN, mind maps

Positions in the file are kept. Without them, the drawing is laid out. In GraphML, node data named `ip`, `host`, `os`
and so on become fields.

## Notes and loose text

Minutes, a mail, a list, a page copied from a wiki. For example:

```text
The internet comes in through the firewall fw01 (10.0.0.1).
fw01 is connected to core-sw via a 10G trunk.
core-sw connects to sw-a, sw-b and the NAS.
web01 talks to db01 on port 5432.
DMZ: web01, web02
VLAN 20 10.0.20.0/24: db01, backup01
- Printer hangs off sw-b
- Who owns the UPS?
```

This gives eleven shapes, two zones, seven connectors and one note (“Who owns the UPS?”).

| Written | Becomes |
|---|---|
| A is connected to / linked to / plugged into / uplinks to B | a plain line |
| A talks to / sends logs to / uses / depends on / forwards to B | an arrow, with the verb as its label if it says something |
| A pulls data from / reads from B | an arrow from B to A |
| A runs on / is hosted on / is in B; B contains A | A lies in the zone B |
| … via / over / on / using X | the label X |
| A → B, A => B, A, B -> C : label | arrows, also in chains and lists |
| VLAN 20: a, b; DMZ: a, b | a zone with these things |
| indented points | connected with the point above, or inside it when that is a place (VLAN, rack, site, room…) |
| a table with Name, IP, Connects to… or From, To | things with fields, or connections |
| name and address in one line, also `orders DB (postgres, 10.20.5.11)` | a thing with an IP address |

“the firewall fw01” and “fw01” are the same thing. The reader knows English, the arrows of any language, and a few
German, French and Spanish phrases. It follows patterns and does not understand meaning, so look the result over.

## Drawings made of characters

```text
+--------+   HTTPS   +-------+
| Client |---------->| Web   |
+--------+           +---+---+
                         |
                         v
                     +-------+
                     |  DB   |
                     +-------+
```

Box characters (`┌─┐`, `╔═╗`, `╭─╮`), nested boxes, `[A]---[B]` in one line and tables of databases (`+---+---+`)
work, too.

## Homelab YAML

The format with the most detail, and the one behind the visual reports. Small excerpt:

```yaml
visionchart: homelab/1
title: Northwind Homelab
vlans:
  - {id: 10, name: Servers, subnet: 10.20.10.0/24, gateway: 10.20.10.1, color: "#4cb8f5"}
devices:
  - id: node1
    name: node-01
    role: hypervisor
    status: running              # running | warning | down | stopped | ondemand
    ip: 10.20.10.21
    uptime: up 19 weeks
    hardware: [{part: CPU, value: N150 4C/4T}, {part: MEMORY, value: 32 GB RAM}]
    guests:
      - id: 100
        kind: CT                 # VM | CT | Docker
        name: media
        ip: 10.20.10.40
        resources: 4C / 8 GB
        exposure: public         # public | local | internal
        apps:
          - {name: jellyfin, port: 8096, category: media}
          - {name: tdarr, port: 8265, category: media, state: ondemand}
  - id: das
    name: Storage shelf
    role: nas
    pools:
      - {name: Pool, used_pct: 56, used: 31 T of 56 T, disks: [{name: disk1, role: Data, used: 4.8T, size: 11T, used_pct: 44}]}
  - {id: lights, name: Lighting, role: iot, count: 26/28, ip: 10.20.30.50 to .77}   # a group of devices: every address counts as used
links:
  - {from: sw, from_port: 3, to: node1, speed: 10G, bond: 2}                        # two cables, LACP
  - {from: ups, to: node1, medium: power}                                           # wan wifi vpn console power logical
  - {from: node1, to: das, label: USB 3.2, flow: Storage and backups, color: "#34d399"}
  - {from: media, to: das, flow: Storage and backups, dashed: true}                 # ends may be guests
callouts:
  - {title: Hardware acceleration, text: "The iGPU is shared with two containers.", host: node-01}
```

Put text that contains a comma in quotes inside `{ … }`; the import warns when a field looks cut off.
**File → Export homelab YAML** writes this format from any diagram, and exporting twice gives the same file. It starts with the
page you are looking at, its sub-pages, and the VLANs, networks and port forwards they use; *All pages* takes everything. Notes
on devices are in the file. Sticky notes, notes on cables, free texts, drawings, positions and the colours of shapes have no place in the
format: the dialog says what is left out and offers the VisionChart file instead.

Complete examples: [`examples/architecture-board.yaml`](../examples/architecture-board.yaml) (every feature)
and [`examples/homelab-example.yaml`](../examples/homelab-example.yaml) (switch ports, racks and flows).

## homelab-diagram projects

`.homelab.json` files from [Goblinmine's homelab-diagram](https://github.com/Goblinmine/homelab-diagram)
import with their devices, ports, networks, guests by zone and group, storage pools, LACP bonds, power, Wi-Fi
and tunnel links, flows and port forwards. A preview shows what will be built first. The older
`inventory.yaml` of the same project still works. Embedded icons are not taken over.

## Pictures

**File → Import from a picture**, or choose one with *Open or import a file*. The picture never leaves your computer
unless you carry it somewhere.

1. **Find boxes and lines.** Works on the pixels, without a network. Shapes, areas, connectors and arrow heads come
   across; the words cannot be read, so VisionChart shows a cut-out of every shape and you type the names. A name such
   as “fw01” turns the box into an icon. Clear drawings and screenshots work best. A photo of a whiteboard works when
   the outlines are closed. Where many lines cross, check the connections.
2. **Trace over it.** The picture becomes a faded, locked layer to draw on.
3. **Let this browser read it.** Shown only if the browser has a language model that runs on your computer and accepts
   pictures ([Prompt API](https://developer.chrome.com/docs/ai/prompt-api): Chrome 148 or later on a strong computer).
   The browser itself may download that model once. It reads words, too, and it can be wrong.
4. **An AI of your choice.** Copy a prompt (any diagram or notes, or a homelab in detail), give it to the AI together
   with the picture, and paste the answer. Mermaid, YAML, PlantUML, DOT, CSV and plain text are accepted.

After 1, the picture stays under the shapes as a faded, locked layer, so nothing in it is lost.

How well does 1 work? In simulated photos (slanted, blurred, badly lit, grainy, drawn with a shaking pen), 72 pictures that
were not used for tuning, it found all 432 boxes and 97 % of the lines, with 9 wrong lines. Real photos have not been
measured. Boxes have to be closed or nearly closed, and lines that cross or touch are the most likely mistakes.

A **PNG that carries its source** needs none of this: draw.io (“Include a copy of my diagram”), Excalidraw (with the scene embedded)
and PlantUML can put the diagram itself into the picture, and VisionChart opens that. **PDF** files cannot be read; export
SVG or take a screenshot.

## SVG drawings

An SVG is not a picture to VisionChart. In this order:

1. **The source inside the file:** draw.io, Excalidraw and PlantUML can embed it.
2. **The marks of the tool:** Graphviz, D2, PlantUML and Mermaid write which part is a shape, an area or a connector, and
   what a connector joins.
3. **The geometry:** rectangles, circles, paths, lines and texts are put together again as shapes, labels, areas and
   connectors. That works for any tool, also for hand-drawn styles, and it can be wrong where things overlap: a label that
   lies on another shape, or two lines on top of each other.

Tested with files these programs wrote themselves: Graphviz, D2 (also its hand-drawn style), Mermaid, PlantUML (2020 and
2026) and Excalidraw, six charts each. Sequence diagrams are recognised, too.
