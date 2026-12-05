# Tab Tool contributions

`tools.js` contributes close/close-others/close-right/close-saved/close-unpinned/
close-all and pin actions to `workspace.tabs`. `TabCloseTool` remains an exported
base in the core for compatibility; concrete tab actions are owned here.

Add a closing policy by extending `EditorTools.TabCloseTool`, setting a label and
`select(owner, key)` operation, then registering the class. Use only public tab
operations: `getOpenTabs`, `isTabPinned`, `isTabSaved`, `closeTabs` and
`setTabPinned`. `closeTabs` owns unsaved-buffer confirmation, save failure and
batch behavior; an action must not remove tabs or buffers itself.

Register a reusable file action in `workspace.files` to show it in tab menus
and the project explorer. Keep tab-only actions in `workspace.tabs`. Use
`context.target` for the opaque `key`, project ID, `sourceDocument`, `file` in
the editor's source root, and `relativePath` in the current surface's root.
Explorer targets also carry the managed `document` ID when applicable. `scope`
is `linked`, `standalone`, `project`, or `folder`. `fileType` is the catalog ID.
`capabilities` combines file-type flags with the operations that the host offers.
The dispatcher skips stale tab actions when a file closes or reopens. The
explorer skips actions from detached rows and stale projects. Disk mutations
use the explorer's existing save and authorization boundaries.

Use `target.key` when calling tab operations and protect pinned tabs unless an
explicit action declares otherwise. The workspace tab and project workspace tests
cover target identity, failed-save preservation, cancellation, pin state and
menu dismissal.
