import path from 'node:path';
import {readAutoSyncConfig,withSyncCycle} from './syncAuto.ts';
import {readSshPeer,sshPeerCommand,runSshMessage} from './syncSsh.ts';
import {requireSyncNetwork} from './syncNetwork.ts';
import {safeSyncId} from './syncProtocol.ts';
import type {ProjectGitStatus} from './projectGit.ts';
import {desktopGitSlot} from "./desktopGitSlot.ts";
import {gitOriginal,saveOriginal} from "./comparisonOriginal.ts";
import {hash} from "./projects.ts";
import {getProject} from "./projects.ts";

export async function collectOriginal(home:string,id:string,file:string){
  const config=await readAutoSyncConfig(home,id);
  if(!config?.enabled||!config.readingOnly){
    const v=await gitOriginal(home,id,file);
    const tracked=await gitOriginal(home,id,file,undefined,true).catch(()=>undefined);
    const originalKey=v?await saveOriginal(home,id,v):null;
    if(tracked&&tracked.commit!==v?.commit)return saveOriginal(home,id,tracked);
    return originalKey;
  }
  const peer=await pairing(home,id);
  await requireSyncNetwork(home);
  sshPeerCommand(peer.options,id);
  if(peer.options.platform!=="posix")return null;
  const quote=(s:string)=>"'"+s.replaceAll("'","'\"'\"'")+"'";
  const tool=path.posix.join(path.posix.dirname(peer.options.tool),"awComparison.ts");
  const command=["exec node",quote(tool),"read",quote(peer.options.workspace),quote(id)].join(" ");
  const raw=await runSshMessage(peer.options.host,command,Buffer.from(JSON.stringify({device:peer.options.deviceId,file,includeTracking:true})),8*1024*1024,18000);
  const {original,digest,tracked,trackedDigest}=JSON.parse(raw.toString());
  if(!original&&!tracked)return null;
  if(original&&(original.file!==file||hash(original.source)!==digest)||
     tracked&&(!tracked.tracked||!tracked.commit||tracked.file!==file||hash(tracked.source)!==trackedDigest)||
     (await pairing(home,id)).id!==peer.id)throw Error("Comparison changed.");
  const originalKey=original?await saveOriginal(home,id,original):null;
  return tracked?saveOriginal(home,id,tracked):originalKey;
}

interface Job {state:'working'|'complete'|'failed';action:string;startedAt:string;finishedAt?:string;status?:ProjectGitStatus;message?:string;error?:string;receipt?:string;commitPreview?:import('./projectGitCommit.ts').GitCommitPreview;commentPreview?:unknown;commentSharing?:{enabled:boolean}}
const jobs=new Map<string,Job>();
const key=(home:string,id:string)=>path.resolve(home)+'\0'+id;
async function pairing(home:string,id:string){
  if(!safeSyncId(id))throw Error('Choose a project.');
  const config=await readAutoSyncConfig(home,id);
  if(!config?.enabled||!config.readingOnly)throw Error('This project needs its enabled desktop reading pair first.');
  return readSshPeer(home,id,config.peerId);
}
export async function desktopGitState(home:string,id:string){
  let host:string|undefined,unavailable:string|undefined;
  try{host=(await pairing(home,id)).options.host;}catch(e){unavailable=(e as Error).message;}
  return {configured:!!host,host,unavailable,job:jobs.get(key(home,id))};
}
export async function startDesktopGit(home:string,id:string,action:string,remote:string,review?:string,checkout?:string,commit?:{previewId:string;files:string[];message:string}){
  if(!['status','pull','push','link','review-commit','commit-push','comments-status','comments-enable','comments-disable','comments-review','comments-publish','comments-read'].includes(action)||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,80}$/.test(remote)||
    ['pull','push'].includes(action)&&!/^[a-f0-9]{64}$/.test(review??'')||action==='link'&&(typeof checkout!=='string'||!checkout.startsWith('/')||checkout.length>1000||/[\x00-\x1f]/.test(checkout)))throw Error('Choose a saved remote and refresh its status before Pull or Push.');
  const peer=await pairing(home,id),slot=key(home,id);
  if(jobs.get(slot)?.state==='working')throw Error('A Git command is already running for this project.');
  const job:Job={state:'working',action,startedAt:new Date().toISOString()};jobs.set(slot,job);
  // Return immediately. Only the open Git panel polls this local job; no idle SSH.
  void (async()=>{
    try{
      await requireSyncNetwork(home);
      const result=await desktopGitSlot(run=>withSyncCycle(home,id,run),async()=>{
        const current=await pairing(home,id);
        if(current.id!==peer.id)throw Error('Desktop pairing changed. Refresh and try again.');
        // Validate the saved peer paths with the existing transport, then select
        // its fixed sibling entry point. No user-supplied shell command or path.
        sshPeerCommand(peer.options,id);
        if(peer.options.platform!=='posix')throw Error('Desktop Git currently needs a Linux/macOS desktop pair.');
        const quote=(s:string)=>`'${s.replaceAll("'",`'"'"'`)}'`;
        const tool=path.posix.join(path.posix.dirname(peer.options.tool),'awDesktopGit.ts');
        const command=`exec node ${quote(tool)} --workspace ${quote(peer.options.workspace)} --project ${quote(id)}`;
        const raw=await runSshMessage(peer.options.host,command,Buffer.from(JSON.stringify({version:1,expectedDeviceId:peer.options.deviceId,action,remote,...(review?{review}:{}),...(action==='link'?{checkout}:{}),...(action==='commit-push'?{commit}:{})})),64000,150000);
        const value=JSON.parse(raw.toString());
        if(value.version===1&&typeof value.error==='string')throw Error(value.error);
        if(value.version!==1||!value.status?.review||!value.status?.url)throw Error('Unexpected desktop reply. Refresh status; a timed-out command is never replayed automatically.');
        return value;
      });
      Object.assign(job,result,{state:'complete',finishedAt:new Date().toISOString()});
      if(action==="pull"){
        // Outside the sync slot. The next comparison retries a missed copy.
        try{await collectOriginal(home,id,(await getProject(home,id)).project.mainFile);}
        catch{job.message=(job.message??"Pull complete.")+" Open Compare changes when connected to check the original.";}
      }
    }catch(e){Object.assign(job,{state:'failed',error:(e as Error).message+(action==='status'?'':' If the connection ended during the command, check desktop status before retrying; it may already have finished.'),finishedAt:new Date().toISOString()});}
  })();
  return {configured:true,host:peer.options.host,job};
}
