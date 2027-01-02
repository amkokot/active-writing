# Changes

Git opens independently of notebook tools after refresh. The project picker uses a lightweight list. Experiments preserves hidden notes and loads finished reports when expanded.

## Unreleased

- Select part of a suggested revision and press Ctrl+M to comment on those words.
  Replies stay within the original thread. Marked wording links to its reply.

- Accepting a suggested revision resolves its thread and advances to the next
  comment after saving. Compilation runs in the background while review continues.
- Keep one comment thread for selections across LaTeX paragraphs. Preserve the
  selected passages in comment storage, synchronization and collaborator exports.
- Capture PDF selections across page breaks in either direction. Highlight both
  fragments and match generated references without painting running headers.

- Keep the exact PDF selection for a comment when the page is unchanged.
  After reflow, use the surrounding words, punctuation and math symbols to
  distinguish similar passages. Select a reply to highlight its original thread.
- Use the math shelf, comparison filters and revision coverage to revisit
  definitions and check edits. Prepare a focused review brief from the editor,
  a notebook cell or the offline review command.

- Resolve a comment from any reply to close its full thread and move to the next
  visible comment. Keep the original comment above direct and nested replies.
- Remember appearance across refreshes and browser restarts, and share theme,
  palette, PDF appearance and source colors across local Aw project windows.

- Open PDF references alongside the current page, with an Advanced toggle and
  Escape to restore the previous layout, including an unfinished comment.
- Add a searchable help guide beside the inbox, with feature walkthroughs and
  a keyboard shortcut index.
- Reuse comparison pages when returning from editing and keep source jumps
  short when the target is already visible.
- Let Ctrl+M open comments without a selection and annotate selected text.
- Mark preferred comparison wording and preserve double-click source navigation.
- Release obsolete background responses and bound polling timeouts to reduce
  stuck loads and save interruptions.


- Integrate comparison into editing, with selectable baselines and saved positions.
- Add PDF selection comments through Ctrl+M in editor and comparison views.
- Apply the main theme to comparison PDFs, with an Advanced override, preserved
  embedded figures and improved colored text and highlight contrast.
- Simplify notebook views and comment navigation with search, filters and bulk
  resolution.


- Share open comments and replies as portable files in a paper's Git repository.
  Import previews preserve competing edits and existing resolution decisions.
  Offline agent commands support the same workflow.
- Internal draft recovery preserves blocked drafts and can acknowledge text
  already saved on disk without screen control.
- PDF and reading previews highlight comments and link back to their threads.

- Trackpad scrolling changes direction within one gesture. Source and PDF panes
  retain independent pinch zoom; advanced settings offer native scrolling.
- Startup loads the paper alongside recovery storage and prepares the PDF worker
  earlier. Unchanged recovery fields reuse their saved compression after an exact
  comparison. Large histories decode with fewer allocations.
- Large PDFs keep nearby page canvases and defer text-layer work while scrolling.
  PDF fonts load separately from editor fonts to avoid reflowing source text.
- Git controls can inspect, pull, commit and push through an enabled desktop
  project connection. Optional reading copies retain source dependencies and pins.
- Comment navigation, source line ranges and save recovery preserve editing
  position and drafts. Larger comment histories retain guarded disk saves.
- Agent guidance is split by task. Read only the needed module and merge updates
  with each user's existing instructions and enabled optional tools.

- Recent follows changed manuscript source on refresh, including nested section
  files. Its arrow lists other recent manuscripts with change times.
- The refresh preference can be turned off. Drafts, explicit document links,
  notebook context and the selected preview format take precedence. Named pins
  remain unchanged; no Git fetch or background scan is added.

- Experiments now has one feed across registered projects and linked reading
  copies. Active runs show their project and progress; finished runs stay folded.
- Notebook report tables retain their local manuscript links. Download menus
  no longer duplicate the source-ZIP option after updates.
- Reading sync combines independent notebook display choices with new reports,
  while retaining guards for competing prose, deletions and output provenance.
- Optional paired-project setup supports more than 32 journal scopes. Delayed
  first copies recover reading-pin ancestry from their checked saved baseline.
- A shared optional reading worker keeps multiple projects in one process.
  Optional SSH route recovery uses only explicitly configured, trusted routes.
- Clean exports avoid duplicate paths when a tool is also discovered as a test.

- Jump to commented text keeps the comment panel open. Esc closes it, with
  confirmation before discarding unsaved comment or reply text.
- The file-location menu follows the current source passage, including included
  files, and keeps the compiling master file separately accessible.
- Improved source typing, proof-level PDF navigation, heading editing, spelling
  checks and citation/reference completion in long documents.
- Current writeups can be grouped and pinned within notebook folders. Optional
  reading sync follows selected roots and their referenced compilation files,
  leaving unselected research on its original device.


## 0.2.0 preview 5

- Comments can open beside both source and preview. Turn off **Keep preview
  beside comments** in Advanced settings to use the previous layout.
- Opening a comment no longer performs source checks for actions that aren't
  available until it is saved. Focusing the comment field preserves scroll.
- Typing in long, heavily commented manuscripts does less work: source checks
  index only relevant excerpt text, and block controls coalesce layout measures.
  Exact-quote, duplicate-source and conflict safeguards remain in place.
- Large PDFs paint one page at a time while yielding to scrolling. Nearby text
  stays selectable; cached pages retain their image without unnecessary text
  layers. Selected text and source/PDF navigation remain available.
- Ctrl+Enter compiles from the editor, including saving title and heading edits.
  In comments and replies it saves instead; notebook shortcuts keep their role.
- Jump to commented text remains available after edits, returning near the old
  block when an exact match is gone. Approximate jumps never authorize edits.
- Paired-machine sync reuses verified immutable local blobs rather than asking
  for them again. Corrupt cache entries and genuine conflicts still stop safely.

## 0.2.0 preview 4

- Updated instructions for Codex and Claude: merge guidance with the user's
  existing instructions and preferences, preserve saved work, and enable only
  the optional features they request. Added a separate update guide.
- Comments now require an explicit save. Closing without saving discards a new
  comment or leaves the saved version unchanged. Replies stay in their thread
  without moving your place in the queue.
- Ctrl+M comments on a highlighted range or the active block. Ctrl+Enter saves
  comments and replies; Shift+arrow moves between comments while replying.
- Document titles can be edited and commented on in the standard source view,
  including titles declared in an included preamble file.
- Personal notes and slide decks have separate document menus. Fast slide
  editing uses a one-pass full-deck compile; settled compilation remains available.
- Notebook folders and designated current writeups make larger collections
  easier to browse. An optional paired-machine inbox transfers selected files
  with receipts when two-computer tools have been configured.
- Improved large-PDF scrolling and retained the existing compilation cache and
  source/PDF navigation. Source edits remain ordinary, shareable LaTeX.
- The basic editor and notebook remain independent of optional model, Python,
  two-computer sync, online sharing and maintenance setup.
- Missing notebook run provenance is reported as a held import regardless of
  folder names; reading sync still never runs transferred code.

## 0.2.0 preview 3

- Fresh workspaces open in rendered text, so basic setup does not attempt TeX
  compilation. Saved PDF/reading choices still take precedence when reopening.

- A fresh basic-install trial worked without Python, TeX, models, GitHub CLI or
  SSH on the application's PATH. No optional service was installed or started.
- Updated the locked Vite build tool to the compatible 6.4.6 patch after the
  trial's dependency audit reported advisories in the previous build-tool version.

## 0.2.0 preview 2

- Added an assistant-led setup guide, a Claude entry point and an explicit
  non-interactive core installer. Assistants ask which extras are wanted, then
  install and verify the agreed setup; unused integrations remain inactive.
- Setup plans are read-only; unattended installation requires `--install-core`.
  Shortcut creation and cache-only installation have separate explicit flags.

## 0.2.0 preview

- Updated notebook tools, interactive displays, linked research records and
  version copies that preserve their saved run evidence.
- Pinned Overview/Research notes documents, grouped comment replies and a clearer
  path from queued work to its manuscript passage or notebook entry.
- Current source editing, compilation caching and source/PDF navigation fixes.
  Research-directory PDFs now follow Show / hide without changing source files.
- Incremental publication proposals, wording locks, detailed exposition guidance
  and an optional cache of explicit human writing preferences.
- Portable agent guidance and complete offline helper scripts. No inherited
  external-review permission, private infrastructure or research data.
- Optional two-computer controls, off in new workspaces; setup installs no sync
  tasks, local models, hosted reader or autonomous maintenance worker.
- Current change-journal, reading/comment sync, guarded merge and slow-link
  transport fixes for users who explicitly configure two machines.

This remains a Windows-first preview. Python, TeX, local models, SSH and hosting
are separate choices; source code for their integrations ships with the app.
