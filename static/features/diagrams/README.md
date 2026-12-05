# Mermaid diagrams

The file-type catalog registers editable `.mmd` and `.mermaid` files with the
shared text workspace. `diagram.js` contributes the authoring toolbar and previews.
Toolbar edits go through the session's native undo and revision-checked save path.
The background lives in a `%% workbench-background:` comment in the source.

`renderer.html` loads the locally bundled Mermaid engine and DOMPurify inside an
opaque-origin sandbox. The HTTP server permits same-origin framing for this page.
The frame accepts diagram source from its parent, renders serially, retains the
last valid preview on errors, and allows HTTP(S) node links to open separately.
The preview supports standalone Mermaid files. The authoring controls generate
flowchart syntax, and Gantt rendering is unavailable in the bundled release.

Run [the diagram toolbar regression](../../../tests/test_diagram.mjs) and
[the project entry tests](../../../tests/test_project_entries.py) for source
editing, undo, background persistence, and stale-write protection.
