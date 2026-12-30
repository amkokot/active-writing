import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,readFile,writeFile,rm} from "node:fs/promises";
import path from "node:path";
import {tmpdir} from "node:os";
import {registerProject,editableProject,readSourceFile,saveEdits} from "./projects.ts";
import {matching,searchSources,sourcePatch,tokenAt,type Query} from "../src/sourceTools.ts";
import {expandView,foldView,foldRange,mapOffset,multipleEdit,occurrence} from "../src/plainOperations.ts";
import {plainChanges} from "../src/plainChanges.ts";
import {lineCommand,pairedNames} from "../src/lineCommands.ts";
import {inspectTex,notation,since,trace} from "../src/manuscriptStudy.ts";
import type {ProjectDocument} from "../src/types.ts";

test("source tools line movement respects whole selections and end of file",()=>{
  const s="one\ntwo\nthree";
  for(const [a,b,action,want] of [[0,4,"down","two\none\nthree"],[4,6,"up","two\none\nthree"],[8,13,"remove","one\ntwo"],[4,8,"copyDown","one\ntwo\ntwo\nthree"],[4,4,"remove","one\nthree"]] as const){
    const r=lineCommand(s,{start:a,end:b},action)!;
    assert.equal(s.slice(0,r.from)+r.value+s.slice(r.to),want);
  }
  const math="\\begin{align}\n\\begin{split}x\\end{split}\n% \\end{align}\n\\end{align}";
  assert.equal(pairedNames(math,8)?.[0].start,math.lastIndexOf("align"));
  assert.equal(pairedNames(math,math.indexOf("split"))?.[0].start,math.lastIndexOf("split"));
  assert.equal(pairedNames("\\begin{a}\\end{b}",7),undefined);
});
test("source tools distinguish introductions, proof references, citations and reading changes",()=>{
  const doc={nodes:[{id:"th",kind:"theorem",title:"Result"},{id:"pr",kind:"proof",proofFor:["th"]},{id:"s",kind:"section",title:"Other"}],
    labels:[{key:"a",nodeId:"th",paragraphId:"1"},{key:"b",nodeId:"s",paragraphId:"3"}],
    paragraphs:[{id:"1",nodeId:"th",text:"Let \\mathcal{P} denote a family."},{id:"2",nodeId:"pr",text:"By \\ref{b}."},{id:"3",nodeId:"s",text:"See \\eqref{a}."}]} as ProjectDocument;
  assert.equal(notation(doc,"\\mathcal{P}")[0].title,"Possible introduction");
  assert.deepEqual(trace(doc,"1").map(x=>x.note),["b","a"]);
  const files=[{file:"x.tex",source:"Theorem 4.1\n\\cite{missing}\n% \\cite{ignored}\n\\begin{figure}\\label{a}\\end{figure}\n\\ref{a}"}];
  assert.deepEqual(inspectTex(files,doc).map(x=>x.line).sort(),[1,2]);
  assert.equal(since(doc.paragraphs,doc).length,0);
  const previous=[{...doc.paragraphs[0],text:"Old"},doc.paragraphs[1],{id:"0",text:"Removed",nodeId:"th"}];
  assert.deepEqual(since(previous,doc).map(x=>[x.before?.id,x.now?.id]),[["1","1"],[undefined,"3"],["0",undefined]]);
});

test("source tools fold nested environments without serializing markers",()=>{
  const text="\\section{A}\n\\begin{proof}\nA long hidden argument.\n\\end{proof}\nMore.\n% \\section{ignore}\n\\section{B}\nLast.";
  const cursor=(at:number)=>({start:at,end:at});
  const section=foldRange(text,cursor(2))!,proof=foldRange(text,cursor(text.indexOf("hidden")))!;
  assert.equal(section.end,text.indexOf("\\section{B}"));
  assert.equal(text.slice(proof.start,proof.end),"\nA long hidden argument.\n");
  const folds=[{...proof,token:"⟪…⟫",hidden:text.slice(proof.start,proof.end)}];
  const view=foldView(text,folds);
  assert.equal(mapOffset(folds,view.indexOf("More")),text.indexOf("More"));
  assert.equal(mapOffset(folds,text.indexOf("More"),false),view.indexOf("More"));
  assert.equal(expandView("new "+view+"!",folds)?.source,"new "+text+"!");
  assert.equal(expandView(view.replace("⟪…⟫",""),folds),undefined);
  assert.equal(expandView(view+"⟪…⟫",folds),undefined);
});
test("source tools preserve cursor order across wrap, replacements and Unicode deletion",()=>{
  const text="aa xx aa",ranges=[{start:6,end:8}];
  ranges.push(occurrence(text,ranges)!);
  const edit=multipleEdit(text,ranges,"b")!;
  assert.equal(edit.insert,"b xx b");
  assert.deepEqual(edit.next,[{start:6,end:6},{start:1,end:1}]);
  assert.equal(multipleEdit("🐈 x 🐈",[{start:2,end:2},{start:7,end:7}],"",-1)?.insert," x ");
  assert.equal(occurrence(text,ranges),undefined);
});
test("source tools restore separated changes including the final newline",()=>{
  for(const [a,b] of [["a\nb\nc\n","b\nx\nc\nz"],["a",""],["","b"],["one\n","one"]]){
    let restored=b;
    for(const h of plainChanges(a,b).reverse()){
      assert.equal(restored.slice(h.start,h.start+h.after.length),h.after);
      restored=restored.slice(0,h.start)+h.before+restored.slice(h.start+h.after.length);
    }
    assert.equal(restored,a);
  }
});

const main=String.raw`\documentclass{article}
\newcommand{\risk}{R}
\begin{document}
\section{Result}\label{sec:old}
\input{other}
\end{document}`;
const other=String.raw`\cref{sec:old, sec:older} and \eqref{sec:old}. $\risk + \riskier$.
% \ref{sec:old}
\verb|\ref{sec:old}|
\begin{verbatim}
\label{sec:old}
\end{verbatim}
\hyperref[sec:old]{Here}`;
const query:Query={mode:"rename",term:"sec:old",replacement:"sec:new",sensitive:true,regex:false,whole:false};
const pages=[main,other].map((source,i)=>({file:i?"other.tex":"main.tex",mainFile:"main.tex",source,revision:"test",positions:[]}));
test("source tools rename direct uses across files without touching prose, longer keys, literal examples or inactive manuscripts",async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),"aw-source-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const paper=path.join(dir,"paper");
  await mkdir(paper);
  for(const p of pages)await writeFile(path.join(paper,p.file),p.source);
  await writeFile(path.join(paper,"draft.tex"),main);
  const project=await registerProject(dir,"paper");
  const parsed=await editableProject(dir,project.id);
  const sources=await Promise.all(parsed.sourceFiles!.map(f=>readSourceFile(dir,project.id,f)));
  const hits=searchSources(sources,query);
  assert.deepEqual(hits.map(h=>h.line),[4,1,1,7]);
  const {paragraphEdits,sourceRanges}=sourcePatch(sources,hits);
  const save=()=>saveEdits(dir,project.id,paragraphEdits,parsed.revision,sourceRanges,project.mainFile);
  await writeFile(path.join(paper,"other.tex"),other+" changed");
  await assert.rejects(save,/changed/);
  assert.equal(await readFile(path.join(paper,"main.tex"),"utf8"),main);
  await writeFile(path.join(paper,"other.tex"),other);
  const fresh=await editableProject(dir,project.id);
  await saveEdits(dir,project.id,paragraphEdits,fresh.revision,sourceRanges,project.mainFile);
  assert.equal(await readFile(path.join(paper,"draft.tex"),"utf8"),main);
  assert.equal(await readFile(path.join(paper,"main.tex"),"utf8"),main.replace("sec:old","sec:new"));
  assert.equal(await readFile(path.join(paper,"other.tex"),"utf8"),other.replace("sec:old,","sec:new,").replace("eqref{sec:old}","eqref{sec:new}").replace("[sec:old]","[sec:new]"));
});
test("source tools distinguish macro tokens, missing labels and conflicting names",()=>{
  assert.equal(tokenAt(other,other.indexOf("risk")+2),"\\risk");
  assert.deepEqual(searchSources(pages,{...query,mode:"issues"}).map(t=>t.text),["sec:older"]);
  assert.deepEqual(searchSources(pages,{...query,term:"\\risk",replacement:"\\loss"}).map(t=>t.kind),["Macro","Use"]);
  assert.throws(()=>searchSources(pages,{...query,replacement:"sec:older"}),/already/);
  assert.throws(()=>searchSources([...pages,pages[0]],query),/exactly/);
});
test("source tools honor regex captures, exact selections and matching environments",()=>{
  const results=searchSources(pages,{...query,mode:"find",term:"sec:(old)",regex:true,whole:true,replacement:"new-$1"});
  assert.ok(results.length>0&&results.every(h=>h.replacement==="new-old"));
  assert.deepEqual(Object.values(sourcePatch(pages,[results[0]]).paragraphEdits),["new-old"]);
  assert.equal(matching(main,main.indexOf("begin"))?.start,main.indexOf("\\end"));
  assert.equal(matching(main,main.indexOf("end{"))?.start,main.indexOf("\\begin"));
  assert.equal(matching("x_{a{b}}",5)?.start,6);
  const interval=String.raw`\begin{proof} $x\in (0,1]$ \end{proof}`;
  assert.equal(matching(interval,1)?.start,interval.indexOf("\\end"));
  assert.equal(tokenAt("\\loss",0),"\\loss");
  assert.deepEqual(searchSources(pages,{...query,mode:"symbols",term:""}).map(t=>t.text),["\\risk","sec:old"]);
  const example=String.raw`\crefname{sec:old}{section}{sections} \ref{sec:old other}`;
  assert.equal(searchSources([...pages,{...pages[1],file:"example.tex",source:example}],query).length,4);
});
