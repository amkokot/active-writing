import {test} from "node:test";
import assert from "node:assert/strict";
import {pageKey,pdfRanges,commentMatch, compactText, previewComments} from "../src/previewComments.ts";
import type {AttentionTask} from "../src/types.ts";

function task(text:string, quote=text, id="c") {
  const start = text.lastIndexOf(quote);
  return {id,status:"queued",review:{kind:"comment",quote,start,end:start+quote.length},
    sourceSnapshot:{projectId:"p",rootFile:"a.tex",focusParagraphId:"b",paragraphs:[{id:"b",nodeId:"n",text}]}} as AttentionTask;
}
const mark = (item: AttentionTask) => previewComments([item],[],"p","a.tex")[0];

test("preview comments follow roots, relocated blocks and drafts without duplicating replies",()=>{
  const saved=task("Saved"), resolved=task("Closed"), reply=task("Reply"), draft=task("New","New","d");
  resolved.status="reviewed";
  if(reply.review?.kind==="comment")reply.review.replyTo="c";
  assert.deepEqual(previewComments([saved],[],"p","other.tex"),[]);
  assert.deepEqual(previewComments([saved],[],"other","a.tex"),[]);
  const marks=previewComments([saved,resolved,reply],[draft],"p","a.tex",undefined,{newBlock:[saved]});
  assert.deepEqual(marks.map(m=>[m.paragraphId,m.active]),[["newBlock",false],["b",true]]);
  assert.deepEqual(previewComments([saved],[],"p","a.tex",undefined,{}),[]);
});

test("preview matches TeX emphasis across ligatures and hyphenated PDF text with original offsets",()=>{
  const source="An \\emph{efficient} estimator", output="1. An eﬃcient esti-\nmator.";
  const offsets:number[]=[];
  const found=commentMatch(compactText(output,offsets),mark(task(source)),false)!;
  assert.equal(output.slice(offsets[found.start],offsets[found.end-1]+1),"An eﬃcient esti-\nmator");
});

test("a saved PDF selection picks the right identical occurrence, even for symbols alone",()=>{
  const text="x + y and x + y",start=text.lastIndexOf("+");
  const m=mark(task("x + y","+"));
  m.pdf={page:1,text:"+",copy:"current",approximate:true};
  m.location={key:pageKey(text),start,end:start+1};
  assert.deepEqual(pdfRanges(text,1,"current")(m),{start,end:start+1});
  assert.equal(pdfRanges("a "+text,1,"current")(m),undefined);
  assert.equal(pdfRanges(text,1,"earlier")(m),undefined);
  assert.equal(pdfRanges(text,1,"current")({...m,location:undefined}),undefined);
});

test("reflowed formulas preserve signs, brackets and supplementary glyph offsets",()=>{
  const q="($\\alpha_i \\leq x+y$)";
  const m=mark(task("First estimate "+q+" for the sample",q));
  const output="First estimate (αᵢ ≤ x−y) elsewhere. First estimate (αᵢ ≤ 𝑥 +\ny) for the sample.";
  const hit=pdfRanges(output,3,"current")(m)!;
  assert.equal(output.slice(hit.start,hit.end),"(αᵢ ≤ 𝑥 +\ny)");
});

test("original PDF text follows the earlier copy, while the current copy uses its own wording",()=>{
  const m=mark(task("The latest revised result appears here","revised result"));
  m.pdf={page:2,text:"(first!)",copy:"earlier",approximate:true};
  const text="(first!) The latest revised result appears here";
  for(const copy of ["current","earlier"] as const){
    const hit=pdfRanges(text,2,copy)(m)!;
    assert.equal(text.slice(hit.start,hit.end),copy==="earlier"?"(first!)":"revised result");
  }
});

test("short comment needs PDF context, ambiguous and missing matches stay unpainted",()=>{
  const m=mark(task("We next estimate the second rate of convergence","rate"));
  const page=compactText("rate. We next estimate the second rate of convergence");
  assert.equal(commentMatch(page,m,false)?.start,page.lastIndexOf("rate"));
  assert.equal(commentMatch("rate",m,false),undefined);
  assert.equal(commentMatch("rate",m,true)?.start,0);
  assert.equal(commentMatch(page+page,m,false),undefined);
  assert.equal(commentMatch("elsewhere",m,true),undefined);
});

test("two matching flanks locate typeset math without matching unrelated symbols",()=>{
  const m=mark(task("Our preferred parameter $\\alpha_i$ is statistically identifiable","$\\alpha_i$"));
  const page=compactText("Our preferred parameter αᵢ is statistically identifiable");
  const result=commentMatch(page,m,false)!;
  assert.equal(page.slice(result.start,result.end),"αi");
});

test("Greek formulas at paragraph boundaries keep their initial symbol",()=>{
  const q="$\\alpha_i$ is statistically identifiable";
  const text=compactText("αᵢ is statistically identifiable.");
  assert.deepEqual(commentMatch(text,mark(task(q)),false),{start:0,end:text.length});
});

test("a short sentence with a generated figure number matches without its source key",()=>{
  const q="See Figure~\\ref{fig:estimated_curve} for the fit.";
  const text=compactText("See Figure 7 for the fit.");
  assert.deepEqual(commentMatch(text,mark(task(q)),false),{start:0,end:text.length});
  assert.equal(commentMatch(text+text,mark(task(q)),false),undefined);
  assert.equal(commentMatch(compactText("See Figure"+"x".repeat(90)+" for the fit."),mark(task(q)),false),undefined);
});

test("selection around two printed references uses both edges",()=>{
  const q="\\cite{sample} and Figure~\\ref{fig:plot}";
  const source="Compare with "+q+" for details.";
  const text=compactText("Compare with [12] and Figure 3 for details.");
  const hit=commentMatch(text,mark(task(source,q)),false)!;
  assert.equal(text.slice(hit.start,hit.end),"12andfigure3");
});

test("a long comment spanning pages excludes the running heading and page number",()=>{
  const left="The first estimate is computed on the training sample";
  const right="and then evaluated on the validation sample";
  const m=mark(task(left+" "+right));
  const a=compactText(left), b=compactText(right);
  assert.deepEqual(commentMatch(a+"41",m,false),{start:0,end:a.length});
  assert.deepEqual(commentMatch("header42"+b,m,false),{start:8,end:8+b.length});
  assert.equal(commentMatch(a+"41",m,true),undefined);
});

test("PDF comment includes generated figure and trailing author-year citation only",()=>{
  const left="The samples come from two adjacent regions. See Figure";
  const right="for a comparison of the fitted curves";
  const m=mark(task(left+"~\\ref{fig:x} "+right+"~\\cite{a,b}."));
  const wanted=left+" 2 "+right+" (Smith, 1990; Lee, 2001).";
  const raw="Earlier sentence."+wanted+"Next paragraph.";
  const hit=pdfRanges(raw,1,"current")(m)!;
  assert.equal(raw.slice(hit.start,hit.end),wanted);
  assert.equal(pdfRanges(raw+raw,1,"current")(m),undefined);
});

test("PDF comment follows a matrix row break and a split before a numbered example",()=>{
  const left="We write the two entries of this column as ";
  const right="and now use the special case from Example";
  const tail="to obtain the desired inequality for all sample sizes.";
  const m=mark(task(left+"$\\begin{pmatrix}0\\\\n\\end{pmatrix}$ "+right+"~\\ref{example} "+tail));
  const p=left+"0𝑛",q=right+" 3.2 "+tail;
  for(const [page,text,prefix,suffix] of [[3,p,"Other words.","3"],[4,q,"Running title","Next paragraph."]] as const){
    const raw=prefix+text+suffix;
    const hit=pdfRanges(raw,page,"current")(m)!;
    assert.equal(raw.slice(hit.start,hit.end),text);
  }
});

test("PDF comment spans a citation at a page break without swallowing the running title",()=>{
  const a="The first method estimates the slopes across the neighborhood";
  const b="while the other fits a polynomial to the observations";
  const c="These estimates can be used to select a smoothing window.";
  const m=mark(task(a+"~\\cite{a}, "+b+"~\\cite{b}. "+c));
  const start=a+" (Jones, 2000), "+b+" (Smith",end="et al., 2010). "+c;
  assert.deepEqual(pdfRanges(start+"5",5,"current")(m),{start:0,end:start.length});
  assert.deepEqual(pdfRanges("Title"+end,6,"current")(m),{start:5,end:5+end.length});
});
