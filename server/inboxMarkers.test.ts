import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {inboxMarkers} from "./inboxMarkers.ts";

test("separate inbox readers catch up without losing other acknowledgements", async t=>{
  const dir=await mkdtemp(join(tmpdir(),"aw-markers-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const a="a".repeat(64),b="b".repeat(64);
  const first=inboxMarkers({marks:[[a,true]]},dir).markers;
  const since=Number(first[0].seq);
  inboxMarkers({marks:[[b,true]]},dir);
  inboxMarkers({marks:[[a,false]]},dir);
  assert.deepEqual(inboxMarkers({since},dir).markers.map(m=>[m.id,m.seen]),[[b,1],[a,0]]);
  assert.throws(()=>inboxMarkers({marks:[["message text",true]]},dir));
});
