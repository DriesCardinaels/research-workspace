# Source and LaTeX Tool contributions

`tools.js` creates the review toggles, Recompile split button, formatting strip,
source comment button and bibliography reference check. The workspace mounts
their toolbars in the footer and pane headers. Contributions own their DOM,
availability, overflow and cleanup. Workspace operations own builds, comments
and editing. CodeMirror uses the registered Recompile and Comment actions.

To add a source action, use `EditorTools.registry.contribute` in the relevant
`workspace.source`, `workspace.build`, `latex.tools` or `bibtex.tools` area.
Use the narrow editor/session capability when available; add a public semantic
owner operation when the action needs a workspace capability. Custom controls
extend `Tool` and supply refresh and disposal where needed. Register before
mounting.

The `latex.compile-tab` command is registered in `workspace.files` and is used
by the explorer, tab menus, and the linked Recompile dropdown. It uses the
target's `compile` capability. Linked files build an isolated file preview.
Standalone files resolve and build their document root. The explorer uses the
matching open workspace or opens the file through the normal save guards.

`source-formatting.js`, `latex-table.js` and source build/session code remain at
existing paths during migration. A directory move is not a prerequisite to an
independent contribution. Run `test_toolbars.mjs`, `test_toolbar_icons.mjs`,
`test_latex_table.mjs`, `test_compile_menu.mjs` and the relevant source tests.
