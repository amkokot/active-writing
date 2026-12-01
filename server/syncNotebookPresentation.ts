// Rebase notebook display choices, never infer competing scientific edits.
import path from 'node:path';
import {canonical,syncHash} from './syncProtocol.ts';
import {privateSyncPath,readSyncBytes} from './deviceSync.ts';
import {projectDataPath} from './projectStorage.ts';
import {saveImmutableSyncArtifact} from './syncStaging.ts';
import {validateExperimentNotebook,type ExperimentNotebook} from '../src/experiments.ts';
const fields=['title','pinned','highlighted','suppressed','folder','featuredOutput'] as const;
const equal=(a:unknown,b:unknown)=>canonical({value:a})===canonical({value:b});
function stripped(nb:ExperimentNotebook){const copy=structuredClone(nb);for(const cell of copy.cells){for(const key of fields)if(cell.metadata.paperfocus)delete cell.metadata.paperfocus[key];if(cell.metadata.paperfocus&&!Object.keys(cell.metadata.paperfocus).length)delete cell.metadata.paperfocus;}return copy;}
export function mergeNotebookPresentation(base:ExperimentNotebook,left:ExperimentNotebook,right:ExperimentNotebook):ExperimentNotebook|undefined{
 for(const nb of [base,left,right])validateExperimentNotebook(nb);
 const leftOnly=equal(stripped(base),stripped(left)),rightOnly=equal(stripped(base),stripped(right));
 if(!leftOnly&&!rightOnly)return;
 const result=structuredClone(leftOnly?right:left),l=new Map(left.cells.map(c=>[c.id,c])),r=new Map(right.cells.map(c=>[c.id,c]));
 for(const old of base.cells){
  const lc=l.get(old.id),rc=r.get(old.id),out=result.cells.find(c=>c.id===old.id);
  if(!lc||!rc||!out||lc.cell_type!==old.cell_type||rc.cell_type!==old.cell_type)return;
  for(const key of fields){
   const b=old.metadata.paperfocus?.[key],a=lc.metadata.paperfocus?.[key],c=rc.metadata.paperfocus?.[key];
   let value:unknown;if(equal(a,c))value=a;else if(equal(a,b))value=c;else if(equal(c,b))value=a;else return;
   if(value===undefined){if(out.metadata.paperfocus)delete out.metadata.paperfocus[key];}
   else{out.metadata.paperfocus??={};Object.assign(out.metadata.paperfocus,{[key]:value});}
  }
  if(out.metadata.paperfocus&&!Object.keys(out.metadata.paperfocus).length)delete out.metadata.paperfocus;
 }
 validateExperimentNotebook(result);return result;
}
export async function rememberReadingNotebook(home:string,id:string,digest:string,nb:ExperimentNotebook){
 validateExperimentNotebook(nb);const raw=Buffer.from(canonical(nb));if(syncHash(raw)!==digest)throw Error('Notebook baseline checksum differs.');
 await saveImmutableSyncArtifact(await privateSyncPath(home,`reading/${id}/notebook-bases/${digest}.json`,true),raw,5_000_000);
}
export async function readingNotebookBase(home:string,id:string,owner:string,digest:string){
 if(!/^[a-f0-9]{64}$/.test(digest)||! /^[A-Za-z0-9_-]{1,64}$/.test(owner))return;
 for(const file of [await privateSyncPath(home,`reading/${id}/notebook-bases/${digest}.json`),path.join(projectDataPath(home,id),'experiments',owner,'notebook.previous.ipynb')])try{
  const nb=JSON.parse((await readSyncBytes(file,24*1024**2)).toString());validateExperimentNotebook(nb);
  if(syncHash(canonical(nb))===digest)return nb as ExperimentNotebook;
 }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
}
