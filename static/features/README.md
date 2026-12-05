# Browser feature contributions

Concrete built-in Tool definitions live beside their feature rather than inside
`toolbar.js`. [LaTeX](latex/README.md), [PDF](pdf/README.md) and
[tabs](tabs/README.md) each register through the same public Tool registry.

Add a feature directory with its implementation and README. Load core before
contributions, then load contributions before app startup mounts hosts. Register
in an existing toolbar area to avoid renderer changes. Give actions stable IDs,
labels, current capability inputs and cleanup; use the shared dispatcher for
pointer/menu/keyboard activation. Do not read another feature's private storage.

Add each new classic script to [modules.json](../modules.json) after its
dependencies and before the first consumer. For example, a DOM-independent
action shared across all three runtimes has one installation entry.

```json
{"path": "features/example/tools.js", "runtimes": ["browser", "worker", "test"]}
```

`browser` includes the script in the served application, `worker` runs it in the
headless content-action VM, and `test` loads it in shared toolbar fixtures.
Choose the runtimes that provide the capabilities the script needs. Paths are
relative to the installed static directory. The browser also loads its file-type
catalog from the built-in `/api/file-types.js` route. Each host preserves manifest order.

Review state/cards and registered tabs live in [review](review/README.md).
See the [browser extension guide](../README.md).
[Markdown](markdown/README.md) owns README authoring Tools and sanitized local previews.

[Notes](notes/README.md) owns editable `.txt` typography and Markdown formatting Tools.

[Diagrams](diagrams/README.md) owns Mermaid flowchart tools and the isolated live preview.
