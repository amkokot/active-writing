import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { sharedReadingPool, validateReadingPool, updateReadingPool, type ReadingPoolScope } from "./sharedReadingPool.ts";
const scope = (projectId: string, fastOnly = false): ReadingPoolScope => ({ workspace: path.resolve("pool-fixture", projectId), projectId, fastOnly });
test("shared reader rejects broad/relative/duplicate scopes and keeps per-scope lane modes", () => {
  assert.throws(() => validateReadingPool({ version: 1, scopes: [{ ...scope("a"), workspace: "relative" }] }));
  assert.throws(() => validateReadingPool({ version: 1, scopes: [scope("a"), scope("a")] }));
  assert.throws(() => validateReadingPool({ version: 1, scopes: [{ ...scope("a"), host: "unapproved" }] }));
  assert.deepEqual(validateReadingPool({ version: 1, scopes: [scope("a"), scope("b", true)] }).map(s => s.fastOnly), [false, true]);
});
test("new-project enrollment is idempotent and preserves the existing fast/notebook modes",()=>{
 const original=[scope('a',true)],added=updateReadingPool(original,scope('b'));
 assert.deepEqual(added,[scope('a',true),scope('b',false)]);
 assert.equal(updateReadingPool(original,scope('a',false)),original,'installer does not silently change a retained lane');
 assert.deepEqual(updateReadingPool(added,scope('b'),true),original);
 assert.equal(original.length,1);
});
test("one pool retains followers without duplicates and gracefully removes a scope", async () => {
  const starts: string[] = [], stops: string[] = [];
  const pool = sharedReadingPool(async (s, signal) => {
    starts.push(s.projectId); await new Promise<void>(resolve => signal.addEventListener("abort", () => { stops.push(s.projectId); resolve(); }, { once: true }));
  }, async s => s.projectId !== "disabled", async () => undefined);
  await pool.reconcile([scope("a"), scope("b", true), scope("disabled")]);
  await pool.reconcile([scope("a"), scope("b", true)]); assert.deepEqual(starts, ["a", "b"]);
  await pool.reconcile([scope("b", true)]); assert.deepEqual(stops, ["a"]);
  assert.equal(pool.status()[0].fastOnly, true); await pool.close(); assert.deepEqual(stops, ["a", "b"]);
});
test("a mode change waits for the old guarded pass and preserves the notebook lane", async () => {
  const events: string[] = [];
  const pool = sharedReadingPool(async (s, signal) => {
    events.push(`start:${s.fastOnly}`);
    await new Promise<void>(resolve => signal.addEventListener("abort", () => queueMicrotask(() => { events.push(`saved:${s.fastOnly}`); resolve(); }), { once: true }));
  }, async () => true, async () => undefined);
  await pool.reconcile([scope("a", true)]); await pool.reconcile([scope("a", false)]);
  assert.deepEqual(events, ["start:true", "saved:true", "start:false"]); await pool.close();
});

test('removing several scopes signals all of them before waiting for the first save',async()=>{
 const scopes=[{workspace:path.resolve('one'),projectId:'one',fastOnly:true},{workspace:path.resolve('two'),projectId:'two',fastOnly:true}];
 const signalled:string[]=[];let finishFirst!:()=>void;
 const pool=sharedReadingPool(async(s,signal)=>{await new Promise<void>(resolve=>signal.addEventListener('abort',()=>{signalled.push(s.projectId);if(s.projectId==='one')finishFirst=resolve;else resolve();},{once:true}));},async()=>true,async()=>{});
 await pool.reconcile(scopes);const closing=pool.reconcile([]);await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(signalled,['one','two']);finishFirst();await closing;assert.equal(pool.status().length,0);
});

test("explicit notebook enrollment upgrades only the requested existing lane",()=>{
 const original=[scope('a',true),scope('b',true)],next=updateReadingPool(original,scope('a'),false,true);
 assert.deepEqual(next,[scope('a',false),scope('b',true)]);assert.equal(original[0].fastOnly,true);
 assert.deepEqual(updateReadingPool(next,scope('a'),false,true),next);
});
