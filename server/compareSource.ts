import path from "node:path";
import { readdir, lstat } from "node:fs/promises";
import { getProject, hash, projectFiles } from "./projects.ts";
import { guardedTarget, saveGuardedFile } from "./guardedFile.ts";
import { randomUUID } from "node:crypto";
import { readSyncBytes } from "./deviceSync.ts";
import { syncHash } from "./syncProtocol.ts";
import { originals as savedOriginals, readOriginal } from "./comparisonOriginal.ts";
import {reviewSource,reviewHistory} from "./reviewHistory.ts";

type Entry = {file:string; key:string; at:number};
const cache=new Map<string,Entry|null>();
const passDir=(id:string,file:string)=>".paperfocus/project-data/"+id+"/comparison-passes/"+hash(file);
const passPattern=/^pass-[a-f0-9]{32}-(before|after)$/;
const passLimit=9*1024*1024;
type Snapshot={file:string;key:string;at:number;pass:string};
async function snapshot(home:string,id:string,file:string,key:string){
  if(!passPattern.test(key))throw Error("Invalid pass.");
  const raw=await readSyncBytes(await guardedTarget(home,passDir(id,file)+"/"+key+".json"),passLimit);
  const v=JSON.parse(raw.toString());
  if(v.file!==file||v.key!==key||typeof v.pass!=="string"||!Number.isSafeInteger(v.at)||
     typeof v.source!=="string"||hash(v.source)!==v.digest)throw Error("Invalid pass snapshot.");
  return {file,key,at:Number(v.at),pass:String(v.pass),source:String(v.source)};
}
export async function markPass(home:string,id:string,file:string,name:string,revision="current",digest?:string,before?:string){
  const {source}=await compareSource(home,id,file,revision);
  if(!source||digest!==undefined&&hash(source)!==digest)throw Error("Check the saved revision.");
  const start=before?await snapshot(home,id,file,before):undefined;
  if(start&&!start.key.endsWith("-before"))throw Error("Choose a starting point.");
  const pass=start?.pass??name.trim();
  if(!pass||pass.length>80||/[\x00-\x1f]/.test(pass))throw Error("Choose a short name.");
  const key=start?start.key.replace(/before$/,"after"):"pass-"+randomUUID().replaceAll("-","")+"-before";
  const row={file,key,pass,at:Date.now()};
  await saveGuardedFile(home,passDir(id,file)+"/"+key+".json","",Buffer.from(JSON.stringify({...row,source,digest:hash(source)})),passLimit);
  return row;
}
async function names(dir:string){
  try{return await readdir(dir);}
  catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return [];throw e;}
}
async function receipt(dir:string,name:string,id:string){
  const filename=path.join(dir,name);
  if(cache.has(filename))return cache.get(filename);
  try{
    const r=JSON.parse((await readSyncBytes(filename,4000)).toString());
    const item:Entry|null=r.projectId===id && r.version===1 && /^source\/.+\.tex$/i.test(r.key) && /^[a-f0-9]{64}$/.test(r.before) && r.before!==r.after
      ? {file:r.key.slice(7),key:name.slice(0,-5),at:(await lstat(filename)).mtimeMs}:null;
    if(cache.size>=20000)cache.clear();
    cache.set(filename,item);
    return item;
  }catch{return null;}
}
// On demand only. Receipts are immutable. Never accept a client-supplied path
// into the private store, or treat notebook/comment blobs as manuscript text.
export async function compareSource(home:string,id:string,file:string,key:string){
  const {root,project}=await getProject(home,id);
  const files=(await projectFiles(root)).filter(f=>/\.tex$/i.test(f));
  if(!files.includes(file)||!id||id!==project.id||!/^[\w-]+$/.test(id))throw Error("Choose a TeX file in this project.");
  const base=".paperfocus/device-sync/reading/"+id;
  if(key.startsWith("review-"))return {source:await reviewSource(home,id,file,key)};
  if(passPattern.test(key))return {source:(await snapshot(home,id,file,key)).source};
  if(key.startsWith("saved-"))return {source:(await readOriginal(home,id,file,key.slice(6))).source};
  const backups=".paperfocus/backups/"+id;
  const folder=async (p:string)=>path.dirname(await guardedTarget(home,p+"/index"));
  const originals=".paperfocus/project-data/"+id+"/comparison-originals";
  async function original(name:string){
    if(!/^[a-f0-9]{64}\.json$/.test(name))throw Error("Invalid original.");
    const raw=await readSyncBytes(await guardedTarget(home,originals+"/"+name),8*1024*1024);
    const v=JSON.parse(raw.toString());
    if(!files.includes(v.file)||typeof v.source!=="string"||hash(v.source)+".json"!==name||
       !Number.isSafeInteger(v.at)||typeof v.author!=="string"||!/^[a-f0-9]{40}$/.test(v.commit))throw Error("Invalid original.");
    return {file:String(v.file),key:"original-"+name.slice(0,-5),at:Number(v.at),author:v.author.slice(0,100) as string,commit:String(v.commit),source:String(v.source)};
  }
  if(key.startsWith("original-")){
    const v=await original(key.slice(9)+".json");
    if(v.file!==file)throw Error("Wrong manuscript.");
    return {source:v.source};
  }
  const tag=hash(file).slice(0,8);
  const local=(name:string)=>/^\d{13}-[a-f0-9]{8}\.tex$/.test(name)&&name.endsWith("-"+tag+".tex");
  if(key==="list"){
    const dir=await folder(base+"/receipts");
    const receipts=(await names(dir)).filter(n=>/^[a-f0-9]{64}\.json$/.test(n));
    const sync:Entry[]=[];
    for(let i=0;i<receipts.length;i+=8){
      for(const row of await Promise.all(receipts.slice(i,i+8).map(n=>receipt(dir,n,id))))if(row&&files.includes(row.file))sync.push(row);
    }
    const saves=(await names(await folder(backups))).filter(local).sort().reverse().slice(0,60)
      .map(name=>({file,key:name,at:Number(name.slice(0,13))}));
    const incoming=await savedOriginals(home,id,file);
    for(const name of await names(await folder(originals))){
      if(!/^[a-f0-9]{64}\.json$/.test(name))continue;
      try{
        const {source,...info}=await original(name);
        if(info.file===file&&!incoming.some(v=>v.commit===info.commit))incoming.push({...info,digest:hash(source),tracked:undefined,origin:undefined});
      }catch{continue;}
    }
    const passes:Snapshot[]=[];
    for(const n of await names(await folder(passDir(id,file)))){
      if(!n.endsWith(".json")||!passPattern.test(n.slice(0,-5)))continue;
      try{
        const {source,...row}=await snapshot(home,id,file,n.slice(0,-5));
        passes.push(row);
      }catch{continue;}
    }
    const reviews=(await reviewHistory(home,id,file)).sort((a,b)=>b.at-a.at);
    incoming.sort((a,b)=>b.at-a.at);
    // Older cached copies predate pass labels. Prefer the richer record
    // for the same commit, then the original over a tracking-branch copy.
    const rank=(v:typeof incoming[number])=>(v.origin?2:0)+(v.tracked?0:1);
    const distinct=incoming.filter((v,i)=>!v.commit||!incoming.some((p,j)=>p.commit===v.commit&&(rank(p)>rank(v)||rank(p)===rank(v)&&j<i)));
    const peers=distinct.filter(v=>!v.tracked);
    const github=distinct.filter(v=>v.tracked);
    return {files,reviews,passes:passes.sort((a,b)=>b.at-a.at),sync:sync.sort((a,b)=>b.at-a.at),saves,incoming:peers,github};
  }
  const bytes=async (p:string)=>readSyncBytes(await guardedTarget(home,p),4*1024*1024);
  if(key==="current")return {source:(await readSyncBytes(await guardedTarget(root,file),4*1024*1024)).toString()};
  if(local(key)&&files.filter(f=>hash(f).startsWith(tag)).length===1)return {source:(await bytes(backups+"/"+key)).toString()};
  if(!/^[a-f0-9]{64}$/.test(key))throw Error("Invalid comparison choice.");
  const r=JSON.parse((await readSyncBytes(await guardedTarget(home,base+"/receipts/"+key+".json"),4000)).toString());
  if(r.version!==1||r.projectId!==id||r.key!=="source/"+file)throw Error("This snapshot belongs to another file.");
  const data=await bytes(base+"/before/"+key+".blob");
  if(syncHash(data)!==r.before)throw Error("Saved copy failed its checksum.");
  return {source:data.toString()};
}
