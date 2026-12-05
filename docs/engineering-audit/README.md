# Engineering audit tracker

This backlog records the 2026-11-23 SOLID, GRASP, and extensibility audit of Research Workbench. Check an item only after its acceptance checks pass. Record the commit and test evidence beside the item when closing it. The checklist records proposed work.

The design goal is one definition per action. Toolbars, tab menus, the explorer, keyboard shortcuts, and the HTTP API should reuse that definition wherever it applies. The host supplies the exact target and its capabilities. Existing services retain ownership of persistence, permissions, builds, and recovery. See the [architecture map](../ARCHITECTURE.md) for module ownership.

## Priority 1 — Protect work and command targets

- [x] **01. Protect staged Git content during version promotion.** Promotion checks affected index entries before building and again under Git's index lock before publication. If PDF import fails, rollback preserves newer staging and restores entries that still match the promoted commit. Tests cover same-file staging, staging during the build, unrelated staged blobs, exact-commit builds, and failed import. They check HEAD, staged blobs, working files, and version history. Commit pending. [Draft promotion](../../research_workbench/application/drafts.py) · [Draft tests](../../tests/test_drafts.py)
- [x] **02. Give tab actions the exact target and its capabilities.** Contributions receive the clicked tab's identity, resolved file type, and capabilities. The shared action dispatcher skips targets that closed before invocation, including paths reopened in a new tab. Tests cover inactive tabs, duplicate paths in distinct roots, pin protection, tab order, adjacent selection, and dirty-buffer confirmation. Commit pending. [Shared tab actions](../../static/features/tabs/tools.js) · [Source tab tests](../../tests/test_workspace_tabs.mjs) · [Text tab tests](../../tests/test_project_workspace.mjs)
- [x] **03. Register LaTeX Compile once.** Linked `.tex` tabs offer **Compile file preview**, which uses the existing isolated preview build for self-contained LaTeX documents. Standalone `.tex` tabs offer **Compile document**, which resolves the root from the clicked file and publishes the PDF without transitioning into Git review. The linked Recompile dropdown invokes the same registered command. The action is hidden for `.bib` and other unsupported files. Tests cover exact targets, save-before-build, previous PDF retention on failure, and unchanged selection and pins. `tools/check.py` passed 233 Python tests and 53 JavaScript test scripts. Commit pending. [LaTeX contribution](../../static/features/latex/tools.js) · [Workspace builds](../../static/workspace.js) · [Standalone root resolution](../../research_workbench/application/standalone.py)
- [x] **04. Skip hidden tab actions during keyboard navigation.** Initial focus, arrow keys, Home, and End use only visible, enabled actions. Arrow keys wrap between the first and last eligible actions. Escape closes the menu and restores prior focus. The workspace tab regression test covers hidden actions, disabled actions, and focus restoration. Documentation, architecture, and 53 JavaScript test scripts passed. Commit pending. [Tab menu keyboard handling](../../static/features/tabs/tools.js) · [Workspace tab tests](../../tests/test_workspace_tabs.mjs)
- [x] **05. Let file providers opt into project PDF pairing.** The file-type catalog controls automatic pairing, sidebar routing, and reuse of the open PDF pane. `.txt` notes opt in. Mermaid and Markdown render their own previews, and PDFs opened from those files use the regular viewer. Tests cover note → Mermaid → Markdown → note, sidebar and workspace file selection, note-to-note viewer reuse, per-file layout, unsaved text, and native undo history. `tools/check.py` passed 233 Python tests and 53 JavaScript test scripts. Commit pending. [File-type catalog](../../extensions/filetypes.json) · [Text workspace](../../static/text-editor.js) · [Workspace tests](../../tests/test_project_workspace.mjs)

## Priority 2 — Use one definition across surfaces

- [x] **06. Derive snapshot action eligibility from the file-type catalog.** Discovery and execution use the same editable extensions for `text.save`, `text.undo`, and `text.redo`. Tests cover both Mermaid extensions without Node.js, catalog extensions, image rejection, stale revisions, and linked LaTeX review attribution. `tools/check.py` passed 234 Python tests and 53 JavaScript test scripts. Commit pending. [Source actions](../../research_workbench/application/source_actions.py) · [File-type catalog](../../extensions/filetypes.json)
- [x] **07. Give reusable content actions one execution contract.** Installed tools declare their identity, file types, input fields, and reusable operations together. The worker reads those registrations for source and note API discovery and execution. Hosts own presentation and authorized resource lookup. Built-in note actions retain their Python fallback when the worker is unavailable. A single fixture registration passed browser/HTTP output parity, invalid-option, dry-run, Unicode, and revision-conflict checks. Pinning and zoom remain browser-local. `tools/check.py` passed 235 Python tests and 53 JavaScript test scripts. Commit pending. [Tool contracts](../../static/toolbar.js) · [Headless worker](../../research_workbench/infrastructure/processes/source_tools.mjs) · [Notes API](../../research_workbench/application/note_files.py)
- [x] **08. Let the explorer consume contributed file actions.** The explorer and tab menus use the same file action target and registered commands for Compile and Copy Relative Path. Folder actions stay scoped to folders. Tests cover linked files with the same relative path in different roots, standalone compilation, bibliography exclusion, stale rows, and save guards before disk mutations. `tools/check.py` passed 235 Python tests and 53 JavaScript test scripts. Commit pending. [Explorer](../../static/explorer.js) · [Application guards](../../static/app.js) · [Explorer tests](../../tests/test_explorer.mjs)
- [x] **09. Put PDF shortcuts on action definitions.** The PDF viewer dispatches annotation, history, and zoom shortcuts through the controls mounted by the action registry. Tests verify button and shortcut parity, key aliases, typing and focus guards, disabled history, read-only zoom, and cleanup. `tools/check.py` passed 235 Python tests and 53 JavaScript test scripts. Commit pending. [PDF tools](../../static/features/pdf/tools.js) · [Toolbar tests](../../tests/test_toolbars.mjs)
- [x] **10. Let LaTeX controls register without adding fields to `Workspace`.** Contributions create and manage review, compile, formatting, comment, and reference controls. The workspace supplies pane placement and editor operations. Tests mount an additional action without a workspace field and exercise availability across source, split, and PDF layouts, formatting and compile overflow, keyboard dispatch, and cleanup. `tools/check.py` passed 235 Python tests and 53 JavaScript test scripts. Commit pending. [LaTeX tools](../../static/features/latex/tools.js) · [Toolbar tests](../../tests/test_toolbars.mjs) · [Compile menu tests](../../tests/test_compile_menu.mjs)
- [x] **11. Give new features one trusted installation entry.** The browser shell, content-action worker, and shared test fixtures load scripts in declared order from the [installation manifest](../../static/modules.json). A fixture installed with one entry registers after the toolbar and performs the same edit in all three runtimes. The browser and worker reject a fixture script linked outside the installation. `tools/check.py` passed 235 Python tests and 53 JavaScript test scripts. Commit pending. [Installation guide](../../static/features/README.md) · [Regression test](../../tests/test_api_source_actions.py)

## Priority 3 — Extend other surfaces where needed

- [ ] **12. Add a contribution point for review-card actions.** Review panels already accept registered tabs. Let card actions register independently and test exact comment or change targeting and resolved, archived, and inactive states. [Review panels](../../static/features/review/panel.js) · [Review cards](../../static/features/review/cards.js)
- [ ] **13. Declare build commands with explicit targets and capabilities.** Reuse a build command across applicable entry points while keeping transport authorization and build publication in their existing owners. Test exact targets, busy state, retries, and failed-build recovery. [Build workflows](../../research_workbench/application/draft_operations.py) · [Archive export contribution](../../static/source-export.js)
- [ ] **14. Let features register Settings sections.** Replace fixed category and panel positions with registered sections. Check keyboard navigation, draft retention, failure isolation, and cleanup. Bibliography diagnostics already have a provider registry. Remote integrations have separate transport and Settings wiring. Keep native macOS menu commands in their host unless a concrete command needs reuse. [Settings](../../static/settings.js) · [Bibliography providers](../../static/features/bibliography/providers.js) · [Native menus](../../native/macos/main.swift)
- [ ] **15. Add live toolbar membership if runtime customization is required.** Mounted toolbars refresh visibility and enabled state, while new registrations appear on the next mount. If live registration becomes a requirement, test focus, shortcut cleanup, removal, and preservation of open buffers. [Toolbar registry](../../static/toolbar.js)

## Public function contracts

- [ ] **16. Document public functions and methods with Design by Contract.** Start with tab and file actions, tool registration, builds, and saves. Put a one-line summary directly above the function, followed by a Javadoc-style contract in JavaScript or equivalent tags in the Python docstring. Check each contract against actual callers, tests, and failure paths. A caller should be able to use the function correctly from its contract alone.

| Tag | What to document |
| --- | --- |
| `@param` | The meaning, type, and any relevant bounds of each input. |
| `@pre` | What the caller must establish before calling, such as an open tab or a held lock. |
| `@post` | Observable state after success, including important state that stays the same. |
| `@returns` | The result and its meaning, including `void` or `None` when there is no result. |
| `@throws` | The exceptions or Promise rejections callers can observe, what triggers them, and any failure guarantees. |

```js
/**
 * Set an open tab's pin state.
 * @param {string} key Stable key of the target tab.
 * @param {boolean} pinned Whether the tab is protected from normal closing.
 * @pre The target tab is open in this workspace.
 * @post The target tab's pin state equals pinned. Tab order and selection are unchanged.
 * @returns {void}
 * @throws {Error} The target tab is closed.
 */
```

The precondition tells callers what they must establish. The postcondition gives callers and tests a precise guarantee. A caller can verify that the tab's pin state equals `pinned` and that the selection is unchanged.

## Baseline and verification

- Adding a browser-only tool to an existing area in a loaded module already takes one registration. An ordinary Markdown edit in an existing module also reaches the headless worker when it fits the current defaults. A new suffix using an existing editor and save model takes one file-type catalog entry.
- The audit's full `PYTHONDONTWRITEBYTECODE=1 python3 tools/check.py` run passed documentation, architecture, and vendor checks, 228 Python tests, and 53 JavaScript test scripts. The focused toolbar run passed seven JavaScript scripts and 25 Python tests. `git diff --check` passed.
- Disposable probes covered staged-content replacement, preview takeover, API catalog mismatch, late toolbar registration, Markdown worker discovery, inactive tab targeting, hidden keyboard candidates, and standalone compile routing.
- Live browser focus and layout, macOS behavior, real-socket integration, live OpenAlex calls, and the proposed refactors remain unverified.
