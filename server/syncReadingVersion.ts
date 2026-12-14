// A copied note-version notebook may join reading sync only through its exact
// already-shared parent, available TeX root and settled evidence. No task replay.
import path from 'node:path';
import {lstat} from 'node:fs/promises';
import {getProject} from './projects.ts';
import {projectDataPath} from './projectStorage.ts';
import {readNotebook,validateNotebookEntries,writeNotebook} from './notebookStore.ts';
import {readExperiments,writeExperiments} from './experiments.ts';
import {settledSyncEntry} from './syncConversationCollect.ts';
import {canonical,syncHash,validateSyncJson} from './syncProtocol.ts';
import {guardedTarget} from './guardedFile.ts';
import {privateSyncPath,readSyncBytes} from './deviceSync.ts';
import {saveImmutableSyncArtifact} from './syncStaging.ts';
import {withRecordLock} from './recordLock.ts';
import type {NotebookEntry} from '../src/types.ts';
import type {ExperimentNotebook} from '../src/experiments.ts';
import type {Packet} from './syncReading.ts';
export interface ReadingVersion {entry:NotebookEntry;rootHash:string}
const idPattern=/^[A-Za-z0-9_-]{1,64}$/,hashPattern=/^[a-f0-9]{64}$/;
export async function readingVersion(home:string,id:string,owner:string):Promise<ReadingVersion|undefined>{
 const entry=(await readNotebook(home,id)).entries.find(e=>(e.experimentNotebookId??e.id)===owner);
 if(!entry?.continuedFrom||!entry.manuscriptFile)return;
 try{settledSyncEntry(entry);}catch{return;}
 const {root}=await getProject(home,id);
 return {entry,rootHash:syncHash(await readSyncBytes(await guardedTarget(root,entry.manuscriptFile),1024**2))};
}
export async function adoptReadingVersion(home:string,id:string,incoming:Packet,nb:ExperimentNotebook){
 const v=incoming.versionCopy;if(!v)return false;
 validateNotebookEntries([v.entry]);settledSyncEntry(v.entry);
 if(Buffer.byteLength(JSON.stringify(v))>24000||!hashPattern.test(v.rootHash))throw Error('Invalid version notebook context.');
 const entry=v.entry,owner=incoming.item.key.slice(9),from=entry.continuedFrom;
 if(!idPattern.test(entry.id)||!idPattern.test(owner)||entry.experimentNotebookId!==owner||!entry.manuscriptFile||!from)throw Error('Version notebook ownership is invalid.');
 const {project,root}=await getProject(home,id);
 const ownerBinding=syncHash(canonical({id:entry.id,owner,root:entry.manuscriptFile}));
 const binding=syncHash(canonical([syncHash(canonical({projectId:id,createdAt:project.createdAt})),ownerBinding]));
 if(binding!==incoming.item.binding)throw Error('Version notebook binding differs.');
 if(Object.values(project.manuscriptPurposes??{}).includes('publication'))throw Error('Publication notebook adoption needs its explicit workflow.');
 const notes=await readNotebook(home,id),existing=notes.entries.find(e=>(e.experimentNotebookId??e.id)===owner);
 if(existing){if(existing.id!==entry.id||existing.manuscriptFile!==entry.manuscriptFile)throw Error('Version notebook owner already differs.');return false;}
 if(notes.entries.some(e=>e.id===entry.id))throw Error('Version conversation ID already exists.');
 const parent=notes.entries.find(e=>e.id===from.entryId&&(e.experimentNotebookId??e.id)===from.notebookId&&e.manuscriptFile===from.manuscriptFile);
 if(!parent||entry.manuscriptFile===from.manuscriptFile)throw Error('Version notebook needs an exact shared parent.');
 const origin=nb.metadata.awVersionOrigin as any;
 if(!origin||origin.projectId!==id||origin.notebookId!==from.notebookId||origin.revision!==from.revision)throw Error('Version notebook origin differs from its parent.');
 if((await readExperiments(home,id,from.notebookId)).revision!==from.revision)throw Error('Parent notebook revision differs; version import needs review.');
 const source=await guardedTarget(root,entry.manuscriptFile),checkRoot=async()=>{if(syncHash(await readSyncBytes(source,1024**2))!==v.rootHash)throw Error('Version source changed or has not arrived yet.');};await checkRoot();
 if((incoming.runs?.length??0)>200)throw Error('Version run bundle exceeds its bound.');
 const runs=new Map<string,Buffer>();let total=incoming.item.bytes;
 for(const r of incoming.runs??[]){
  if(!idPattern.test(r.name.replace(/\.json$/,''))||!r.name.endsWith('.json')||runs.has(r.name)||!hashPattern.test(r.sha256))throw Error('Invalid version run provenance.');
  const raw=Buffer.from(r.data,'base64');if(raw.toString('base64')!==r.data||syncHash(raw)!==r.sha256||(total+=raw.length)>16*1024**2)throw Error('Version run checksum or budget differs.');
  const run=JSON.parse(raw.toString());validateSyncJson(run);if(run.id+'.json'!==r.name||['queued','working'].includes(run.status)||typeof run.cellId!=='string')throw Error('Version output is not settled.');runs.set(r.name,raw);
 }
 for(const cell of nb.cells){const run=cell.metadata.paperfocus?.runId;if(run&&(!runs.has(run+'.json')||JSON.parse(runs.get(run+'.json')!.toString()).cellId!==cell.id))throw Error('Version output is missing exact saved run provenance.');}
 const data=projectDataPath(home,id),folder=path.join(data,'experiments',owner),journal=await privateSyncPath(home,`reading/${id}/version-owners/${owner}.json`,true);
 const marker=Buffer.from(canonical({entry:syncHash(canonical(entry)),notebook:incoming.item.digest,root:v.rootHash}));
 let prior:Buffer|undefined;try{prior=await readSyncBytes(journal,10000);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 if(prior&&!prior.equals(marker))throw Error('A different partial version import is retained.');
 try{await lstat(folder);if(!prior)throw Error('Existing unregistered notebook work is preserved.');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 const catalogue=await guardedTarget(data,'notebook.json'),before=syncHash(await readSyncBytes(catalogue,2_000_000));
 await saveImmutableSyncArtifact(journal,marker,10000);
 const lease=await guardedTarget(data,`experiments/${owner}/python-run`,true);
 await withRecordLock(lease,async()=>{
  const current=await readExperiments(home,id,owner);
  if(current.revision&&syncHash(canonical(current.notebook))!==incoming.item.digest)throw Error('Partial version evidence changed; preserved.');
  for(const [name,raw]of runs)await saveImmutableSyncArtifact(await guardedTarget(data,`experiments/${owner}/runs/${name}`,true),raw,16*1024**2);
  if(!current.revision)await writeExperiments(home,id,owner,'',nb);
  await checkRoot();
  if((await readExperiments(home,id,from.notebookId)).revision!==from.revision)throw Error('Parent notebook changed during version import.');
  await writeNotebook(home,id,notes.revision,[...notes.entries,entry],before);
 },0);
 return true;
}
