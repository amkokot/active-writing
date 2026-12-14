import path from "node:path";
import { lstat, readFile } from "node:fs/promises";

export interface ReadingPoolScope { workspace: string; projectId: string; fastOnly: boolean }
export function readingPoolKey(scope: ReadingPoolScope) {
  const home = path.resolve(scope.workspace);
  return `${process.platform === "win32" ? home.toLowerCase() : home}|${scope.projectId}`;
}
export function validateReadingPool(value: unknown): ReadingPoolScope[] {
  const v = value as { version: number; scopes: ReadingPoolScope[] };
  if (!v || v.version !== 1 || !Array.isArray(v.scopes) || v.scopes.length > 128
    || Object.keys(v).some(key => !["version", "scopes"].includes(key))) throw new Error("Invalid bounded reading pool settings.");
  for (const scope of v.scopes) if (!scope || typeof scope.workspace !== "string" || scope.workspace.length > 1000
    || !path.isAbsolute(scope.workspace) || !/^[A-Za-z0-9_-]{1,100}$/.test(scope.projectId)
    || typeof scope.fastOnly !== "boolean" || Object.keys(scope).some(key => !["workspace", "projectId", "fastOnly"].includes(key))) throw new Error("Invalid reading pool scope.");
  if (new Set(v.scopes.map(readingPoolKey)).size !== v.scopes.length) throw new Error("Duplicate reading pool scope.");
  return v.scopes;
}
export async function readReadingPool(file: string) {
  const stat = await lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 100_000) throw new Error("Choose ordinary bounded reading pool settings.");
  return validateReadingPool(JSON.parse(await readFile(file, "utf8")));
}
export function updateReadingPool(scopes: ReadingPoolScope[], wanted: ReadingPoolScope, remove = false, setMode = false) {
  validateReadingPool({ version: 1, scopes }); validateReadingPool({ version: 1, scopes: [wanted] });
  const key = readingPoolKey(wanted), exists = scopes.some(scope => readingPoolKey(scope) === key);
  const next = remove ? scopes.filter(scope => readingPoolKey(scope) !== key) : exists ? setMode ? scopes.map(scope => readingPoolKey(scope) === key ? wanted : scope) : scopes : [...scopes, wanted];
  validateReadingPool({ version: 1, scopes: next }); return next;
}
/** One JS runtime, existing per-home/per-project save guards and SSH channels.
 * Removal/mode changes abort the loop then await any guarded pass; never kill it.
 */
export function sharedReadingPool(run: (scope: ReadingPoolScope, signal: AbortSignal) => Promise<void>,
  enabled: (scope: ReadingPoolScope) => Promise<boolean>, pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))) {
  const active = new Map<string, { scope: ReadingPoolScope; controller: AbortController; work: Promise<void>; done: boolean }>();
  return {
    async reconcile(scopes: ReadingPoolScope[]) {
      validateReadingPool({ version: 1, scopes });
      const desired = new Map(scopes.map(scope => [readingPoolKey(scope), scope]));
      const removed=[...active].filter(([key,task])=>!desired.has(key)||desired.get(key)!.fastOnly!==task.scope.fastOnly);
      // Stop every retiring loop before waiting: a busy first scope must not
      // leave all other scopes starting new passes throughout a safe drain.
      for(const [,task] of removed)task.controller.abort();
      await Promise.all(removed.map(async([key,task])=>{await task.work;active.delete(key);}));
      for (const [key, scope] of desired) {
        if (active.get(key)?.done) active.delete(key);
        if (active.has(key) || !await enabled(scope)) continue;
        const controller = new AbortController(), task = { scope, controller, done: false, work: Promise.resolve() };
        task.work = Promise.resolve().then(() => run(scope, controller.signal)).catch(() => undefined).finally(() => { task.done = true; });
        active.set(key, task); await pause(400);
      }
    },
    status() { return [...active.values()].map(task => ({ ...task.scope, running: !task.done })); },
    async close() { for (const task of active.values()) task.controller.abort(); await Promise.all([...active.values()].map(task => task.work)); active.clear(); },
  };
}
