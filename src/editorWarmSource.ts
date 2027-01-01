import type {SourceFile} from "./editorSource";
import type {ProjectDocument} from "./types";

// Only saved, revision-matched snapshots. Draft recovery and save guards
// still run in the editor on every mount, including a warm open.
const files=new Map<string,SourceFile>();
const reads=new Map<string,Promise<SourceFile>>();
function keyFor(paper:ProjectDocument,file:string){
  return JSON.stringify([paper.project.id,paper.project.mainFile,paper.revision,file]);
}
export function rememberSource(paper:ProjectDocument,value:SourceFile){
  if(!paper.revision||value.revision!==paper.revision||value.mainFile!==paper.project.mainFile||value.source.length>2_000_000)return;
  const key=keyFor(paper,value.file);
  files.delete(key);
  files.set(key,value);
  if(files.size>2)files.delete(files.keys().next().value!);
}
export function cachedEditorSource(paper:ProjectDocument,file:string){
  return files.get(keyFor(paper,file));
}
export function readEditorSource(paper:ProjectDocument,file:string,fresh=false){
  const key=keyFor(paper,file);
  if(!fresh){
    const saved=files.get(key);
    if(saved)return Promise.resolve(saved);
    const pending=reads.get(key);
    if(pending)return pending;
  }
  const request=fetch(`/api/paperfocus/document?projectId=${encodeURIComponent(paper.project.id)}&sourceFile=${encodeURIComponent(file)}`)
    .then(async response=>{
      const value=await response.json() as SourceFile & {error?:string};
      if(!response.ok||typeof value.source!=="string")throw Error(value.error||"Could not open this LaTeX file.");
      if(value.file!==file||value.mainFile!==paper.project.mainFile)throw Error("The manuscript changed while opening this file. Reopen it from the project folder.");
      rememberSource(paper,value);
      return value;
    }).finally(()=>{if(reads.get(key)===request)reads.delete(key)});
  reads.set(key,request);
  return request;
}
