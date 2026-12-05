# AI use log

## 2026-11-15 — Native macOS startup and recovery

Codex using GPT-6.1 Sol implemented an optional Swift AppKit/WKWebView host,
native-only Python startup/readiness coordination, a read-only HTTP health identity,
local bundle tooling, method contracts, documentation and regression tests.
The task was requested by the author to recover from an unavailable local backend
without leaving the app or changing the online editor and CLI.

Implementation choices included shared startup locking, bounded health/startup,
reuse of healthy servers, cleanup restricted to owned unready children and retention
of loaded browser state during outages. The host preserves the page's unload guard,
dialogs, file inputs and staged download replacement. It does not expose process
launch through HTTP or JavaScript. Browser preferences remain in separate WebKit
storage rather than transferring from Safari's Add-to-Dock wrapper.

Validation used synthetic temporary settings/projects and local child processes.
Seven focused socket-free HTTP/recovery tests and three explicit loopback/process
tests passed (concurrent startup/reuse, total health deadline and SIGTERM child
cleanup). The complete runner passed 197 Python tests, 44 JavaScript scripts,
39 documentation checks and architecture/vendor checks. The Swift app compiled
and an ad-hoc signed source-checkout bundle was built.

A separate AI agent ran a temporary harness against the actual native host code
on a disposable port. Eight stages passed: offline button, real startup/online
editor, server loss preserving the page, recovery preserving the page, explicit
reload, dirty-unload modal cancellation, actual WebKit blob export and atomic
replacement on repeat export to the same filename. The export test injected only
a temporary destination through the constructor's narrow picker capability; it
used the actual WebKit download and publication path. The default save dialog
was not validated through reliable native UI automation. Offline/online snapshots
were inspected. A fresh AI review checked compatibility and failure behavior.
This review and native harness are AI-only, not independent human validation.
The coordinating Codex session installed the verified bundle at
`~/Applications/Research Workbench.app`, preserving the previous wrapper as
`Research Workbench (Safari backup 2026-11-15).app`. The installed bundle matched
the signed build byte-for-byte and retained the original icon. No research files
or backend settings were migrated. Local smoke artifacts and the complete check
log are retained under ignored `work/verification/native-recovery-2026-11-15/`.

## 2026-11-15 — Explicit shared-server shutdown

At the author's request, Codex using GPT-6.1 Sol added the native Stop Server
button/menu, one shared-impact confirmation with an unsaved-work warning, bounded
authenticated shutdown/status transport and application-owned lifecycle coordination.
The counted HTTP host retains its listener while accepted saves/builds and application
cleanup finish, then releases the port. Idle request IO has a 10-second bound;
computation is allowed to finish. Native success requires definite connection
refusal, and loaded page state is retained through stop/restart. No PID killing,
HTTP startup route or JS launch bridge was added.

Six focused socket-free shutdown tests passed. The final runner passed 203 Python
tests, 44 JavaScript scripts and 39 documentation checks, plus architecture/vendor
checks. Five dedicated loopback/process tests passed, including blocked mutation
and cleanup gates retaining the port, and idle-client drain. The updated Swift
host compiled and a signed bundle with the existing icon was built.

A separate AI agent exercised the actual title-bar action through six successful
checks: disabled offline, enabled online, dirty warning/cancel retaining the running
server, confirmed repeated-click stop preserving page state, Launch restart keeping
the page and explicit Reload reconnecting. The online title-bar snapshot was
inspected. Artifacts are retained under `work/verification/native-shutdown-2026-11-15/`.
A fresh AI review checked authorization, draining, idle clients, failure reporting
and delayed native callback races; no remaining findings were reported after fixes.
These reviews and smoke checks are AI-only, not human validation.

The updated native app was installed with the previous bundle retained as
`Research Workbench (before Stop Server).app`. The installed bundle was checked
byte-for-byte against the signed build. A read-only live check found that the
already-running backend predates the shutdown routes. Its one-time activation
restart was deferred until the author confirmed that editing/build work was saved.
No live process was signaled during installation.

## 2026-11-16 — Approved activation restart

After the author confirmed that work was saved and requested the restart, Codex
rechecked the listener's exact launcher command and process start time. The old
server received SIGINT, exited normally and released port 8766. The installed
app's configured Python and normal recovery launcher started the current backend.
Both `/api/health` and `/api/server/status` returned HTTP 200 with Workbench identity
and ready state. Session credentials were not printed. No source or research data
was changed by the restart. This verifies live shutdown capability discovery;
the new shutdown endpoint was not invoked against the restarted production server.

## 2026-11-19 — Editor spelling detection

At the author's request, Codex using GPT-6 and a GPT-6.1 Sol worker added local
spelling underlines to the LaTeX, Markdown and plain-text editors. The sidebar
saves the selected dictionary in browser storage. Codex bundled nspell and
pinned US English, UK English and Dutch Hunspell dictionaries with their licenses.
The default is US English. The feature loads dictionary assets as needed and
decorates the existing editor buffers without editing them.

AI-only verification used a disposable project in the built-in browser. It
covered language switching, persistence after reload, Off, LaTeX and plain-text
underlines, Markdown inline code, live edits and undo. The Python suite passed
222 tests and the JavaScript suite passed 50 scripts, including a focused
spelling test with real dictionaries, editor swaps and delayed loads. Documentation,
architecture and vendor inventory checks passed.

## 2026-11-19 — Right-click spelling suggestions

Codex using GPT-6 and a GPT-6.1 Sol worker added a context menu that uses the
active nspell dictionary. Selecting a suggestion replaces the marked range in
one editor undo step. The menu also opens from the keyboard.

AI-only verification in a disposable browser project covered Markdown
replacement and undo, Dutch suggestions, keyboard dismissal and replacing one
of two identical LaTeX typos without changing its surrounding formatting.

## 2026-11-19 — Personal spelling dictionary

Codex using GPT-6 and a GPT-6.1 Sol worker added an **Add to dictionary** action
to the spelling menu. Accepted words are saved locally per language and applied
across open tabs. The action updates spelling marks without editing the source.

AI-only verification in a disposable browser project covered the menu with and
without suggestions, repeated words, reload, language isolation, cross-tab
updates and the editor's clean state. The spelling test also covers concurrent
additions and unavailable or malformed storage.

## 2026-11-19 — Managing personal spelling dictionaries

Codex using GPT-6 and a GPT-6.1 Sol worker added **Manage dictionaries** below
**Spelling**. The dialog lists saved words by language and removes individual
words from the selected dictionary without altering the active spelling language.

AI-only browser verification in a disposable project covered the language lists,
removal from an inactive dictionary, an underline returning in another tab,
persistence after reload and opening the manager with spell-checking off.

## 2026-11-19 — Categorized Settings

Codex using GPT-6, a GPT-6.1 Sol implementation worker and a separate Codex
research worker reviewed public first-party documentation across 31 product
and provider websites. The evidence is recorded in
[`settings-research.md`](../work/mockups/settings-research.md). The review did
not assess signed-in workflows or measure usability.

Codex built an interactive mockup with sample data and grouped the production
settings into Appearance, Writing and Integrations. Writing embeds the
existing per-language dictionary and keeps its browsing language separate from
the spell-check preference. OpenAlex credential storage and save actions use the
existing integration. The sidebar retains the language shortcut.

AI-only verification in the built-in browser covered mockup interactions and
the production settings in a disposable project, including adding a word in
the editor and removing it in Settings. No live credentials were changed.

## 2026-11-19 — Settings content refinement

Codex using GPT-6 and a GPT-6.1 Terra worker revised the settings content using
the author's screenshot and feedback. The sidebar spelling selector moved
into **Settings → Writing**. Related controls share a section with aligned
fields, and the OpenAlex field, status, help link and actions are grouped
together. The interactive mockup uses sample data and the same layout.

## 2026-11-19 — Visual theme choices

Codex using GPT-6 and a GPT-6.1 Sol worker moved Settings tabs above their
contents and introduced selectable miniature editor previews. The Light and Dark
previews use each mode's saved palette. The System preview shows both, and the
selected mode follows device appearance. Appearance, Writing and Integrations
share control spacing and section styling. The existing preference keys remain
in use.

AI-only verification in a disposable browser project covered immediate mode
changes, separate palette previews, reload persistence, keyboard selection
and all three tabs at a narrow window width.

## 2026-11-19 — Color scheme preview

Codex using GPT-6 and a GPT-6.1 Terra worker refined the miniature Workbench
windows in Appearance and added swatches for the active palette. The cards and
swatches reuse the Workbench palette definitions. AI-only browser verification
compared the rendered swatches for One Dark, Dracula and Nord Light.

## 2026-11-19 — Clickable color scheme cards

Codex using GPT-6 and a GPT-6.1 Sol worker replaced the color scheme menu with
visual choices for each scheme in the active mode. Each preview renders the
Workbench palette on a small source sample. Selection reuses immediate
application and the existing browser preference. AI-only browser verification
covered keyboard selection, both palette sets and persistence after reload.

## 2026-11-19 — Restoring the Settings layout

Codex using GPT-6 and a GPT-6.1 Terra worker restored the left navigation and
bordered sections from the approved mockup. Narrow windows place navigation
above the content. Theme and color scheme previews continue to use the existing
immediate preference controls.

At the author's request, Codex GPT-6 removed the standalone interactive
mockup and its README link. The provider survey remains available.

## 2026-11-20 — Spelling suggestion clicks

Codex using GPT-6 and a GPT-6.1 Sol worker fixed premature dismissal of the
spelling menu. A controller test reproduced a click being lost after a
viewport refresh, and a disposable browser project reproduced dismissal when
scrolling within a long suggestion list. The fix keeps a valid suggestion
available until selection or dismissal and retains the existing source guards.
AI-only browser checks covered a click after scrolling, single-step undo,
Markdown pointer selection and LaTeX keyboard selection.

## 2026-11-19 — Inline images in plain-text notes

At the author's request, Codex using GPT-6 and a GPT-6.1 Sol worker added
inline rendering of local Markdown image references in formatted `.txt` notes.
Relative paths resolve from the note's folder through the existing image route,
including notes in linked source folders. The formatted view displays missing
images as text and stores the original Markdown reference.

AI-only verification in the built-in browser used a disposable Workbench
project with a generated PNG. It checked actual image loading, sizing in a
narrow note pane, missing files, literal code and the Raw Markdown toggle.
Automated checks exercised image token offsets, buffer and history preservation,
widget reuse, path handling and cleanup on file and mode changes.
The browser regression fixture passed in the built-in browser. The standard
runner passed 222 Python tests and 52 JavaScript scripts, plus documentation,
architecture and bundled dependency checks.

## 2026-11-19 — Insert image picker for plain-text notes

At the author's request, Codex using GPT-6 and a GPT-6.1 Sol worker added an
Insert image toolbar action and its HTTP counterpart. The picker lists
supported images in the current note's source root and inserts a relative
Markdown reference at the cursor or after selected text.

AI-only built-in browser verification used a disposable project. It covered
a filename with spaces, parentheses and a number sign, an image in a sibling
folder, formatted rendering, Raw Markdown, Cancel and native undo. The
browser regression fixture also checked filtering and linked source roots.
The standard runner passed 224 Python tests and 52 JavaScript scripts, plus
documentation, architecture and bundled dependency checks.

## 2026-11-19 — Paste images into plain-text notes

At the author's request, Codex using GPT-6 and a GPT-6.1 Sol worker added
clipboard image paste to Workbench's plain-text notes. Pasted images are
published without overwriting files in a single project-root `images/`
directory. Workbench inserts an image reference in the original note buffer
at the captured cursor. The user saves the note through the regular editor.

AI-only verification in the built-in browser used a generated PNG and two
disposable notes. It covered Cmd+V, cursor placement in a nested note, exact
image bytes in the project-root directory, viewing the saved note after
reloading, ordinary text paste and one-step undo. Automated checks also
covered linked source roots, repeated pastes, unsafe or invalid inputs and
file changes during upload.
The standard runner passed 226 Python tests and 52 JavaScript scripts, plus
documentation, architecture and bundled dependency checks.

## 2026-11-23 — Engineering audit tracker

Codex (GPT-6) recorded the architecture and extensibility findings as an
engineering checklist, including the public function contract standard. This
documentation change did not modify runtime behavior.

## 2026-11-24 — Book PDF preview compatibility

Codex (GPT-6) reproduced the preview error using a file-type catalog from
before the PDF pairing flag was added. The browser now supplies the original
plain-text note default when that flag is absent. A regression fixture covers
restoring a book source link and preserving explicit opt-outs.
