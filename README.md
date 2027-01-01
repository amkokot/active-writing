# Active Writing

A local LaTeX editor with a research notebook beside it. Work through a section,
review comments beside successive drafts, and save experiments close to the text
they explain. Ordinary `.tex` files stay usable in Overleaf and other editors.

This is an early, Windows-first release. Back up work you care about. The included
walkthrough is a disposable example, not a research project.

Comments can optionally travel with a paper's GitHub repository. Enable **Share
Aw comments** when creating the repository, or use **Comments → Share comments**
later. See [comment sharing](docs/COMMENT_SHARING.md) for the controls and offline
agent commands. It is off by default.

**Optional [Research inbox](docs/RESEARCH_INBOX.md)** · Open the envelope to see
new manuscript revisions and notes from people. Choose **Watch a repository** to see
pushes without adding anything to the repository. Collaborators using another editor
can run just the inbox with Node 24 and GitHub CLI via `node scripts/awInbox.ts`.
Agent coordination stays separate. Nothing connects until you opt in.

Compare drafts, comment on selected PDF text with Ctrl+M, and keep source,
PDF and comments visible together. The [walkthrough](docs/GETTING_STARTED.md)
covers comparison baselines, shortcuts, notebook views and PDF appearance.

## Install

**Using Codex or Claude Code?** Point it at this repository and say:

> Set up Active Writing for me. Read AGENTS.md and docs/ASSISTANT_SETUP.md, ask
> which optional features I want, and install and verify only those choices.

The assistant can handle setup without an interactive terminal. Claude's
`CLAUDE.md` points to the same instructions. A chat without terminal/folder access
can guide setup but cannot carry out the installation.

Download this repository with **Code → Download ZIP**, extract it into a permanent
folder, and install [Node.js 24 or newer](https://nodejs.org/en/download) if needed. On Windows, double-click
**Set up Aw.cmd**. It checks the files, asks before installing the locked npm
dependencies, builds Aw and offers a desktop shortcut. Use **Start Aw.cmd** or the
shortcut afterward; it starts the local service for you.

On macOS/Linux, run `node scripts/portableSetup.mjs`, then
`node scripts/desktopServer.mjs` and open <http://127.0.0.1:4173/>.
Those platforms have not had the same desktop testing as Windows.
On Windows, avoid an excessively deep installation folder; some external TeX
tools still have path-length limits.

The editor and rendered-text preview work without Python, TeX or a model. For the
optional features, install your own Python interpreter, TeX distribution and/or
Ollama model. Aw does not buy credits, send questions to a cloud model, or download
model weights during setup. See [the walkthrough](docs/GETTING_STARTED.md).

## Choose what to add

One computer is enough. Editing, comments, the priority queue, notebook and offline
agent tools are included in the normal setup. Python experiments, a local helper,
two-computer sync, the online reader and automated maintenance are optional;
none is installed or activated as a background service by setup.

Two-computer controls are hidden in a fresh workspace. Show them from
**Workspace folders → Optional tools** if needed. The
[module guide](docs/MODULES.md) lists the requirements and entry points. Optional
code ships in this repository, so it is available later without rebuilding your
workflow; there are no separate plugin packages to manage.

## Try it

The welcome project covers focused editing, comments, references, an appendix
proof, the notebook, and a small Python experiment. Nothing runs on its own.
Use the folder button to create a separate project when you are ready.

For assistants, start with [AGENTS.md](AGENTS.md) and
[the agent guide](docs/AGENT_GUIDE.md). The guarded notebook tools work offline;
`node scripts/awResearch.ts --help` is the short entry point. Prompts can also be
copied to any chat and answers pasted back when useful.

Research notes can be written freely within your instructions. Publication drafts
use small proposals, human review and wording locks. The
[writing guide](docs/PRESENTATION_REVISION_NOTES.md) explains the intended style.
The current toolset also includes pinned Overview/Research notes documents,
version-linked notebooks, grouped comment replies, incremental writing proposals,
linked interactive plots, saved parameter frames and 2D/3D geometry. Authors can
keep ordinary source, use a focused window, or compile the real LaTeX PDF. A
research-directory project's Show / hide choice applies to its PDF and sharing
exports without removing its master source.

## Editing and appearance

The contents sidebar starts with sections. Expand branches to reach subsections,
or use **Contents detail** to show subsections or all entries. Press **Ctrl+K**,
enter a section number such as 2, A or A.1, or part of its title, then press Enter.
Standard appendix numbering follows literal section commands across included
files. Custom numbering macros may differ from the PDF.

The main toolbar's **Plain TeX** toggle opens the complete source and returns to
passage editing. Selection tools remain available in that source view.

Under **Appearance → Advanced**, choose a palette and code font or turn off
**LaTeX syntax colors**. The sun and moon switch between light and dark.
With **PDF appearance → Match Aw**, the selected palette also colors the page
and text in the PDF viewer and comparison panes. Printing and downloads keep
the original PDF colors.

In recent Chrome and Edge versions, Plain TeX colors just the visible rows
with a little context for formulas that started above the screen. Long
environments and custom macros may have approximate colors. Coloring never
changes the saved LaTeX.

Comparison highlights follow words across line breaks and moved passages. In
LaTeX, line numbers identify changed lines and highlights mark individual edits.
PDF comparison recognizes common Greek letters, operators, adjacent variables,
and simple subscripts and superscripts. It checks shorter mathematical matches
only with unique context. Complex nested formulas and custom macros can remain
unmatched. The source comparison retains the literal TeX changes for review.

## Reviewing a PDF

In Compare, open the dropdown and uncheck **Highlight changes** to read both copies without the red and green marks. You can still jump between changes and see comments. Aw remembers your choice.


### Jumping from the PDF

Double-click a sentence to edit its LaTeX. A brief amber highlight marks the destination without selecting text. Aw matches unique prose directly and uses SyncTeX for equations, repeated passages and older PDFs. The current source stays ready while you read. Escape returns to the full PDF after closing any open comment panel.

Compile checks the saved inputs before reusing a PDF. For quick edits, the arrow beside Compile offers a single pass. Use a full compile before sharing to settle references and citations.

### Commenting

Select text in the PDF and press **Ctrl+M**. Save with **Ctrl+Enter**. Resolving a thread briefly shows a checkmark beside the Resolve button before it fades, while the next comment opens.
Aw keeps the selection separate from its LaTeX match. A formula, citation
or passage from an earlier version can have an approximate source location.
After a recompile, check the surrounding text if the highlight is missing.

Use **Ctrl+Shift+Y** to pin a definition or equation beside the page.
In **Comments**, choose **Revision coverage** to see which passages changed
since you commented. Changes keep the thread open until you resolve it.
For a second opinion, search **Ctrl+Shift+P** for a review brief and choose
what to include. You decide where to send it.

## Plain TeX editing tools

Open **More controls → Source tools** or press **Ctrl+Shift+P**. Use **Alt+2** for the complete LaTeX file. The **?** menu lists all shortcuts.

| In Plain TeX | Shortcut |
| --- | --- |
| Add a cursor or another exact match | Alt+click or Ctrl+D |
| Select matching text in the file (up to 100 cursors) | Ctrl+Shift+D |
| Return to one cursor | Escape |
| Fold a selection, section or environment | Ctrl+Shift+[ |
| Expand a marker or all folds | Double-click the marker or Ctrl+Shift+] |
| Review changes, then move to the next or previous change | F7 or Shift+F7 |
| Find a definition or preview its references | F12 or Shift+F12 |
| Rename a label or macro | F2 |
| Search and replace in included files | Ctrl+Shift+H |
| Try an equation in a scratchpad | Ctrl+Shift+M |
| Toggle LaTeX comments on selected lines | Ctrl+/ |

Folding only changes the view. Expand folds before using multiple cursors or searching. Use F7 to mark changes since you opened the file. Autosave keeps this baseline. You can restore a single change, hide the marks or start a new checkpoint. Opening another file or refreshing ends that comparison. For longer reviews, use the manuscript comparison view.

Rename previews cover direct uses of labels and commands. Check custom shortcuts and dynamically constructed names separately. Ordinary find and replace also searches comments and literal examples. Confirm only the matches you want to edit.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| **Ctrl+M** | Open comments at your last spot. Select source or PDF text first to comment on it. Alt+4 toggles the panel. |
| **Ctrl+Enter** | Compile the PDF; in a comment or reply, save instead. Notebook cells keep their run/preview shortcut. |
| **Shift+Up / Left** | Previous comment while replying. |
| **Shift+Down / Right** | Next comment while replying. Unsent reply text stays available when you return. |
| **Ctrl+K** | Search the table of contents in the manuscript view. |
| **Ctrl+A** | Select the visible source text. Other text fields keep their normal select-all behavior. |
| **Ctrl+Shift+A** | Select the active source block. |
| **Ctrl+scroll / pinch** | Zoom the source or preview pane independently. |

Comments save only when you choose Save or press Ctrl+Enter. Shift+arrow navigation
applies in the reply field or focused comment panel; ordinary source text keeps
normal keyboard selection. See [the first-session guide](docs/GETTING_STARTED.md)
for source/preview navigation and the rest of the editing workflow.

## Keep your work private

Your projects, notebooks, replies and builds are local. `.paperfocus/`, `papers/`,
build outputs and credentials are ignored by Git. Keep your own paper repositories
separate from this app repository. Do not force-add private files to this public
repo. Python cells have normal file/network access: run only code you trust.

For sharing, start with a PDF or source ZIP from Aw's menus. A protected online
reader is a separate optional deployment, not public GitHub Pages; see
[sharing](docs/ONLINE_SHARING.md). Never expose the editor's port to the internet.

## Updating and development

Save browser drafts and back up project data before updating. Keep a modified
welcome project somewhere else before replacing app files. Do not overwrite a
live data folder or restart experiments to update the UI.

`npm ci` installs dependencies; `npm run build` checks types and builds the app.
For a small change, use `npm run check -- --test server/FEATURE.test.ts --match
'regression'` with an actual test filename/name. `npm run check:full` is for a
release or broad investigation (some tests need Python and scientific libraries).
Developers can use `npm run dev`; everyday use should use
the built app. App code and research-data folders can be separate.

MIT licensed. Dependencies retain their own licenses. This repository contains
app code and synthetic examples, not accounts, personal assistant settings,
research records or a bundled subscription.

## Updating an existing setup

Ask your assistant to read [the update guide](docs/UPDATING.md). It should merge
the new guidance with your existing instructions and preferences, keep your
projects and notebooks, and leave optional features you do not use inactive.
