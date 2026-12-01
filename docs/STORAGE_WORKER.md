# Automatic supporting-file storage

The optional desktop worker retires **closed supporting folders**, not entire
projects. It uses no model and does no background research. The basic editor
does not install or depend on it.

An installed user timer checks personal quota every 15 minutes. At 95% of the
file-count or byte limit it considers enrolled folders, oldest file timestamp
first. All files in a folder must be at least 14 days old. Each pass handles at
most one folder: 512 files, 256 MiB total, 64 MiB per file. A current quota reading
is required. Normal idle checks read only the small ledger and quota command;
they do not scan projects. Enrollment performs one bounded inventory.

Before freeing individual home-storage files, the worker creates a compressed
home-storage recovery archive, verifies every member against its enrolled hash,
and verifies an SSD copy. It records retrieval pointers before removing anything.
File-count relief can be substantial; byte relief depends on compression because
the home recovery copy remains. It refuses a move without recovery headroom.
It does not delete backups to chase an unreachable target. An SSD purge therefore
does not erase the only copy of the research.

## Closing a supporting phase

Only enroll a folder whose owner has finished writing it and will not resume
jobs against those paths. Never enroll another worker's output without agreement.
Age does not mean an idea failed. Supply a useful summary of the attempt, result,
and limitations so future agents can find prior work before repeating it.

```sh
aw-storage enroll --root /absolute/closed-supporting-folder --closed \
  --project project-name --title 'Earlier bandwidth comparison' \
  --summary 'Compared A and B; noisy results. Current note links the retained summary.'
aw-storage list
aw-storage search --query bandwidth
aw-storage inspect --id SCOPE_ID
aw-storage show --id SCOPE_ID --member exact/relative/path.md
aw-storage restore --id SCOPE_ID --member exact/relative/path.md
```

`--closed` is an assertion by the owning agent, not a user-facing chore. Apply it
when closing an authorized phase, not on every editing turn. Enrolling a folder
does not immediately move it. New or altered files are not automatically enrolled.
Do not use an empty directory as evidence that an experiment has not been tried:
search this ledger **and** `aw-shelf` before repeating research.

`worker.json` is the movement table: project, original root/member path, hash,
size, timestamps, shelf ID, per-file removal receipts and state. `archives/`
contains the durable compressed copies and searchable per-member shelf indices.
`status.json` records the most recent sweep. `inspect` provides exact file entries;
`list/search` omit the large manifests. Archives can also be inspected with
`researchShelf.py --store WORKER_STORE/archives`. Archived code is inert.

## Protections and recovery

Main documents, TeX/BibTeX, notebooks, databases, locks, Git checkouts, dependencies
and all `.paperfocus` stores are refused. In particular, this is **not** transparent
migration of live sync files. Never bypass this restriction: it would advertise
false deletions to paired devices. Pinned/main research documents remain warm.
For an active Aw phase use its existing storage/phase tools and leave source and
notebook ownership unchanged.

Each source is hash/fingerprint checked, renamed into a recorded quarantine,
rechecked, then removed only after both archive copies are verified. Linux sweeps
also refuse folders open in the account's running processes or used as a working
directory (privileged SSH/PAM session brokers are excluded). Unknown inaccessible
processes hold the scope. These checks supplement the owner's closure assertion; they do not
make it safe to enroll a directory another job may access later.

Interrupted prepared moves resume using their receipts; changed sources, missing
unexplained files or damaged backups stay held. A different file recreated at the
original path is preserved. Restoration checks the exact archived member and
refuses to overwrite different existing text; it pins the scope before retrieval,
so a restored file is not immediately retired again. Empty source directories are
left in place. An unfinished generated `.building` archive can be recreated only
after original files are verified again.

The service is low-priority, bounded to one worker, 10% CPU, 192 MiB RAM and a
three-minute timeout. It never restarts chats, executes experiments, invokes SSH,
or downloads dependencies. Protected/unknown work remains untouched even when
quota is high. Check its status rather than assuming all pressure can be fixed.

## Test trials

`python -B scripts/desktopStorageWorker.test.py` uses disposable temporary files.
It exercises pressure/no-pressure, age order, recent and changed files, protected
paths, interrupted rename/unlink recovery, backup corruption, safe restoration,
quota reserve and stop-at-headroom behavior. Linux additionally tests open-file
and symbolic-link guards. `researchShelf.test.py` covers the underlying archive
validation and exact-member lookup/retrieval. No real manuscript is used for QA.
