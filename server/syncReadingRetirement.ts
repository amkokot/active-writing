// Archive-backed omissions are not deletion approval. Keep the receiver's
// exact unchanged copy and baseline; any later edit returns to the normal hold.
import path from 'node:path';
import {stat,readFile} from 'node:fs/promises';
import {getProject} from './projects.ts';
import {guardedTarget,saveGuardedFile} from './guardedFile.ts';
import {privateSyncPath,readSyncBytes} from './deviceSync.ts';
import {syncHash,safeSyncPath} from './syncProtocol.ts';
export interface RetiredSource {key:string;digest:string;archive:string;archiveSha256:string;member:string}
export interface RetirementRegistry {version:1;projectId:string;archives:Array<{file:string;sha256:string;index:string;indexSha256:string}>;files:Array<{key:string;digest:string;archive:number;member:string}>}
const digest=/^[a-f0-9]{64}$/;
const cache=new Map<string,{stamp:string;hash:string}>();
function relative(s:any){return typeof s==='string'&&safeSyncPath('data/'+s)&&!s.startsWith('/')&&s.length<500;}
export function validateRetiredSources(v:any):asserts v is RetiredSource[]{
 if(!Array.isArray(v)||v.length>256||new Set(v.map((x:any)=>x?.key)).size!==v.length||v.some(x=>!x||!safeSyncPath(x.key)||!/^source\/.+\.(tex|bib|md|txt)$/i.test(x.key)||!digest.test(x.digest)||!digest.test(x.archiveSha256)||!relative(x.archive)||!relative(x.member)))throw Error('Invalid archived reading source hints.');
}
async function checkedHash(home:string,name:string,max:number){
 const file=await guardedTarget(home,name),s=await stat(file);if(!s.isFile()||s.size>max)throw Error('Archive evidence exceeds its bounded size.');
 const fingerprint=[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':');const prior=cache.get(file);if(prior?.stamp===fingerprint)return prior.hash;
 const bytes=await readSyncBytes(file,max),after=await stat(file);if([after.dev,after.ino,after.size,after.mtimeMs,after.ctimeMs].join(':')!==fingerprint)throw Error('Archive evidence changed while checking it.');
 const hash=syncHash(bytes);if(cache.size>64)cache.clear();cache.set(file,{stamp:fingerprint,hash});return hash;
}
export async function validateReadingRetirements(home:string,id:string,v:RetirementRegistry){
 const {root,project}=await getProject(home,id);
 if(v?.version!==1||v.projectId!==id||!Array.isArray(v.archives)||v.archives.length>8||!Array.isArray(v.files)||v.files.length>256)throw Error('Invalid reading retirement registry.');
 const indices:any[]=[];
 for(const a of v.archives){if(!a||!relative(a.file)||!relative(a.index)||!digest.test(a.sha256)||!digest.test(a.indexSha256))throw Error('Invalid archive pointer.');
  if(await checkedHash(home,a.file,64*1024**2)!==a.sha256||await checkedHash(home,a.index,2*1024**2)!==a.indexSha256)throw Error('Archive recovery evidence changed.');
  const index=JSON.parse((await readSyncBytes(await guardedTarget(home,a.index),2*1024**2)).toString());if(index.archive_sha256!==a.sha256||!Array.isArray(index.members)||index.members.length>10000)throw Error('Archive member index differs.');indices.push(index);
 }
 const hints:RetiredSource[]=[];
 for(const f of v.files){if(!Number.isInteger(f.archive)||!v.archives[f.archive])throw Error('Unknown retirement archive.');const a=v.archives[f.archive];
  const hint={key:f.key,digest:f.digest,archive:a.file,archiveSha256:a.sha256,member:f.member};validateRetiredSources([hint]);
  if(!indices[f.archive].members.some((m:any)=>m.path===f.member&&m.sha256===f.digest)||f.member!==path.posix.join(project.folder.replaceAll('\\','/'),f.key.slice(7)))throw Error('Retirement member does not match the project source.');
  // Existing content, including a deliberate reintroduction, takes precedence.
  try{await stat(await guardedTarget(root,f.key.slice(7)));continue;}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  hints.push(hint);
 }
 validateRetiredSources(hints);return hints;
}
export async function readingRetirements(home:string,id:string){
 const file=await privateSyncPath(home,`reading/${id}/retired-sources.json`);let raw:Buffer;
 try{raw=await readSyncBytes(file,128*1024);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return [];throw e;}
 return validateReadingRetirements(home,id,JSON.parse(raw.toString()));
}
export async function saveReadingRetirements(home:string,id:string,v:RetirementRegistry,expectedHash:string){
 await validateReadingRetirements(home,id,v);const file=await privateSyncPath(home,`reading/${id}/retired-sources.json`,true);
 return saveGuardedFile(path.dirname(file),path.basename(file),expectedHash,Buffer.from(JSON.stringify(v)),128*1024);
}
