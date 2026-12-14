import path from 'node:path';
import {readFile,lstat} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {getProject} from './projects.ts';
import {guardedTarget} from './guardedFile.ts';
import {savedGitBinding,gitReadingMappings,allowedGitFile} from './projectGitBinding.ts';
import {projectGitStatus} from './projectGit.ts';
import {privateSyncPath} from './deviceSync.ts';
import {syncHash,safeSyncId} from './syncProtocol.ts';
import {saveImmutableSyncArtifact} from './syncStaging.ts';

export interface GitCommitFile {path:string;source:string;sha256:string;previous:string;bytes:number}
interface Plan {version:1;projectId:string;review:string;bindingHash:string;files:GitCommitFile[]}
export interface GitCommitPreview {id:string;files:Array<{path:string;bytes:number}>;excluded:number}
async function bytes(root:string,file:string){const target=await guardedTarget(root,file),s=await lstat(target);if(!s.isFile()||s.size>10*1024**2)throw Error('Selected file exceeds the 10 MiB sharing limit.');return readFile(target);}
async function binding(home:string,id:string){const b=await savedGitBinding(home,id);if(!b)throw Error('Review & commit requires this project’s saved sharing binding.');return b;}
async function helper(support:string,args:string[]){
  const {stdout}=await promisify(execFile)('python3',[path.join(support,'awgit.py'),...args],{windowsHide:true,timeout:110000,maxBuffer:64000});
  const value=JSON.parse(stdout);if(!value.ok)throw Error(value.error??'Git publication failed.');return value.result;
}
export async function previewGitCommit(home:string,id:string){
  const b=await binding(home,id),status=await projectGitStatus(home,id);
  if(status.changed||status.conflicts)throw Error('The publication checkout has unfinished edits. Resolve those before copying Aw changes.');
  const paper=(await getProject(home,id)).root,mappings=await gitReadingMappings(b,paper),files:GitCommitFile[]=[];let total=0,excluded=0;
  for(const [file,source]of mappings){
    if(!allowedGitFile(file,b.allow_paths)){excluded++;continue;}
    let data:Buffer,prior:Buffer;
    try{data=await bytes(paper,source);prior=await bytes(status.root,file);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')continue;throw e;}
    if(data.equals(prior))continue;
    total+=data.length;if(total>50*1024**2||files.length>=100)throw Error('Review a smaller batch (100 files or 50 MiB maximum).');
    files.push({path:file,source:path.resolve(paper,source),sha256:syncHash(data),previous:syncHash(prior),bytes:data.length});
  }
  const plan:Plan={version:1,projectId:id,review:status.review,bindingHash:syncHash(JSON.stringify(b)),files};
  const raw=Buffer.from(JSON.stringify(plan)),planId=syncHash(raw);
  await saveImmutableSyncArtifact(await privateSyncPath(home,`git/${id}/commit-previews/${planId}.json`,true),raw,256000);
  return {status,commitPreview:{id:planId,files:files.map(f=>({path:f.path,bytes:f.bytes})),excluded},message:files.length?'Review saved desktop changes below.':'No changes in previously shared paper files.'};
}
export function selectCommitFiles(plan:Plan,selected:unknown,message:unknown){
  if(typeof message!=='string'||!message.trim()||message.length>500||/[\x00]/.test(message))throw Error('Add a short commit message.');
  if(!Array.isArray(selected)||!selected.length||selected.length>100||selected.some(v=>typeof v!=='string')||new Set(selected).size!==selected.length)throw Error('Select at least one reviewed file.');
  const files=selected.map(name=>plan.files.find(f=>f.path===name));if(files.some(f=>!f))throw Error('The selection contains a file outside this review.');
  return files as GitCommitFile[];
}
export async function commitReviewedGit(home:string,id:string,previewId:string,selected:unknown,message:unknown,runtime:{publish?:typeof helper}={}){
  if(!safeSyncId(id)||!/^[a-f0-9]{64}$/.test(previewId))throw Error('Review changes first.');
  const raw=await readFile(await privateSyncPath(home,`git/${id}/commit-previews/${previewId}.json`));
  if(raw.length>256000||syncHash(raw)!==previewId)throw Error('Commit review changed. Review again.');
  const plan=JSON.parse(raw.toString()) as Plan;
  if(plan.version!==1||plan.projectId!==id)throw Error('Wrong project review.');
  const files=selectCommitFiles(plan,selected,message),b=await binding(home,id),status=await projectGitStatus(home,id);
  if(syncHash(JSON.stringify(b))!==plan.bindingHash||status.review!==plan.review||status.changed||status.conflicts)throw Error('Desktop checkout or sharing scope changed. Review again.');
  const paper=(await getProject(home,id)).root;
  for(const f of files){
    if(!allowedGitFile(f.path,b.allow_paths)||syncHash(await bytes(paper,path.relative(paper,f.source)))!==f.sha256||syncHash(await bytes(status.root,f.path))!==f.previous)throw Error('A selected file changed since review. Review again; nothing was committed.');
  }
  const spec={authorization:'Human selected these exact reviewed files and clicked Commit & push in Aw.',message:(message as string).trim(),files:files.map(f=>({source:f.source,path:f.path}))};
  const specRaw=Buffer.from(JSON.stringify(spec)),specId=syncHash(specRaw),specPath=await privateSyncPath(home,`git/${id}/commit-specs/${specId}.json`,true);
  await saveImmutableSyncArtifact(specPath,specRaw,256000);
  const run=runtime.publish??helper,prepared=await run(b.support,['prepare','--project',id,'--file',specPath]);
  if(!prepared?.planned||!prepared.review||prepared.expected_head!==status.head||!Array.isArray(prepared.files)||prepared.files.length!==files.length||prepared.files.some((f:any)=>!files.some(w=>w.path===f.path&&w.sha256===f.sha256&&w.previous===f.previous_sha256)))throw Error('Prepared publication differs from the reviewed bytes. Nothing pushed.');
  const receipt=await run(b.support,['publish','--plan',prepared.plan,'--review',prepared.review]);
  if(receipt.phase!=='pushed'||!receipt.remote_verified)throw Error('Commit may be saved but push is not verified. Check desktop before retrying.');
  return {status:await projectGitStatus(home,id),message:'Selected changes committed and pushed.',receipt:prepared.review};
}
