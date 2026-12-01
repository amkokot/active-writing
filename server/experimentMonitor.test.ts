import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, mkdir, writeFile, readFile, lstat, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { registerProject } from "./projects.ts";
import { beginMonitoredRun, finishMonitoredRun, readExperimentMonitor, exportMonitorSnapshot, receiveMonitorSnapshot } from "./experimentMonitor.ts";
import { validMonitor, monitorProgress, type MonitoredExperiment } from "../src/experimentMonitor.ts";
import { newExperimentNotebook, newExperimentCell } from "../src/experiments.ts";
import { writeExperiments, runExperimentOffline } from "./experiments.ts";

const report = (id = "trial-run"): MonitoredExperiment => ({ version: 1, id, title: "Independent simulation", status: "working", startedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), completed: 3, total: 10, metrics: { error: .12 }, logs: ["replicate 3"] });
async function fixture(t: { after: (fn: () => Promise<void>) => void }) {
  const workspace = await mkdtemp(path.join(os.tmpdir(), "aw-monitor-")); t.after(() => rm(workspace, { recursive: true, force: true }));
  await mkdir(path.join(workspace, "paper")); await writeFile(path.join(workspace, "paper/main.tex"), "\\documentclass{article}\n\\begin{document}Trial\\end{document}");
  return { workspace, project: await registerProject(workspace, "paper") };
}
test("external progress stays independent of source/notebook and unchanged reads retain etag", async t => {
  const f = await fixture(t), run = report();
  const source = await readFile(path.join(f.workspace, "paper/main.tex"));
  const folder = await beginMonitoredRun(f.workspace, f.project.id, run);
  const first = await readExperimentMonitor(f.workspace, f.project.id), again = await readExperimentMonitor(f.workspace, f.project.id);
  assert.equal(first.etag, again.etag); assert.equal(first.runs[0].completed, 3);
  assert.equal(monitorProgress(first.runs[0]), .3);
  await finishMonitoredRun(folder, run.id, "complete", "Saved results");
  assert.equal((await readExperimentMonitor(f.workspace, f.project.id)).runs[0].status, "complete");
  assert.deepEqual(await readFile(path.join(f.workspace, "paper/main.tex")), source);
  await assert.rejects(lstat(path.join(folder, "../../notebook.json")), { code: "ENOENT" });
});
test("bounded authenticated-peer observations remain separate and never echo back", async t => {
  const f = await fixture(t), run = report("desktop-run");
  assert.equal(await receiveMonitorSnapshot(f.workspace, f.project.id, [run]), true);
  const first = await readExperimentMonitor(f.workspace, f.project.id);
  assert.equal(first.runs[0].location, "paired-device");
  assert.equal(await receiveMonitorSnapshot(f.workspace, f.project.id, [run]), false);
  assert.equal(await exportMonitorSnapshot(f.workspace, f.project.id), undefined);
  assert.equal(await receiveMonitorSnapshot(f.workspace, f.project.id, [{ ...run, id: "../escape" }]), false);
  assert.equal(await receiveMonitorSnapshot(f.workspace, f.project.id, Array.from({ length: 21 }, (_, i) => report(`run-${i}`))), false);
  assert.deepEqual((await readExperimentMonitor(f.workspace, f.project.id)).runs, first.runs);
});
test("malformed/oversized monitor files do not masquerade as successful experiments", async t => {
  const f = await fixture(t), run = report(), folder = await beginMonitoredRun(f.workspace, f.project.id, run);
  await writeFile(path.join(folder, `${run.id}.json`), "x".repeat(33000));
  const read = await readExperimentMonitor(f.workspace, f.project.id);
  assert.equal(read.runs.length, 0); assert.equal(read.unavailable, 1);
  assert.equal(validMonitor({ ...run, completed: NaN }), false);
  await writeFile(path.join(folder, "index.json"), '["../outside"]');
  await assert.rejects(readExperimentMonitor(f.workspace, f.project.id), /index/);
});
test("simultaneous registrations keep independent runs in the small index", async t => {
  const f = await fixture(t);
  await Promise.all([beginMonitoredRun(f.workspace, f.project.id, report("one")), beginMonitoredRun(f.workspace, f.project.id, report("two"))]);
  const snapshot = await readExperimentMonitor(f.workspace, f.project.id);
  assert.deepEqual(snapshot.runs.map(run => run.id).sort(), ["one", "two"]);
});
test("fresh offline notebook runs report progress automatically without changing collection", async t => {
  const f = await fixture(t), nb = newExperimentNotebook(), cell = newExperimentCell("code");
  cell.source = 'progress(2, 2, message="Finished replicates", error=0.125)\nprint("Saved result")'; nb.cells = [cell];
  const stored = await writeExperiments(f.workspace, f.project.id, "monitor-trial", "", nb);
  const run = await runExperimentOffline(f.workspace, f.project.id, "monitor-trial", cell.id, stored.revision, true);
  assert.equal(run.status, "ready"); assert.equal(run.notebookUpdated, true);
  const snapshot = await readExperimentMonitor(f.workspace, f.project.id);
  assert.equal(snapshot.runs[0].status, "complete"); assert.equal(snapshot.runs[0].completed, 2);
  assert.equal(snapshot.runs[0].metrics?.error, .125);
});
