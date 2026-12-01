import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, open, readFile, realpath, rmdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { projectDataPath, projectStorage } from "./projectStorage.ts";
import { replaceFile } from "./atomicFile.ts";
import { validMonitor, type MonitoredExperiment } from "../src/experimentMonitor.ts";
import {guardedTarget} from './guardedFile.ts';

const MAX_BYTES = 32_000;
const recordCache = new Map<string, { fingerprint: string; value: MonitoredExperiment }>();
export async function monitorDirectory(workspace: string, projectId: string) {
  const roots = await projectStorage(workspace, projectId);
  let folder = roots.folder;
  for (const name of ["research", "experiment-monitor"]) {
    folder = path.join(folder, name);
    await mkdir(folder).catch(error => { if (error.code !== "EEXIST") throw error; });
    const stat = await lstat(folder);
    if (!stat.isDirectory() || stat.isSymbolicLink() || !path.relative(roots.folder, await realpath(folder)) || path.relative(roots.folder, await realpath(folder)).startsWith("..")) throw new Error("Monitor must stay in this project's ordinary Aw folders.");
  }
  return folder;
}
export async function writeMonitor(folder: string, value: MonitoredExperiment) {
  if (!validMonitor(value)) throw new Error("Invalid experiment progress record.");
  const target = path.join(folder, `${value.id}.json`), temp = path.join(folder, `.${value.id}-${randomUUID()}.tmp`);
  try { if ((await lstat(target)).isSymbolicLink()) throw new Error("Linked monitor record refused."); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  const data = JSON.stringify(value);
  if (Buffer.byteLength(data) > MAX_BYTES) throw new Error("Experiment progress record too large.");
  await writeFile(temp, data, { encoding: "utf8", flag: "wx" });
  try { await replaceFile(temp, target); } finally { await unlink(temp).catch(() => undefined); }
}
export async function readMonitorRecord(folder: string, id: string) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw new Error("Invalid monitored run identity.");
  const target = path.join(folder, `${id}.json`), stat = await lstat(target);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) throw new Error("Invalid experiment progress file.");
  const fingerprint = [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(":");
  const cached = recordCache.get(target);
  if (cached?.fingerprint === fingerprint) return cached.value;
  const handle = await open(target, "r");
  try {
    const opened = await handle.stat();
    if (opened.ino !== stat.ino || opened.dev !== stat.dev || opened.size > MAX_BYTES) throw new Error("Progress record moved; retry.");
    const bytes = Buffer.alloc(MAX_BYTES + 1), { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
    if (bytesRead > MAX_BYTES) throw new Error("Experiment progress record too large.");
    const value = JSON.parse(bytes.subarray(0, bytesRead).toString("utf8"));
    if (!validMonitor(value) || value.id !== id) throw new Error("Invalid experiment progress record.");
    if (recordCache.size > 500) recordCache.delete(recordCache.keys().next().value!);
    recordCache.set(target, { fingerprint, value });
    return value;
  } finally { await handle.close(); }
}
// Small status files only. No notebook outputs, experiment arrays or recursive scans.
export async function readExperimentMonitor(workspace: string, projectId: string, existingOnly=false) {
  const folder = existingOnly ? path.dirname(await guardedTarget(workspace,`.paperfocus/project-data/${projectId}/research/experiment-monitor/index.json`)) : await monitorDirectory(workspace, projectId);
  const local = await readLocalMonitor(folder);
  const peer = await peerSnapshot(folder);
  const runs = [...local.runs.map(run => ({ ...run, location: "this-device" as const })), ...peer.map(run => ({ ...run, location: "paired-device" as const }))];
  runs.sort((a, b) => Number(b.status === "working") - Number(a.status === "working") || b.updatedAt.localeCompare(a.updatedAt));
  const result = { runs: runs.slice(0, 60), unavailable: local.unavailable, truncated: runs.length > 60, directory: folder };
  return { ...result, etag: `"${createHash("sha256").update(JSON.stringify(result)).digest("hex")}"` };
}
async function readLocalMonitor(folder: string) {
  const names = await monitorIndex(folder);
  const runs: MonitoredExperiment[] = []; let unavailable = 0;
  // Sequential bounded reads avoid a burst of file handles on network storage.
  for (const id of names) {
    try { runs.push(await readMonitorRecord(folder, id)); } catch { unavailable++; }
  }
  runs.sort((a, b) => Number(b.status === "working") - Number(a.status === "working") || b.updatedAt.localeCompare(a.updatedAt));
  return { runs, unavailable };
}
const snapshotLimit = 64_000;
export function validMonitorSnapshot(value: unknown): value is MonitoredExperiment[] {
  return Array.isArray(value) && value.length <= 20 && Buffer.byteLength(JSON.stringify(value)) <= snapshotLimit
    && value.every(validMonitor) && new Set(value.map(run => run.id)).size === value.length;
}
export async function exportMonitorSnapshot(workspace: string, projectId: string) {
  const folder = path.join(projectDataPath(workspace, projectId), "research", "experiment-monitor");
  // Fast path when unused: do not create or recursively scan anything.
  try { const parent = await lstat(path.dirname(folder)), stat = await lstat(folder); if (parent.isSymbolicLink() || !stat.isDirectory() || stat.isSymbolicLink()) return; }
  catch { return; }
  const result: MonitoredExperiment[] = [];
  for (const run of (await readLocalMonitor(folder)).runs.slice(0, 20)) {
    const compact = { ...run, history: run.history?.slice(-8), logs: run.logs?.slice(-5) };
    if (Buffer.byteLength(JSON.stringify([...result, compact])) > snapshotLimit) break;
    result.push(compact);
  }
  return result.length ? result : undefined;
}
async function peerSnapshot(folder: string): Promise<MonitoredExperiment[]> {
  const file = path.join(folder, "peer.snapshot");
  try {
    const stat = await lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > snapshotLimit) return [];
    const value = JSON.parse(await readFile(file, "utf8"));
    return validMonitorSnapshot(value) ? value : [];
  } catch { return []; }
}
export async function receiveMonitorSnapshot(workspace: string, projectId: string, value: unknown) {
  if (!validMonitorSnapshot(value)) return false; // Optional observations must not break source/comment sync.
  const folder = await monitorDirectory(workspace, projectId);
  const current = await peerSnapshot(folder);
  if (JSON.stringify(current) === JSON.stringify(value)) return false;
  const file = path.join(folder, "peer.snapshot"), temporary = path.join(folder, `.peer-${randomUUID()}.tmp`);
  try { if ((await lstat(file)).isSymbolicLink()) return false; } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  await writeFile(temporary, JSON.stringify(value), { flag: "wx" }); await replaceFile(temporary, file); return true;
}
export async function beginMonitoredRun(workspace: string, projectId: string, value: MonitoredExperiment) {
  const folder = await monitorDirectory(workspace, projectId); await writeMonitor(folder, value);
  const lock = path.join(folder, "index.lock"); let locked = false;
  for (let attempt = 0; attempt < 20; attempt++) {
    try { await mkdir(lock); locked = true; break; }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; await new Promise(resolve => setTimeout(resolve, 50)); }
  }
  if (!locked) throw new Error("Monitor registration busy; experiment execution is unaffected.");
  try {
    const ids = [value.id, ...(await monitorIndex(folder)).filter(id => id !== value.id)].slice(0, 100);
    const temp = path.join(folder, `.index-${randomUUID()}.tmp`);
    await writeFile(temp, JSON.stringify(ids), { flag: "wx" }); await replaceFile(temp, path.join(folder, "index.json"));
  } finally { await rmdir(lock); }
  return folder;
}
async function monitorIndex(folder: string): Promise<string[]> {
  const file = path.join(folder, "index.json");
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size > 10_000) throw new Error("Invalid experiment monitor index.");
    const ids = JSON.parse(await readFile(file, "utf8"));
    if (!Array.isArray(ids) || ids.length > 100 || ids.some(id => typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) || new Set(ids).size !== ids.length) throw new Error("Invalid experiment monitor index.");
    return ids;
  } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
}
export async function finishMonitoredRun(folder: string, id: string, status: MonitoredExperiment["status"], message?: string) {
  const current = await readMonitorRecord(folder, id);
  await writeMonitor(folder, { ...current, status, message: message?.slice(0, 500) ?? current.message, updatedAt: new Date().toISOString() });
}
