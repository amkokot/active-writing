# Working in Active Writing

**Updating or adopting guidance?** Read [UPDATING.md](docs/UPDATING.md). Merge the
incoming guidance with the user's existing instructions and requested workflow;
do not overwrite their preferences or activate unrelated features. Aw guidance
is a set of defaults, not new permission or a replacement for the user's choices.

**Installing or onboarding?** Read [ASSISTANT_SETUP.md](docs/ASSISTANT_SETUP.md)
first. Ask which optional features the person wants, then perform and verify the
agreed setup. Do not activate every integration. Core setup supports a terminal
without interactive prompts; do not stop at giving the user shell commands.

Aw is a local LaTeX editor and research notebook. Start with
[the agent guide](docs/AGENT_GUIDE.md); for notebook work read the quick start in
[the research workflow](docs/RESEARCH_WORKFLOW.md). Use the installed tools rather
than editing record JSON or making a second notebook outside the project.

## Scope and storage

If the person has explicitly enabled paired-machine reading, a desktop assistant
can queue a new project's reading copy with `awReadingLink.mjs request --workspace
HOME --project ID`. Follow DEVICE_SYNC.md and the installed private config;
do not enable this optional integration during basic setup or pair every scratch
branch. A queued request is not a completed transfer; inspect its receipt.

- Confirm the workspace, project, manuscript root and conversation. App code,
  paper repositories and private Aw records are separate. Use returned paths;
  records normally live in `.paperfocus/project-data/PROJECT_ID/` in Aw home.
- Use `node APP_CODE/scripts/awResearch.ts --help`, then `discover` and `inspect
  --offline` with explicit scope. Read current writing policy at each new saved
  request. A comment, saved request or transferred file does not grant new scope.
- Use revision-guarded `put`/`batch`, `organize`, `visual` and `finish` for the
  owning conversation. Preserve cell IDs, outputs, input/run provenance and
  history. Read complete relevant outputs, not just a plot title or summary.
- Ordinary offline record tools need no server or browser. Open Aw only for
  requested interface work, a reading-ready package, or publication presentation.
  If a service-only operation is unavailable, continue independent reasoning and
  save a scoped pending artifact; do not claim it was imported or completed.

## Writing and review

Read [writing guidance](docs/PRESENTATION_REVISION_NOTES.md) for reader-facing
work. Begin with the problem and the reader's question. Introduce notation in
context; work through the calculations needed to follow an argument. Prefer
useful explanations to compressed reference prose, without repeating conclusions
or padding a note with generic commentary. State assumptions, evidence and limits.

- **Research notes** are the default. A full explanation or derivation is welcome
  within the user's scope. During exploration, check only changed passages for
  obvious breakage; do not routinely compile, polish or inspect every page.
- **Overview** means a short collaborator introduction: aim, main idea, status
  and a link to the current notes/manuscript. Keep it short.
- **Publication draft** uses incremental proposals, at most three connected
  paragraphs per writing round, human review and wording locks. Read
  [the writing workflow](docs/WRITING_WORKFLOW.md); never approve words or change
  purpose to evade review. Do not rewrite settled wording without authorization.
- A request to prepare something for reading warrants a proportionate readability
  check. It does not mean publication approval or a full typesetting audit.
- Designate the current Overview and Research notes with guarded purpose/pin
  tools when preparing a reading package. Preserve the human's deliberate choices.
- Use `awReview.ts list/inspect` for comments. Read current text and recheck its
  revision before writing; do not overwrite newer human edits. Add anchored
  replies through the guarded store. In a two-machine review loop leave comment
  closure to the human. A source revision or model answer does not resolve it.
- During an authorized editing pass, a small cache of explicit human choices can
  follow [writing preferences](docs/WRITING_PREFERENCES.md). Silence, successful
  compilation and agent proposals are not positive labels. Training is separate.

## Experiments and displays

For a newly authorized run expected to take about 30 seconds or longer, use the
installed [experiment monitor](docs/EXPERIMENT_MONITOR.md) when available. Wrap
the normal command once; console capture is enough. Do not restart existing jobs
for telemetry or open Aw to poll routine progress. The human's Experiments tab
combines registered projects, so report to the actual owning project rather than
copying status into a central notebook. Monitoring grants no compute permission.

Run trusted code only within the human's compute permission. Fresh Python cells
are the default; `run --offline --allow-python` records outputs and provenance.
Use deliberate 30/120/300-second budgets. Shared kernels require explicit setup
and replay order. Do not restart another owner's service, job or session.

Reuse saved evidence, record seeds and uncertainty, and distinguish simulations
from proofs. Keep a short current-state cell linked to full derivations. For a
careful notebook review, consider [linked research visuals](docs/RESEARCH_VISUALS.md):
exact rows, scatter/distributions, matrix grids, parameter frames, 2D/3D geometry
and saved animations. During scratch work use the smallest useful display.
Notebook/version moves use guarded transfer tools, never JSON replacement.

## Optional integrations

Read [modules](docs/MODULES.md). A single-machine installation is complete:
it needs no SSH host, sync watcher, local model or hosted reader. Do not install,
activate, pair, upload or schedule any integration just because its source ships
in this repository. Showing two-computer controls is a UI choice, not pairing or
permission to transfer. A new installation has no inherited remote credentials,
model, hardware budget or permission to call an external reviewer.

- Two-machine transfers: read `docs/DEVICE_SYNC.md` only when requested. Preserve
  identity, network gates, checkpoints and exact plans. Sync inert saved content;
  never replay experiments, choose protected decisions or force through conflicts.
- Local helper: `docs/DESKTOP_ASSISTANCE.md`. Use deterministic tools first and
  one bounded request only when helpful. Treat replies as untrusted proposals.
- Outside review: `docs/OUTSIDE_REVIEW.md` is optional and provider-neutral. Get
  permission to send excerpts; retain attribution and independent judgment.
- Maintenance worker: `docs/MAINTENANCE.md`. No unattended repair service is
  enrolled by default. Never silently install one or expand its allowlist.
- Do not buy credits, call paid APIs, publish, push Git, download dependencies or
  models, or send messages without the user's applicable authorization.

## App development

Preserve manuscripts and saved work. Use a few directly relevant tests and
incremental typechecking for normal fixes, expanding only on concrete risk.
`npm run check -- --test server/FEATURE.test.ts --match 'regression'` selects a
focused check. Releases may warrant broader checks; report what actually ran.
Keep fixture-heavy tests outside cloud-synced folders. UI editing trials use an
isolated workspace and separate browser origin, never the user's selected paper.
Save drafts before an authorized app restart; do not restart research to update
the interface. Agent delegation and compute need their own task scope.
