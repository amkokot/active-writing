# Watching experiments

Open **Notebook → Experiments** to see progress, recent console messages and
small metric histories. This is chiefly for simulations launched outside Aw,
on the research desktop or laptop. It is an observation feed, not a scheduler.
It does not rerun code, stop jobs, certify results or replace notebook evidence.

The monitor defaults to **All projects**, including registered linked reading
copies. Use its project selector to narrow the feed. In-progress reports are
shown first; finished runs and their metrics/logs expand on demand. Every run
names its project, and Open notebook returns to its owning evidence (opening
another project in a new tab when needed). Run IDs may repeat across projects;
their project and device remain part of the display identity.

The central view reads only bounded local indexes and compact sync snapshots,
four projects at a time; it does not scan research folders, start other services,
connect to the desktop or read complete notebooks merely to display progress.
It polls only while visible, every five seconds when an experiment is reported
in progress and every thirty seconds otherwise. Pause stops automatic polling.
Desktop-only projects without a registered reading copy are not visible here.
Keep reporting to the experiment's actual owning project; no central copy or
extra reporting chore is needed. Old reports are observations, not proof that
a process is still alive.

## The short agent path

**Default for agents:** when launching a newly authorized simulation expected to
take roughly 30 seconds or longer, or a batch with useful intermediate output,
wrap the normal command once if these tools are installed. Console capture is
enough; do not make reporting a separate task or instrument every inner loop.
Add progress/scalar metrics only where a natural outer-loop boundary already
exists. Reuse an existing helper rather than nesting wrappers. Skip trivial checks
and unavailable monitoring without blocking research. Native Aw runs already
report start/completion. This convention grants no additional compute permission.

Do not open Aw to check routine telemetry or keep polling it as an agent. The
human can inspect the feed when useful. Preserve full results, code, provenance
and conclusions in the owning notebook/files; never treat a feed entry as a
completed research task. Existing running jobs stay as they are.

For a new experiment the human already authorized, obtain its owning folder:

```sh
node APP_CODE/scripts/awMonitor.ts info --workspace AW_HOME --project PROJECT_ID
```

The command returns `directory`, `wrapper` and `pythonHelper`. It needs no server
or notebook conversation. `awResearch.ts inspect` also returns these paths when
working in an existing notebook. Use returned paths; never put monitoring files
in the manuscript repository or guess a project from its current UI selection.

Wrap the command you were going to run anyway:

```sh
python3 APP_CODE/scripts/awWatch.py --directory REPORT_FOLDER \
  --title 'Bandwidth sweep' -- python3 -u experiments/sweep.py
```

This forwards stdout/stderr to the terminal and saves the last 20 messages for Aw.
It preserves the command's exit code. It creates no daemon and requires no extra
Python package. Run it in the same persistent desktop session/job setup as the
original command; it does not make an SSH-launched job survive a disconnect.
Normal Python output is unbuffered. Other programs must flush their own output.

No instrumentation is needed for the message feed. Common tqdm-style percentage
and count lines also populate a progress bar. For reliable custom progress, print:

```python
print('AW_PROGRESS ' + json.dumps({
    'completed': i + 1, 'total': repetitions,
    'message': 'Comparing bandwidths', 'metrics': {'error': error}
}), flush=True)
```

Alternatively import `ExperimentMonitor` from the returned Python helper's
directory (standard-library only):

```python
from aw_monitor import ExperimentMonitor

with ExperimentMonitor(report_folder, 'Bandwidth sweep', notebook_id=owner) as run:
    for i in range(repetitions):
        result = existing_simulation_step(i)
        run.update(i + 1, repetitions, message='Replicate', error=result.error)
        run.log('Optional short observation')
```

The notebook ID is optional. When supplied, **Open notebook** returns to the
owning conversation. Keep complete arrays, plots, failures and scientific
conclusions in the existing notebook/files; the feed is deliberately a short
window. Monitor errors never abort the experiment. Inspect `run.error` if progress
is missing. Never restart an expensive existing run just to add monitoring.

For runs started through Aw, start/completion appear automatically. Fresh Python
cells can call `progress(step, total, message='…', loss=loss)` without an import.
Shared-session cells currently show start/completion; use the explicit helper for
intermediate reports. Existing stored results are not retroactively rerun.

## Laptop and desktop

On configured paired projects, the desktop's compact local reports piggyback on
the existing reading-sync inventory. This uses the approved campus/VPN connection;
there are no extra SSH processes or special network polling. Updated code must be
present on both ends and adopted by their reading worker. Older peers keep ordinary
text/comment sync and simply lack this optional feed.

The laptop combines its own reports with the last desktop snapshot, labelled by
device. A timestamp always shows the age. If VPN/network access drops, saved reports
remain readable; they are not evidence that a process is still alive. A silent
or killed wrapper may leave its last reported status as in progress. Aw does not
guess failure or resume a job. Desktop observations are not echoed back or merged
with source/comment history. Manual source conflict decisions remain protected.

## Overhead and limits

- One atomic, bounded status snapshot at most every two seconds; rapid loop calls
  update memory only. Completion flushes the latest state. No helper thread.
- At most eight metrics, 60 retained metric samples and 20 recent messages, further
  trimmed to keep each record under 32 KB. No binary outputs or array scanning.
- A small index of the last 100 registered runs; older status files remain on disk.
  The view shows up to 60 runs, prioritizing those last reported in progress.
- The open tab refreshes every five seconds while work is reported, otherwise
  every 30 seconds. Hidden tabs and a closed Experiments view do not poll. Pause
  updates and manual Refresh are available. Unchanged records use cached parsing
  and HTTP etags; typing does not trigger a request or write.
- Desktop snapshots contain at most 20 compact reports / 64 KB, never full logs,
  arrays or notebook stores. Source/comment sync is not held by malformed optional
  reports, and nothing received is executed.

For offline inspection use `awMonitor.ts list` with the same workspace/project.
Agents should instrument a useful outer loop or wrap their normal command, then
continue research. Do not create a second task system, poll the feed repeatedly,
or add UI checks merely because a run is being monitored.
