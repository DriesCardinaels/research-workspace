<div align="center">

<img src="static/icons/logo.svg" alt="Research Workbench logo" width="76" height="76" />

# Research Workbench

**Read. Annotate. Write. All in one local workspace.**

Review PDFs, edit LaTeX, draw Mermaid flowcharts, and manage BibTeX references side by side.<br>
Zero accounts. Zero `pip` or `npm` installs. Your files stay in folders you control.

<p>
  <a href="https://www.python.org/downloads/"><img src="https://img.shields.io/badge/Python-3.10%2B-47648b?style=flat-square&logo=python&logoColor=white" alt="Python 3.10+" /></a>
  <a href="#your-research-your-files"><img src="https://img.shields.io/badge/Architecture-Local--First-30352f?style=flat-square" alt="Local-First" /></a>
  <a href="native/macos/README.md"><img src="https://img.shields.io/badge/macOS-Native_App-52796F?style=flat-square&logo=apple&logoColor=white" alt="macOS Native App" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-PolyForm_Noncommercial-6b5b95?style=flat-square" alt="License: PolyForm Noncommercial" /></a>
</p>

**[Quick Start](#quick-start)** &nbsp;·&nbsp; **[How It Works](#how-it-works)** &nbsp;·&nbsp; **[User Guide](docs/USER_GUIDE.md)** &nbsp;·&nbsp; **[HTTP API](API.md)** &nbsp;·&nbsp; **[LLM Guide](llms.txt)** &nbsp;·&nbsp; **[Contribute](CONTRIBUTING.md)**

<br><br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/workspace-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/workspace-light.png" />
  <img src="docs/assets/workspace-light.png" alt="Research Workbench side-by-side LaTeX editor and compiled PDF preview" width="100%" />
</picture>

</div>

---

## One desk for your research

Move between a paper, its source, its diagrams, and its references without leaving the workspace. Research Workbench runs in your browser with a local Python server and bundled browser libraries.

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Review the paper</strong><br>
      Highlight passages, add comments, suggest removals or replacements, draw directly on pages, and export annotated copies while preserving the original PDF.
    </td>
    <td width="50%" valign="top">
      <strong>Write the source</strong><br>
      Edit LaTeX beside its compiled PDF with SyncTeX navigation, insert tables, compile papers or standalone files, and review source changes with revision safety.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Manage references &amp; diagrams</strong><br>
      Edit and format BibTeX, complete citations, flag duplicate keys, run optional OpenAlex metadata checks, and build Mermaid (<code>.mmd</code>) flowcharts offline with a live visual editor.
    </td>
    <td width="50%" valign="top">
      <strong>Connect files &amp; assistants</strong><br>
      Browse project folders, preview Markdown, JSON, and JPG/PNG files, and use the <a href="API.md">HTTP API</a> or <a href="llms.txt">LLM integration guide</a> to read reviews and apply supported edits from scripts or assistants.
    </td>
  </tr>
</table>

## How it works

```mermaid
flowchart LR
    subgraph Local["Your Machine (Offline Core)"]
        Files["Project Folder<br/>PDFs · LaTeX · BibTeX · Mermaid"]
        Server["Local Python Server<br/>127.0.0.1:8766"]
        UI["Browser UI or<br/>macOS Native App"]
        Files <--> Server <--> UI
    end

    subgraph Optional["Optional Integrations"]
        TeX["latexmk · pdflatex · synctex"]
        Net["OpenAlex · Remote Git"]
        API["Scripts & AI Assistants<br/>(HTTP API / llms.txt)"]
    end

    Server -.-> TeX
    Server -.-> Net
    API -.-> Server
```

## Quick start

**Python 3.10+ and a browser are enough for PDF review, text editing, and offline Mermaid diagrams.**

```sh
git clone https://github.com/DriesCardinaels/research-workspace.git
cd research-workspace
python3 research_workbench.py
```

Open **[127.0.0.1:8766](http://127.0.0.1:8766)** if the browser does not open automatically. Keep the terminal running; press `Ctrl+C` to stop the server.

> [!NOTE]
> **On macOS?** The optional [native app](native/macos/README.md) adds a **Launch Server** button when offline and a native **Stop Server** button while online (with confirmation because other Workbench windows share the server). It uses the same checkout, projects, and settings as the browser/CLI.

1. **Open a project.** Choose a folder from the Research desk.
2. **Start reviewing.** Import or open a PDF and add annotations.
3. **Save your work.** Wait for **Annotations saved**; use **Save PDF** to export an annotated copy.

<details>
<summary><strong>Optional tools and launch settings</strong></summary>

<br>

| Workflow | Requirements |
| :--- | :--- |
| LaTeX compilation and source/PDF navigation | Git, `latexmk`, `pdflatex`, and `synctex` on `PATH` |
| OpenAlex reference checks | Internet access; configure integration settings in the app |
| Remote repository synchronization | Git and credentials for the chosen remote |
| Development checks | Python and Node.js; see [test requirements](tests/README.md) |

Choose another port or start without opening the browser:

```sh
python3 research_workbench.py --port 8767 --no-browser
```

</details>

## Your research, your files

**Local folders. Editable annotations. Original PDFs preserved.**

```text
my-research-project/
├── .research-workbench/   # Project metadata & editable annotations (auto-saved)
├── versions/              # Imported PDF versions & exported annotated copies
├── diagrams/
│   └── workflow.mmd       # Offline Mermaid diagrams with saved canvas background
└── (linked LaTeX folder)  # Edited in place with revision checks; never moved
```

- **Non-destructive review:** Annotations save automatically, and PDF exports stay separate from editable review data. A suggested removal marks text rather than redacting the original PDF. Existing projects migrate their previous metadata directory automatically when opened, preserving its contents.
- **Safe source editing:** Linked LaTeX files stay in their source folder and check revisions on save to avoid silently overwriting external edits. Back up the complete project folder and any externally linked source folders.
- **Visual Mermaid editor:** Create a flowchart under **Files → New file → Mermaid (.mmd)**, then open it from the file list for side-by-side source and live offline preview. Use **Add node**, **Add arrow**, and **Add web link** to edit without writing syntax, and **Background** to switch between grid paper, white, and black (saved with the diagram). Existing `.mmd` and `.mermaid` files open in the same editor.
- **Private by default:** Local `projects/`, settings, and OpenAlex credentials are excluded from this repository. Opening a project does not publish its files; only optional metadata checks and remote Git operations use the network.

## Explore the documentation

| For users | For developers |
| :--- | :--- |
| [**User guide**](docs/USER_GUIDE.md) — workflows, shortcuts, and recovery | [**Contributing**](CONTRIBUTING.md) — setup and contribution conventions |
| [**HTTP API**](API.md) — requests, responses, and source editing | [**Architecture**](docs/ARCHITECTURE.md) — module ownership and boundaries |
| [**LLM integration**](llms.txt) — assistant capabilities and constraints | [**Extension guides**](docs/README.md) — add tools, editors, and file types |
| [**Licensing**](LICENSING.md) — use, adapt, and share | [**Tests**](tests/README.md) — regression and integration checks |

<details>
<summary><strong>Repository map and development checks</strong></summary>

<br>

| Path | Purpose |
| :--- | :--- |
| `research_workbench.py` | Application launcher |
| `research_workbench/` | Python application, domain rules, infrastructure, and HTTP transport |
| `static/` | Browser interface, editors, feature modules, and bundled libraries |
| `extensions/` | Shared file-type catalog |
| `native/macos/` | Optional native macOS desktop wrapper |
| Other root Python modules | Compatibility imports for existing scripts and integrations |
| `tests/`, `tools/`, `.github/` | Regression suites, maintenance commands, and CI |
| `docs/` | User and developer guides |
| `legacy/`, `work/` | Historical workflows and development experiments |

Run the reproducible checks:

```sh
python3 tools/check.py
```

[Migration status](docs/MIGRATION_STATUS.md) · [Repository automation](.github/AUTOMATION.md) · [Security](SECURITY.md)

</details>

## Make it yours

Inspect, fork, and adapt Research Workbench under the **[PolyForm Noncommercial License 1.0.0](LICENSE)**. Share your adaptations for permitted purposes, including noncommercial use. Commercial use requires separate permission unless an explicit license permission applies. Educational institutions and public research organizations are explicitly permitted regardless of funding.

This is source-available software with noncommercial restrictions, rather than OSI-defined open-source software. See [LICENSING.md](LICENSING.md) for the full permissions and contribution terms. Your research documents retain their own ownership and licensing; bundled components retain their [upstream licenses](static/vendor/README.md).
