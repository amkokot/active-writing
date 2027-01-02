import test from "node:test";
import assert from "node:assert/strict";
import {pdfComment,type PdfQuote} from "../src/pdfComment.ts";
import {pageKey,pdfRanges,compactText} from "../src/previewComments.ts";
import {previewComments} from "../src/previewComments.ts";
import {reviewCommentTarget,reviewCommentSourceJump} from "../src/review.ts";
import {blankReviewStore,mergeCommentStores} from "./syncComments.ts";
import type {ProjectDocument} from "../src/types.ts";

const doc={
  project:{id:"trial",mainFile:"paper.tex"},revision:"1",
  nodes:[{id:"s",title:"Results",kind:"section",depth:0,paragraphIds:["p"]}],
  paragraphs:[{id:"p",nodeId:"s",file:"result.tex",text:"Page 1 contains the new estimate of our sample mean. Page 2 contains the new estimate of our sample mean."}]
} as unknown as ProjectDocument;
const quote:PdfQuote={copy:"current",text:"new estimate",page:2,before:"Page 2 contains the ",after:" of our sample mean.",x:20,y:90};
test("one thread retains three source passages across PDF pages and comment sync",()=>{
  const paragraphs=["Before. The first estimate.","We refine the fit.","Finally compute the error. After."].map((text,i)=>({...doc.paragraphs[0],id:"p"+i,text}));
  const paper={...doc,paragraphs,nodes:[{...doc.nodes[0],paragraphIds:paragraphs.map(p=>p.id)}]};
  const parts=["The first estimate. 4","Running title We refine the fit. Finally compute the error."].map((text,i)=>({text,page:4+i,start:0,end:text.length,key:pageKey(text)}));
  const task=pdfComment(paper,{},{...quote,page:4,text:parts.map(p=>p.text).join(" "),anchor:{...parts[0],parts}});
  const empty=blankReviewStore();
  const merged=mergeCommentStores("trial",empty,empty,{...empty,revision:1,attentionTasks:[task]});
  const tasks=merged.store.attentionTasks;
  assert.equal(tasks.length,1);
  assert.deepEqual(tasks[0].sourceSnapshot?.commentSpans?.map(s=>s.quote),["The first estimate.","We refine the fit.","Finally compute the error."]);
  assert.deepEqual(previewComments(tasks,[],"trial","paper.tex").map(m=>m.paragraphId),["p0","p1","p2"]);
});
test("one PDF comment highlights both page fragments without the folio or running head",()=>{
  const raw=["Earlier words. new estimate 7","Running title 8 of our sample mean. Next"];
  const parts=raw.map((page,i)=>{
    const start=i?0:page.indexOf("new"),end=i?page.indexOf(" Next"):page.length;
    return {start,end,page:7+i,key:pageKey(page),text:page.slice(start,end)};
  });
  const anchor={...parts[0],parts};
  const task=pdfComment(doc,{p:"Earlier words. new estimate of our sample mean. Next"},{...quote,page:7,
    text:parts.map(p=>p.text).join(" "),before:"Earlier words. ",after:" Next",anchor});
  const pdf=task.sourceSnapshot!.pdfSelection!;
  assert.equal(pdf.text,"new estimate of our sample mean.");
  for(const i of [1,0]){
    const match=pdfRanges(raw[i],7+i,"current")({id:task.id,paragraphId:"p",active:true,typeset:false,
      quote:compactText(pdf.text),before:"",after:"",pdf,location:anchor})!;
    assert.equal(raw[i].slice(match.start,match.end),i?"of our sample mean.":"new estimate");
  }
});
test("PDF comment uses nearby words to distinguish repeated TeX and survives comment sync",()=>{
  const task=pdfComment(doc,{},quote);
  assert.equal(reviewCommentTarget(task,doc)?.start,doc.paragraphs[0].text.lastIndexOf("new estimate"));
  const empty=blankReviewStore();
  const merged=mergeCommentStores("trial",empty,empty,{...empty,revision:1,attentionTasks:[task]});
  assert.deepEqual(merged.held,[]);
  assert.equal(merged.store.attentionTasks[0].sourceSnapshot?.pdfSelection?.page,2);
  assert.throws(()=>pdfComment(doc,{}, {...quote,before:"",after:""}),/Several/);
});
test("an exact PDF selection includes punctuation on both sides in the source",()=>{
  const task=pdfComment(doc,{p:"Another (result!) appears there."},{...quote,text:"(result!)",before:"Another ",after:" appears there."});
  assert.equal(task.review?.kind==="comment"&&task.review.quote,"(result!)");
});
test("earlier PDF wording is retained and a changed LaTeX match permits navigation only",()=>{
  const task=pdfComment(doc,{},{...quote,copy:"earlier",text:"previous",after:" estimate of our sample mean."});
  assert.equal(task.sourceSnapshot?.pdfSelection?.text,"previous");
  assert.equal(task.review?.kind==="comment"&&task.review.quote,"new");
  assert.equal(reviewCommentTarget(task,doc),undefined);
  assert.equal(reviewCommentSourceJump(task,doc)?.paragraphOffset,doc.paragraphs[0].text.lastIndexOf("new"));
});
