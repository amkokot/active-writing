// Explicit repository movement. Never stages files, stashes, rebases, forces,
// installs dependencies or launches transferred code.
import path from 'node:path';
import {lstat, realpath,readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {checked, run} from './commands.ts';
import {getProject,inside} from './projects.ts';
import {privateSyncPath} from './deviceSync.ts';
import {syncHash,safeSyncId} from './syncProtocol.ts';
import {saveImmutableSyncArtifact} from './syncStaging.ts';
import {withRecordLock} from './recordLock.ts';
import {appCodeRoot} from './appPaths.ts';
import {saveGuardedFile} from './guardedFile.ts';
import {savedGitBinding,allowedGitFile,gitReadingMappings,receiveGitReading} from './projectGitBinding.ts';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const gitBlob=async(root:string,ref:string)=>{
  const r=await promisify(execFile)('git',[...options,'show',ref],{cwd:root,encoding:'buffer',windowsHide:true,maxBuffer:10*1024**2,timeout:15000});return r.stdout;
};

export interface ProjectGitStatus {
  root:string; branch:string; head:string; remote:string; url:string;
  ahead?:number; behind?:number; changed:number; paths:string[]; conflicts:boolean; review:string;
  fetchedAt?:string; latestCommit?:{hash:string;subject:string;files:string[]};
}
const options=['--no-optional-locks','-c','gc.auto=0','-c','maintenance.auto=false','-c','core.hooksPath=/dev/null'];
const git=(root:string,args:string[])=>checked('git',[...options,...args],root,{timeoutMs:60000});
export async function repositoryRoot(home:string,id:string){
  const {root}=await getProject(home,id),paper=await realpath(root),workspace=await realpath(home);
  const binding=await savedGitBinding(home,id);
  if(binding){
    const top=await realpath(await git(binding.checkout,['rev-parse','--show-toplevel']));
    if(top!==binding.checkout||await git(top,['remote','get-url','origin'])!==binding.url||await git(top,['branch','--show-current'])!==binding.branch)throw Error('The saved publication checkout changed branch or destination. Inspect its binding first.');
    return top;
  }
  try{
    const config=JSON.parse((await readFile(await privateSyncPath(home,`git/${id}/checkout.json`))).toString());
    if(config.version!==1||typeof config.root!=='string'||config.projectId!==id)throw Error('Desktop checkout settings are invalid.');
    const selected=await realpath(config.root),top=await realpath(await git(selected,['rev-parse','--show-toplevel']));
    if(selected!==config.root||top!==selected||!inside(top,paper)||inside(top,await realpath(appCodeRoot)))throw Error('The saved desktop checkout moved. Link it again.');
    return selected;
  }catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  let repo:string;
  try{repo=await realpath(await git(paper,['rev-parse','--show-toplevel']));}
  catch(e){if(/not a git repository/i.test((e as Error).message))throw Error('This desktop project is not linked to a Git repository yet. Link its existing GitHub checkout first.');throw e;}
  // Dedicated paired homes may keep .git above paper/. Never inherit Aw's own
  // checkout (or an unrelated ancestor) as the paper repository.
  if(repo!==paper && !(repo===workspace && workspace!==await realpath(appCodeRoot)))
    throw Error('This paper has no repository of its own. Link its desktop checkout first.');
  return repo;
}
export async function linkProjectGit(home:string,id:string,checkout:string,remote='origin'){
  if(!safeSyncId(id)||typeof checkout!=='string'||!path.isAbsolute(checkout)||checkout.length>1000||/[\x00-\x1f]/.test(checkout))throw Error('Enter the existing desktop checkout’s absolute path.');
  const paper=await realpath((await getProject(home,id)).root);
  const root=await realpath(checkout),top=await realpath(await git(root,['rev-parse','--show-toplevel']));
  if(top!==root||!inside(top,paper)||inside(top,await realpath(appCodeRoot)))throw Error('Choose the research repository root containing this project’s paper folder, so pulled files can sync. Aw’s application checkout cannot be linked.');
  const file=await privateSyncPath(home,`git/${id}/checkout.json`,true),name=`.paperfocus/device-sync/git/${id}/checkout.json`;
  return withRecordLock(await privateSyncPath(home,`git/${id}/operation`,true),async()=>{
    let before:Buffer|undefined;try{before=await readFile(file);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
    // Validate the selected repository's destination before saving a link.
    const url=await git(root,['remote','get-url',remote]);
    if(!/^(?:https:\/\/github\.com\/|git@github\.com:)[\w.-]+\/[\w.-]+(?:\.git)?$/.test(url))throw Error('This checkout needs a GitHub remote without credentials in its URL.');
    if(await git(root,['remote','get-url','--push','--all',remote])!==url)throw Error('Use one matching GitHub push destination.');
    await saveGuardedFile(home,name,before?syncHash(before):'',Buffer.from(JSON.stringify({version:1,projectId:id,root})));
    return projectGitStatus(home,id,remote);
  },0);
}
export async function projectGitStatus(home:string,id:string,remote='origin'):Promise<ProjectGitStatus>{
  if(!safeSyncId(id))throw Error('Choose an exact project.');
  if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,80}$/.test(remote))throw Error('Choose a saved Git remote name.');
  const root=await repositoryRoot(home,id),branch=await git(root,['branch','--show-current']);
  if(!branch)throw Error('Check out a branch before using Git here.');
  await git(root,['check-ref-format','--branch',branch]);
  const head=await git(root,['rev-parse','HEAD']),url=await git(root,['remote','get-url',remote]);
  if(!/^(?:https:\/\/github\.com\/|git@github\.com:)[\w.-]+\/[\w.-]+(?:\.git)?$/.test(url))
    throw Error('Select a GitHub remote without embedded credentials.');
  if(await git(root,['remote','get-url','--push','--all',remote])!==url)
    throw Error('This remote has a different or multiple push destinations. Use a single matching GitHub destination.');
  // No untracked traversal: large experiment folders must not make this tab slow.
  const result=await run('git',[...options,'status','--porcelain=v1','-z','--untracked-files=no'],root);
  if(result.code!==0||result.output.length>=100000)throw Error('Git status is unavailable or too large; inspect this checkout directly.');
  const raw=result.output;
  const entries=raw.split('\0').filter(Boolean),changes:Array<{status:string;path:string}>=[];
  for(let i=0;i<entries.length;i++){changes.push({status:entries[i].slice(0,2),path:entries[i].slice(3)});if(/[RC]/.test(entries[i].slice(0,2)))i++;}
  const comparison=await run('git',[...options,'rev-list','--left-right','--count',`HEAD...refs/remotes/${remote}/${branch}`],root);
  const [ahead,behind]=comparison.code===0?comparison.output.trim().split(/\s+/).map(Number):[];
  const recent=(await git(root,['show','--format=%H%n%s','--name-only','--no-renames','HEAD'])).split('\n');
  return {root,branch,head,remote,url,ahead,behind,changed:changes.length,paths:changes.slice(0,40).map(c=>c.path),
    conflicts:changes.some(c=>['DD','AU','UD','UA','DU','AA','UU'].includes(c.status)),
    review:syncHash(JSON.stringify([root,branch,head,remote,url])),latestCommit:{hash:recent[0],subject:recent[1],files:recent.slice(2).filter(Boolean).slice(0,40)}};
}
export async function checkProjectGit(home:string,id:string,remote='origin',runtime:{network?:typeof git}={}){
  const before=await projectGitStatus(home,id,remote),auth=before.url.startsWith('https:')?['-c','credential.helper=','-c','credential.helper=!gh auth git-credential']:[];
  await (runtime.network??git)(before.root,[...auth,'fetch','--no-tags','--no-recurse-submodules',remote,`refs/heads/${before.branch}:refs/remotes/${remote}/${before.branch}`]);
  return {...await projectGitStatus(home,id,remote),fetchedAt:new Date().toISOString()};
}
async function noPendingOperation(root:string){
  for(const name of ['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply']){
    const file=path.resolve(root,await git(root,['rev-parse','--git-path',name]));
    try{await lstat(file);throw Error('Finish the existing Git merge/rebase before using these controls.');}
    catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  }
}
export async function moveProjectGit(home:string,id:string,action:'pull'|'push',remote:string,review:string,runtime:{network?:typeof git}={}){
  if(!safeSyncId(id))throw Error('Choose an exact project.');
  if(!['pull','push'].includes(action))throw Error('Choose Pull or Push.');
  const lock=await privateSyncPath(home,`git/${id}/operation`,true);
  return withRecordLock(lock,async()=>{
    const before=await projectGitStatus(home,id,remote);
    if(review!==before.review)throw Error('The desktop branch or destination changed. Refresh its status first.');
    if(before.conflicts)throw Error('Resolve the desktop merge conflicts first.');
    await noPendingOperation(before.root);
    if(action==='pull'&&before.changed)throw Error('Desktop has uncommitted edits. Commit them before pulling; nothing was stashed or overwritten.');
    const jobId=randomUUID(),startedAt=new Date().toISOString();
    const audit=async(value:object)=>saveImmutableSyncArtifact(await privateSyncPath(home,`git/${id}/${jobId}.json`,true),Buffer.from(JSON.stringify({version:1,id:jobId,projectId:id,action,startedAt,before,...value})),40000);
    try{
      const binding=await savedGitBinding(home,id);
      let reading:Awaited<ReturnType<typeof receiveGitReading>>|undefined;
      const auth=before.url.startsWith('https:')?['-c','credential.helper=','-c','credential.helper=!gh auth git-credential']:[];
      if(action==='pull'){
        await (runtime.network??git)(before.root,[...auth,'fetch','--no-tags','--no-recurse-submodules',remote,`refs/heads/${before.branch}:refs/remotes/${remote}/${before.branch}`]);
        // Fetch may take time. Recheck changes made by a concurrent desktop agent.
        const fresh=await projectGitStatus(home,id,remote);
        if(fresh.review!==review||fresh.changed)throw Error('Desktop changed during fetch. Fetched objects are kept; the working files were not merged.');
        const target=await git(before.root,['rev-parse',`refs/remotes/${remote}/${before.branch}`]);
        await git(before.root,['merge','--ff-only','--no-edit',target]);
        if(binding){
          const paper=await realpath((await getProject(home,id)).root),mapping=await gitReadingMappings(binding,paper);
          const changed=(await git(before.root,['diff','--name-only','--diff-filter=AM',`${before.head}..${target}`])).split('\n').filter(Boolean);
          if(changed.length>200)throw Error('Pulled checkout; more than 200 changed files need a scoped reading import.');
          const files=[];
          for(const file of changed){
            if(!mapping.has(file)||!allowedGitFile(file,binding.allow_paths))continue;
            let old:Buffer;try{old=await gitBlob(before.root,`${before.head}:${file}`);}catch{continue;}
            files.push({file,before:old,after:await gitBlob(before.root,`${target}:${file}`)});
          }
          reading=await receiveGitReading(paper,mapping,files);
        }
        await (await import("./commentSharing.ts")).importRepositoryComments(home,id);
      }else{
        const shared=(await (await import("./commentSharing.ts")).commentSharingSettings(home,id)).enabled;
        const changes=await git(before.root,['diff','--name-only',`refs/remotes/${remote}/${before.branch}..${before.head}`]);
        const outgoing=changes.split('\n').filter(Boolean);let bytes=0;
        for(const file of outgoing){
          if(shared && /^aw\/comments\/[A-Za-z0-9._-]+\.json$/.test(file)){
            const raw=await gitBlob(before.root,before.head+":"+file);bytes+=raw.length;
            if(raw.length>8_000_000||bytes>50*1024**2)throw Error("Shared comments exceed the publishing budget.");
            const value=JSON.parse(raw.toString("utf8"));
            if(file==="aw/comments/settings.json"?value.format!=="active-writing-comment-sharing"||value.version!==1:
              value.format!=="active-writing-comments"||value.version!==1||!Array.isArray(value.comments))throw Error("Invalid shared comment file.");
            continue;
          }
          if(!allowedGitFile(file,binding?.allow_paths))throw Error(`Push held: ${file} is outside the sharing scope or is a bulk/private asset.`);
          const size=await run('git',[...options,'cat-file','-s',`${before.head}:${file}`],before.root);
          if(size.code===0){const count=Number(size.output.trim());bytes+=count;if(!Number.isFinite(count)||count>10*1024**2||bytes>50*1024**2)throw Error('Push held: outgoing files exceed the small research-sharing budget.');}
        }
        await (runtime.network??git)(before.root,[...auth,'push','--no-verify','--no-follow-tags','--recurse-submodules=no',remote,`${before.head}:refs/heads/${before.branch}`]);
      }
      const status=await projectGitStatus(home,id,remote);
      await audit({finishedAt:new Date().toISOString(),status:'complete',after:status,reading});
      return {status,message:action==='pull'?`${status.head===before.head?'Desktop checkout already at this commit.':'Pulled on desktop.'} ${reading?`${reading.received.length} mapped paper files updated; ${reading.held.length} held for newer local edits. `:''}Archived or unmapped files do not replace the current manuscript. See latest commit paths below.`:'Desktop commits pushed.',receipt:jobId};
    }catch(error){await audit({finishedAt:new Date().toISOString(),status:'failed',error:(error as Error).message});throw error;}
  },0);
}
