import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {projectStorage} from "./projectStorage.ts";
import {guardedTarget,saveGuardedFile,guardedFileHash} from "./guardedFile.ts";
import {parseProject} from "./projects.ts";
import {readSourceDraftCopies,saveSourceDraftCopy,validateSourceDraftCopy} from "./sourceDrafts.ts";
import type {SourceDraftCopy} from "../src/sourceRefresh.ts";

const hash=(value:string)=>createHash("sha256").update(value).digest("hex");
async function requestFile(home:string,id:string,root:string){
  const {folder}=await projectStorage(home,id);
  return {folder,name:"source-drafts/internal-"+hash(root)+".json"};
}
export async function recoveryRequest(home:string,id:string,root:string,commit=false){
  const doc=await parseProject(home,id,true);
  if(doc.project.mainFile!==root)throw Error("Choose the project's current manuscript.");
  const {folder,name}=await requestFile(home,id,root);
  const target=await guardedTarget(folder,name,true);
  const prior=await guardedFileHash(folder,name,20000);
  if(commit)await saveGuardedFile(folder,name,prior,Buffer.from(JSON.stringify({version:1,root,action:"settle-identical",requestedAt:new Date().toISOString()})),20000);
  let request=null;
  try{request=JSON.parse(await readFile(target,"utf8"))}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e}
  return {projectId:id,root,request,copies:await readSourceDraftCopies(home,id)};
}
export function identicalRecovery(copy:SourceDraftCopy,doc:{project:{id:string;mainFile:string};paragraphs:Array<{file?:string;text:string}>}){
  return copy.projectId===doc.project.id && copy.rootFile===doc.project.mainFile &&
    copy.drafts.every(d=>!!d.draftText.trim() &&
      doc.paragraphs.filter(p=>(!d.file || p.file===d.file) && p.text===d.draftText).length===1);
}
// This only archives and acknowledges already-saved text. It never writes TeX.
export async function exchangeDraftRecovery(home:string,data:unknown){
  validateSourceDraftCopy(data);
  const copy=data as SourceDraftCopy;
  const doc=await parseProject(home,copy.projectId,true);
  if(doc.project.mainFile!==copy.rootFile)throw Error("Manuscript changed. Draft retained in browser.");
  const copies=await readSourceDraftCopies(home,copy.projectId);
  const same=(c:SourceDraftCopy)=>c.rootFile===copy.rootFile && c.baseRevision===copy.baseRevision &&
    JSON.stringify(c.drafts)===JSON.stringify(copy.drafts);
  const saved=copies.find(same)??await saveSourceDraftCopy(home,copy.projectId,copy);
  const {folder,name}=await requestFile(home,copy.projectId,copy.rootFile);
  let request;
  const expected=await guardedFileHash(folder,name,20000);
  try{request=JSON.parse(await readFile(await guardedTarget(folder,name),"utf8"))}
  catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e}
  const settle=request?.action==="settle-identical" && request.root===copy.rootFile && identicalRecovery(copy,doc);
  const ack=(data as {acknowledgment?:{copyId?:string;revision?:string}}).acknowledgment;
  const acknowledged=ack?.copyId && copies.find(c=>c.id===ack.copyId && same(c));
  if(ack && settle && (ack.copyId===saved.id || acknowledged) && ack.revision===doc.revision) {
    await saveGuardedFile(folder,name,expected,Buffer.from(JSON.stringify({...request,
      acknowledgedAt:new Date().toISOString(),copyId:ack.copyId,revision:doc.revision})),20000);
  }
  return {copyId:saved.id,revision:doc.revision,settle};
}
