# Files written by other programs

The same two small charts (`zones`, `words`), and a few other chart types, each saved by the program itself and not
written by hand. `formats.test.js` opens all of them and compares names, areas, connectors and labels with
`expected.json`.

| Files | Written by |
|---|---|
| `*--graphviz.svg` | Graphviz `dot`, from Ubuntu 24.04 |
| `*--d2.svg`, `*--d2-sketch.svg` | D2 0.10.1, plain and hand-drawn style |
| `*--mermaid-html.svg`, `*--mermaid-text.svg`, `types--mermaid-*` | Mermaid 11, with HTML and with text labels |
| `*--plantuml-new.*`, `types--plantuml-*` | PlantUML 1.2026.9 |
| `*--plantuml-old.svg` | PlantUML 1.2020.02 |
| `*--excalidraw*` | Excalidraw 0.18.1; `scene` has the drawing embedded, `plain` only the picture |
| `*--tldraw.tldr` | tldraw 5.7.0 |
| `*--networkx.*` | NetworkX 3.7 |
| `*--graphology.*`, `*--cytoscape.json`, `*--jointjs.json`, `*--gojs.json` | the libraries of these names |
| `*--moddle.bpmn` | bpmn-moddle, the library behind bpmn.io |
| `*--reactflow.json`, `*--vis.json` | written by hand after the documentation: these libraries have no file format of their own |
