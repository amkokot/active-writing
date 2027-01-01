import test from "node:test";
import assert from "node:assert/strict";
import {notation} from "../src/manuscriptStudy.ts";

const manuscript=(...texts)=>({paragraphs:texts.map((text,id)=>({text,id}))});

test("notation search ranks introductions and respects TeX command boundaries",()=>{
  const doc=manuscript("\\alpha is small","Let $\\alpha_i$ be given","\\alphabet");
  assert.deepEqual(notation(doc,"$\\alpha$").map(row=>row.id),[1,0]);
});

test("notation excerpts use original offsets even far inside a paragraph",()=>{
  const doc=manuscript("Example text. ".repeat(100)+"$x _ {i}$", "extra text", "\\x");
  const hits=notation(doc,"x");
  assert.equal(hits.length,1);
  const [row]=notation(doc,"x_{i}");
  assert.equal(row.body.slice(...row.match),"x _ {i}");
});
