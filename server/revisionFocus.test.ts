import {test} from "node:test";
import assert from "node:assert/strict";
import {lineDiff} from "../src/lineDiff.ts";
import {coverage,focusedRows} from "../src/revisionFocus.ts";
import type {ProjectDocument,AttentionTask} from "../src/types.ts";

const p={id:"p",nodeId:"n",text:"Old result for all samples.",file:"main.tex"};
const task={id:"c",status:"queued",review:{kind:"comment",quote:"Old result",body:"Clarify"},sourceSnapshot:{projectId:"test",rootFile:p.file,paragraphs:[p]}} as AttentionTask;
const doc={project:{id:"test",mainFile:p.file},paragraphs:[p]} as ProjectDocument;
test("coverage separates edits to the quote, surrounding text, moved and uncertain passages",()=>{
  const tasks=[task,{...task,status:"reviewed"},{...task,review:{...task.review,replyTo:"c"}},{...task,sourceSnapshot:{...task.sourceSnapshot,rootFile:"other.tex"}}] as AttentionTask[];
  assert.deepEqual(coverage(doc,tasks,{}).map(r=>r.state),["Unchanged"]);
  assert.equal(coverage(doc,tasks,{p:"New result for all samples."})[0].state,"Passage edited");
  assert.equal(coverage(doc,tasks,{p:"Old result for some samples."})[0].state,"Nearby edit");
  assert.equal(coverage(doc,tasks,{p:"Unrelated material."})[0].state,"Check location");
  assert.equal(coverage({...doc,paragraphs:[{...p,id:"new"}]},tasks,{})[0].state,"Unchanged");
  assert.equal(coverage({...doc,paragraphs:[]},tasks,{})[0].state,"Check location");
  assert.equal(task.status,"queued");
});
test("focused changes follow nested displays, distinguish prose, include deleted assumptions",()=>{
  const old=String.raw`\begin{lemma}
Assume continuity.
\end{lemma}
\begin{proof}
\begin{align}
a &= 1
\end{align}
So $x$ converges.
\end{proof}
A $y$ value.
% \begin{proof}
After.
`;
  const d=lineDiff(old,old.replace("Assume continuity.\n","").replace("1","2").replace("So","Then").replace("$y$","$z$").replace("After.","End."));
  const rows=d.rows.flatMap(([a,b],i)=>a===null||b===null||d.a[a]!==d.b[b]?[i]:[]);
  const lines=(f:Parameters<typeof focusedRows>[2])=>focusedRows(d,rows,f,[],p.file).map(i=>d.a[d.rows[i][0]!]);
  assert.deepEqual(lines("math"),["a &= 1","A $y$ value."]);
  assert.deepEqual(lines("proof"),["a &= 1","So $x$ converges."]);
  assert.deepEqual(lines("statement"),["Assume continuity."]);
});
test("comment, checkpoint and approved filters use source anchors and preserve full navigation",()=>{
  const d=lineDiff(p.text+"\na\nb\nc\nelse", "New result for all samples.\na\nb\nc\nmore");
  const rows=[0,4],now=[{...p,text:d.b[0]}];
  assert.deepEqual(focusedRows(d,rows,"comment",[task],p.file),[0]);
  assert.deepEqual(focusedRows(d,rows,"unread",[],p.file,[p],now),[0]);
  assert.deepEqual(focusedRows(d,rows,"approved",[{...task,writing:{kind:"paragraph",decision:"accepted",curatedText:p.text}} as AttentionTask],p.file),[0]);
  assert.deepEqual(focusedRows(d,rows,"all",[],p.file),[0,4]);
});
