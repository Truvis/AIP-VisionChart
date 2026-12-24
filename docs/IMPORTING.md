# Importing diagrams

**File → Open file** (or dropping a file on the canvas) reads every format below and works out by
itself which one it is. **File → Import…** has dialogs for text, CSV, homelab files and pictures.

Whatever the source, the result is an ordinary page:

- Every shape can be moved, edited and restyled, and connectors stay attached when a shape moves.
- Zones carry their contents. Subnets and VLANs in the file become zone data, so gateway, DNS and VLAN
  are inherited and **Reports → Check diagram** works straight away.
- The import is one undo step. A file that cannot be read changes nothing and says why.
- Lines, links or fields that were not understood are reported, not dropped silently.

| Format | Files | What comes across |
|---|---|---|
| [CSV inventory](#csv-inventory) | `.csv`, `.tsv`, pasted cells | assets, zones, subnets, links, owners, criticality |
| [Mermaid flowchart](#mermaid) | `.mmd`, `.mermaid`, `.md` | shapes, nested subgraphs, link styles and labels, classes |
| [Text topology](#text) | `.txt` | devices, addresses, zones, links |
| [draw.io](#drawio) | `.drawio`, `.xml`, `.svg` with a diagram inside | pages, layers, shapes, containers, connectors, stencils, shape data |
| [Homelab YAML](#homelab-yaml) | `.yaml` | devices, ports, VLANs, VMs, containers, apps, storage, flows |
| [homelab-diagram](#homelab-diagram-projects) | `.homelab.json`, older `inventory.yaml` | the same, from Goblinmine's editor |
| [A picture](#a-picture) | PNG, JPEG, WebP | as a layer to trace, or as YAML through an AI of your choice |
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
- **Connects to** takes names, hostnames or IPs separated by `;`, each with an optional label in brackets.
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
comments and the direction. A CIDR in a subgraph title becomes the zone's subnet and an address on the last
line of a label becomes the shape's IP. When at least half of the plain boxes name a device, they become
icons; an ordinary flowchart keeps its boxes. Other Mermaid diagram types are refused with a message.
In a Markdown file every flowchart becomes a page of its own and the text around it is ignored. Links from a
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
Two names that differ only in a last number or letter and are joined with `--` are placed side by side, as
redundant pairs usually are drawn. Example: [`examples/topology.txt`](../examples/topology.txt).

## draw.io

Plain and compressed files, every page and layer (hidden and locked ones stay so). Containers, and rectangles that
lie behind other shapes, become zones, so connectors stay visible on top of them; Cisco, AWS, Azure, GCP and other network stencils become the closest icon; shape properties
named `ip`, `host`, `vlan` and so on become data fields. Pictures are kept only when they are embedded in
the file: a linked picture becomes a placeholder, because VisionChart never fetches anything.

The export goes the other way: host data is written as shape properties (Edit → Edit Data in draw.io), and
icons come back as icons when the file is imported again. Visio files cannot be read directly; open them in
draw.io and save as `.drawio`.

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
  - {id: lights, name: Lighting, role: iot, count: 26/28, ip: 10.20.30.50 to .77}   # a group of devices
links:
  - {from: sw, from_port: 3, to: node1, speed: 10G, bond: 2}                        # two cables, LACP
  - {from: ups, to: node1, medium: power}                                           # wan wifi vpn console power logical
  - {from: node1, to: das, label: USB 3.2, flow: Storage and backups, color: "#34d399"}
  - {from: media, to: das, flow: Storage and backups, dashed: true}                 # ends may be guests
callouts:
  - {title: Hardware acceleration, text: "The iGPU is shared with two containers.", host: node-01}
```

Put text that contains a comma in quotes inside `{ … }`; the import warns when a field looks cut off.
**File → Export homelab YAML** writes this format from any diagram, and exporting twice gives the same file.

Complete examples: [`examples/architecture-board.yaml`](../examples/architecture-board.yaml) (every feature)
and [`examples/homelab-example.yaml`](../examples/homelab-example.yaml) (switch ports, racks and flows).

## homelab-diagram projects

`.homelab.json` files from [Goblinmine's homelab-diagram](https://github.com/Goblinmine/homelab-diagram)
import with their devices, ports, networks, guests by zone and group, storage pools, LACP bonds, power, Wi-Fi
and tunnel links, flows and port forwards. A preview shows what will be built first. The older
`inventory.yaml` of the same project still works. Embedded icons are not taken over.

## A picture

**File → Import from an image** offers two ways, because an offline page cannot read a picture by itself:

1. **Trace it.** The picture goes on a locked, faded layer and you draw on top.
2. **Have an AI transcribe it.** Copy the prompt from the dialog, give it to any AI together with the
   picture, and paste the YAML it returns. The prompt describes the full homelab YAML, including nested
   guests, app states, disks and coloured flows. VisionChart sends nothing itself: you decide where the
   picture goes. Check the result against the picture, since a transcription can contain mistakes.
