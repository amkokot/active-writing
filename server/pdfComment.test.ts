import test from "node:test";
import assert from "node:assert/strict";
import {pdfComment,type PdfQuote} from "../src/pdfComment.ts";
import {reviewCommentTarget,reviewCommentSourceJump} from "../src/review.ts";
import {blankReviewStore,mergeCommentStores} from "./syncComments.ts";
import type {ProjectDocument} from "../src/types.ts";

const doc={
  project:{id:"trial",mainFile:"paper.tex"},revision:"1",
  nodes:[{id:"s",title:"Results",kind:"section",depth:0,paragraphIds:["p"]}],
  paragraphs:[{id:"p",nodeId:"s",file:"result.tex",text:"Page 1 contains the new estimate of our sample mean. Page 2 contains the new estimate of our sample mean."}]
} as unknown as ProjectDocument;
const quote:PdfQuote={copy:"current",text:"new estimate",page:2,before:"Page 2 contains the ",after:" of our sample mean.",x:20,y:90};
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
