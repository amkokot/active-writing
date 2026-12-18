// Fill a legacy missing manuscript link; never retarget an established link.
import path from 'node:path';
import {getProject} from './projects.ts';
import {readNotebook,writeNotebook} from './notebookStore.ts';
import {readSyncBytes} from './deviceSync.ts';
import {projectDataPath} from './projectStorage.ts';
import {guardedTarget} from './guardedFile.ts';
import {syncHash,safeSyncPath} from './syncProtocol.ts';
import {settledSyncEntry} from './syncConversationCollect.ts';
export interface ReadingLink {entryId:string;owner:string;createdAt:string;root:string;rootHash:string}
const portable=/^[A-Za-z0-9_-]{1,64}$/;
export function validateReadingLinks(v:any):asserts v is ReadingLink[]{
 if(!Array.isArray(v)||v.length>256||new Set(v.map((x:any)=>x?.owner)).size!==v.length||v.some(x=>!x||!portable.test(x.entryId)||!portable.test(x.owner)||typeof x.createdAt!=='string'||!Number.isFinite(Date.parse(x.createdAt))||!safeSyncPath('source/'+x.root)||!x.root.endsWith('.tex')||!(/^[a-f0-9]{64}$/).test(x.rootHash)))throw Error('Invalid notebook manuscript links.');
}
export async function readingLinks(home:string,id:string){
 const {root}=await getProject(home,id),store=await readNotebook(home,id),links:ReadingLink[]=[];
 for(const e of store.entries){const file=e.manuscriptFile??e.source?.rootFile;if(!file||links.length>=256)continue;
  try{settledSyncEntry(e);const bytes=await readSyncBytes(await guardedTarget(root,file),2*1024**2);const link={entryId:e.id,owner:e.experimentNotebookId??e.id,createdAt:e.createdAt,root:file,rootHash:syncHash(bytes)};validateReadingLinks([link]);links.push(link);}catch{/* Only bounded, existing, settled contexts are offered. */}
 }
 validateReadingLinks(links);return links;
}
export async function adoptMissingReadingLinks(home:string,id:string,links:ReadingLink[]){
 validateReadingLinks(links);if(!links.length)return false;
 const{root,project}=await getProject(home,id);
 if(Object.values(project.manuscriptPurposes??{}).includes('publication'))return false;
 // A project with no local conversations has nothing to relink. Absent
 // experiment evidence is still checked separately against reading history.
 let catalogue:string,before:string;
 try{catalogue=await guardedTarget(projectDataPath(home,id),'notebook.json');before=syncHash(await readSyncBytes(catalogue,16*1024**2));}
 catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return false;throw error;}
 const store=await readNotebook(home,id);
 if(syncHash(await readSyncBytes(catalogue,16*1024**2))!==before)throw Error('Notebook catalogue changed; defer link repair.');
 let changed=false;const expected:Array<ReadingLink>=[];
 const entries=await Promise.all(store.entries.map(async e=>{
  if(e.manuscriptFile||e.source?.rootFile)return e;
  const link=links.find(l=>l.entryId===e.id&&l.owner===(e.experimentNotebookId??e.id)&&l.createdAt===e.createdAt);if(!link)return e;
  try{settledSyncEntry(e);if(syncHash(await readSyncBytes(await guardedTarget(root,link.root),2*1024**2))!==link.rootHash)return e;}catch{return e;}
  changed=true;expected.push(link);return {...e,manuscriptFile:link.root};
 }));
 if(!changed)return false;
 for(const link of expected)if(syncHash(await readSyncBytes(await guardedTarget(root,link.root),2*1024**2))!==link.rootHash)throw Error('Manuscript changed during link repair.');
 await writeNotebook(home,id,store.revision,entries,before);return true;
}
