import {test} from "node:test";
import assert from "node:assert/strict";
import {sourceIndex,sourceForDisk,savedFileIndex} from "../src/editorSource.ts";
import {indentLines} from "../src/lineCommands.ts";
import {mkdtemp,mkdir,readFile,writeFile,rm} from "node:fs/promises";
import path from "node:path";
import {tmpdir} from "node:os";
import {registerProject,publicDocument,readSourceFile,saveEdits} from "./projects.ts";
import type {ProjectDocument} from "../src/types.ts";

test("PDF, heading, command and paragraph locations follow native offsets in included files",()=>{
  const file="ch2.tex",source="% comment\r\n\\section{Two}\r\n\r\nA\r\nlong proof.\r\n";
  const start=source.indexOf("A"),end=source.lastIndexOf(".");
  const paper={nodes:[{id:"s",sourceOpening:{file,start:source.indexOf("\\"),end:start}}]} as ProjectDocument;
  const index=sourceIndex({file,source,revision:"1",mainFile:"main.tex",positions:[{nodeId:"s",paragraphId:"p",start,end}]});
  const native=source.replaceAll("\r\n","\n");
  assert.equal(index.locate(paper,{nodeId:"s",command:"opening"}),native.indexOf("\\"));
  assert.equal(index.locate(paper,{paragraphId:"p",paragraphOffset:3}),native.indexOf("long"));
  assert.equal(index.locate(paper,{command:"closing",sourceOffset:end}),native.indexOf("."));
  assert.equal(index.locate(paper,{sourceOffset:native.indexOf(".")}),native.indexOf("."));
  assert.equal(index.at(native.indexOf("proof"))?.start,native.indexOf("A"));
  assert.equal(index.locate(paper,{paragraphId:"elsewhere"}),undefined);
});

test("unrelated line endings survive edits, insertions, deletes and undo",()=>{
  const base="π\r\nabc\r\ndef\nxyz\r\n";
  assert.equal(sourceForDisk(base,"π\nabc\ndef\nxyz\n"),base);
  assert.equal(sourceForDisk(base,"π\nabc\nd\ne\nxyz\n"),"π\r\nabc\r\nd\r\ne\nxyz\r\n");
  assert.equal(sourceForDisk(base,"πabc\ndef\nxyz\n"),"πabc\r\ndef\nxyz\r\n");
  assert.equal(sourceForDisk(base,""),"");
  assert.equal(sourceForDisk(base,"π\nabc\ndef\nxyz\n\n"),base+"\r\n");
});

test("indent selection excludes the next line, keeps blanks and releases Tab without a selection",()=>{
  assert.deepEqual(indentLines("abc\n\ndef\nxyz",{start:1,end:9},false),{from:0,to:8,value:"  abc\n\n  def"});
  assert.equal(indentLines("a",{start:0,end:0},false),undefined);
  assert.equal(indentLines("  a\n\tb",{start:0,end:6},true)?.value,"a\nb");
});

test("included file save receipt yields the same index as a reopen after a paragraph split",async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),"aw-editor-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const root=path.join(dir,"paper"),file="results.tex";
  await mkdir(root);
  const main="\\documentclass{article}\n\\begin{document}\n\\input{results}\n\\end{document}\n";
  await writeFile(path.join(root,"main.tex"),main);
  await writeFile(path.join(root,file),"\\section{Result}\r\nFirst.\r\n");
  const project=await registerProject(dir,"paper");
  const before=await readSourceFile(dir,project.id,file);
  const text=before.source+"\r\nSecond.\r\n",id="raw:"+file;
  const after=await saveEdits(dir,project.id,{[id]:text},before.revision,
    [{paragraphId:id,file,start:0,end:before.source.length,text:before.source}],before.mainFile);
  const index=savedFileIndex(before,text,publicDocument(after),after.saveAcknowledgement);
  assert.deepEqual(index,await readSourceFile(dir,project.id,file));
  assert.equal(index?.positions.length,2);
  assert.equal(savedFileIndex(before,text+"x",publicDocument(after),after.saveAcknowledgement),undefined);
  assert.equal(await readFile(path.join(root,"main.tex"),"utf8"),main);
});
