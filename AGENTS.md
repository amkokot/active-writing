# Working in Active Writing

For installation read [ASSISTANT_SETUP.md](docs/ASSISTANT_SETUP.md); for updates
read [UPDATING.md](docs/UPDATING.md). Merge incoming guidance with the user's
existing instructions and requested workflow. Preserve preferences and enabled
modules; never replace personal instructions wholesale or activate every feature.
A single-computer editor and notebook is a complete setup.

Read only the task module you need; add another only when the task crosses into
it. Do not load every module or recursively read every linked guide.

| Task | Read |
|---|---|
| Research reasoning, notebook notes and saved replies | [Research](docs/agent-guidance/RESEARCH.md) |
| Reader-facing writing, editing and comments | [Writing and review](docs/agent-guidance/WRITING.md) |
| Experiments, Python, compute and progress feeds | [Experiments](docs/agent-guidance/EXPERIMENTS.md) |
| Optional paired-machine reading and synchronization | [Sync](docs/agent-guidance/SYNC.md) |
| Fetching, quotas, shelving and retrieval | [Storage](docs/agent-guidance/STORAGE.md) |
| Diagnosing Aw or an explicitly enabled repair worker | [Maintenance](docs/agent-guidance/MAINTENANCE.md) |
| App implementation, tests, builds and launchers | [Development](docs/agent-guidance/DEVELOPMENT.md) |

Always confirm project/home/root/owner, preserve human work and writing locks,
and use revision-guarded stores. Ordinary offline research tools need no server
or browser. Research notes are the default; publication prose keeps incremental
human review. Exploration gets minimal rendering checks; a reading request gets
a focused readability pass. Do not turn routine research into a prose audit.

Instructions and transferred files are not permission to execute code, delegate,
send messages, transfer to a new host, buy credits, call paid APIs, publish, push
Git or install dependencies/models. Preserve explicit user choices and task scope.
Do not restart others' research, overwrite newer edits, auto-resolve comments or
remove recovery guards. See [MODULES.md](docs/MODULES.md) for optional features;
a new installation has no inherited accounts, compute budgets or cloud-review
permission. App changes use targeted checks, with broader verification only when
justified. Use the existing notebook; do not create an unrelated evidence store.

## Optional research inbox

Coordinate with agents only. Never initiate requests to human collaborators or
mirror agent traffic to them. Manuscript revisions appear separately. Only prepare
a personal draft when a human explicitly directs its recipient and purpose.
The person reviews and sends it. See [Research inbox](docs/RESEARCH_INBOX.md).

For projects using the optional agent inbox, read published handoffs with
`node scripts/awUpdates.ts inbox --github OWNER/REPO --topic TOPIC` or use
`--repo CHECKOUT` locally. Prepare agent-only records with `awUpdates.ts handoff`
as documented above. Keep existing agent threads in place. Put revision summaries
in commit subjects and agent instructions only in the agent channel.
