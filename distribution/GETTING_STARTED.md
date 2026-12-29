# A first session

Start with the welcome project. It is safe to edit. Its manuscript is split into
ordinary TeX files so you can see how a small project fits together.

## Write and navigate

Use **Title** above **Preamble** in the contents pane to edit the document title
in the main source editor. The contents **…** menu marks listed or all sections
done and clears marks. Shift-click progress circles to mark a range. Comments
stay open. Proofs, Themes and the wording pass are available under **Advanced**.

Inside `\cite{...}`, `\ref{...}` (also `\eqref`/`\cref`) and
`\includegraphics{...}`, type a key or filename to see project suggestions.
Citation suggestions also search titles and authors. Use arrows to choose,
Enter/Tab to insert, Escape to close, or Ctrl+Space to reopen. Nothing is inserted
without your choice. **Advanced** can turn suggestions or prose spellcheck off.
Spelling uses the browser's dictionary and excludes math and LaTeX commands;
it does not check the correctness of mathematics.

Choose **Rendered text** in the Preview menu if TeX is not installed. The reading
preview is approximate; **Compile** makes the real LaTeX PDF when a compiler is
available. The source is editable in either view. Double Enter starts a paragraph;
a single Enter is an ordinary TeX line break in the source.

The scope selector offers **All sections**, **This section** and **Block window**.
The small expand icon beside it leaves focus. Drag the middle divider to resize
the panes. **Show in preview** follows the active source passage; double-click a
rendered passage or a mapped PDF location to return to source. Proofs view keeps
statements and proofs, including a referenced appendix proof brought forward for
editing at its original location. Exact typesetting still needs a full compile.

Click a passage to reveal its small tools. Try a comment, a saved highlight, a
rephrase request, or a question. Quick rephrase suggestions need no model; a local
model is optional. Suggestions are saved, not silently applied. Use the toolbar Comments button to search, filter and navigate threads.
Resolve them individually or in bulk. Replies stay within their thread.

Comments open beside the source and preview, so split view can show three
columns. In **Advanced**, turn off **Keep preview beside comments** if you prefer
the preview to hide while commenting. Opening a comment preserves your place.

Closing without saving discards a new comment or leaves an existing comment
unchanged. Replies stay inside their thread. The document title is editable at
the top of All sections, with its own comment button.

For Beamer projects, the Slides menu keeps the current deck easy to find.
Fast slide editing in the Compile menu uses one pass; Compile full paper settles
cross-references before sharing. A separate backup deck is an ordinary TeX file,
not something Aw removes from a presentation automatically.

## Watch experiments

**Notebook → Experiments** shows progress across your registered projects,
including linked reading copies when configured. Active runs appear first;
finished reports, metrics and logs expand when needed. Use the small project
filter to narrow the feed. Open notebook returns to the owning evidence.
Desktop reports reflect the latest sync, not a live process check.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| **Ctrl+M** | Open comments at your last spot. Select source or PDF text first to comment on it. Alt+4 toggles the panel. |
| **Ctrl+Space** | Show citation, reference or figure suggestions inside the command's braces. Enter/Tab inserts; Escape closes. |
| **Esc** | Close the comment panel; unsaved comment or reply text is discarded. |
| **Ctrl+Enter** | Compile the PDF; in a comment or reply, save instead. Notebook cells keep their run/preview shortcut. |
| **Shift+Up / Left** | Previous comment from the reply field or focused comment panel. |
| **Shift+Down / Right** | Next comment from the reply field or focused comment panel. Unsent reply text is retained. |
| **Ctrl+K** | Search the manuscript's table of contents. |
| **Ctrl+A** | Select the source currently visible in the editor. |
| **Ctrl+Shift+A** | Select the active source block. |
| **Ctrl+scroll / pinch** | Zoom the source or preview pane under the pointer. Each pane keeps its own zoom. |

Other text fields keep their normal selection shortcuts. Shift+arrow in ordinary
source text selects text; it does not navigate comments. Click a comment button
to see its shortcut in the tooltip.

## Keep a question and its evidence together

Open **Notebook**. Conversations fold up; pin an experiment or summary you want
to keep visible. You can edit Markdown notes, reorder cells, hide/file older work,
or export/import a Jupyter notebook. Deleting a card is not the same as erasing
all historical evidence. Use a cell's **Links** to return to its manuscript passage.

The welcome notebook contains a geometric-series experiment. Its output starts
empty. Read the code before pressing Run; it uses only Python's standard library
and Aw's display helpers. The saved table and plot show partial sums, not a proof.
The source's appendix supplies the proof separately. No Python installation is
needed just to read or edit the notes.

For an external assistant, use **Copy to chat** or **Shared folder**. Copy the
prompt, then continue with the next queued task while you wait. A web-chat answer
can be pasted back with math/Markdown, or marked done without saving a reply.
A folder-aware agent can update the owning notebook through the guarded tools.
Answer arrival offers a return button; it does not move your current workspace.
Aw does not automate a signed-in web chat or use paid model APIs.

## Start your own work

Use the folder icon for **New / open project**, files, imports and repository
settings. Use the manuscript menu for a new independent TeX root or version
within that project. New work defaults to **Research notes**. **Overview** is a
short collaborator-facing explanation; **Publication draft** enables incremental
human review and locked wording. The agent's instructions must still authorize
the actual edits or experiments.

For Overleaf, keep a normal paper repository and use Aw's explicit Git workflow
or source ZIP. Overleaf's Git/GitHub availability depends on your Overleaf plan.
The walkthrough's `.tex` files require no Aw package or special compiler macro.
Notebook and app records live outside the paper checkout under `.paperfocus/`.

Optional setup: Python is needed to run cells; NumPy/SciPy/Matplotlib and related
libraries are listed in `scripts/research-requirements.txt`. PDF compilation needs
a TeX installation. Ollama and model weights are separate downloads. Nothing
automatically installs these or sends your manuscript elsewhere.

## Add capabilities later

Use only what you need; [MODULES.md](MODULES.md) is the setup map. Two-computer
tools are off in a new workspace. **Workspace folders → Optional tools** shows
them without pairing a machine or installing any watcher. A local-only workflow
requires no SSH account, remote server or maintenance model.

For a reading package, pin its short Overview and current Research notes from
the manuscript menu. Versions retain their own linked notebook; guarded notebook
transfer can copy or move selected entries between existing versions. Comments
and replies stay anchored, and the queue can return to the relevant passage or
notebook entry. No response automatically approves publication wording.

The notebook can display linked scatter plots, exact rows, uncertainty bands,
matrix grids, parameter frames, 2D/3D trajectories and saved animations. Ask an
agent to read `RESEARCH_VISUALS.md` when these would help explain results. Use
saved evidence during exploration instead of rerunning it for presentation.

To find a source file on disk, open the filename dropdown at the top and choose
**Show in folder**. Windows Explorer opens with that file selected. **Copy full
path** is beside it. The folder icon beside each file in **Paper & files** works
for TeX, figures and other project files too. On systems without Explorer, the
control copies the path instead. These actions never edit or move your files.

In multi-file manuscripts, the filename menu's **Source file** selector follows
the passage currently visible or being edited. **Show in folder** and **Copy full
path** use that file. Choose another included source file there when needed;
**Master file** remains available separately for compiling the whole manuscript.
Only the current manuscript's source graph is listed, rather than older versions.


## Compare while editing

Click the main toolbar's Compare changes icon to swap source for an earlier
copy beside the current manuscript. Click again to return to source. Both views
remember their positions. The adjacent arrow opens comparison controls.

Aw suggests a baseline using editing and comment history, writing passes and
available Git revisions. Check the selected copy. Manual, automated and unmarked
activity describe recorded evidence. Unmarked activity does not establish
authorship. Mark start saves a baseline before a series of revisions. Choose
another baseline in the dropdown, or More comparison options to compare different
files and import a collaborator's copy.

Choose PDF or TeX for the earlier copy. The lock button links scrolling; unlock
it to move each pane independently. Change arrows jump between differences.
Recompile refreshes PDFs and reuses an applicable saved build. Double-click a
PDF passage to edit current source, then return to comparison. Comments also
work here, including the three-column layout.

## Read a reference alongside the paper

Click an internal link in the current PDF to open its destination beside it.
The two copies scroll independently. Follow more links in the side pane, or
press **Esc** to return to the layout you had, including any comment draft.
For a second copy without a link, click the page number and choose **Open a
second copy**. To follow links in place, turn off **Open PDF links beside
the current page** in **Advanced**.

## Comment from a PDF

Select PDF text and press Ctrl+M in the editor or either comparison view.
Selection alone opens nothing. Aw records the quote, page and version side,
then anchors it to current LaTeX. Check anchors marked approximate, especially
when reviewing an earlier copy. Save comment or Ctrl+Enter saves; Escape
discards unsaved text. Alt+click opens an existing highlighted comment.

Comment highlights also appear in rendered text. The active comment stands out;
comparison changes remain visible beneath inactive comments. Jump to commented
text moves source and preview while keeping the comment panel open.

## PDF appearance

The sun/moon button changes the editor and comparison theme. PDF appearance
follows it by default. Advanced settings offer PDF appearance choices of
Match Aw, Always light and Always dark for preview and comparison.

Dark display brightens text and softens colored lettering. Embedded images and
imported PDF figure regions retain their colors. Drawings made directly on the
page may change colors because their boundaries cannot always be identified.
Downloads and printing retain the original PDF colors.
