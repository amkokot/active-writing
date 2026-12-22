import path from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {lstat,mkdir,readFile,realpath,rename,unlink,writeFile} from "node:fs/promises";
import type {Origin} from "./passOrigin.ts";

export type PassEntry={after:string;before:string|null;ref:string;at:string;actor:string;origin:Origin;files:string[];partial:boolean;commits:number;agentOnly:boolean};
export type PassIndex={repo:string;identity:string;user:string;rows:PassEntry[];checked:string};
export const installation=fileURLToPath(new URL("../",import.meta.url));
export async function readPasses(repo:string,home=installation,create=false){
  if(!/^[a-z0-9-]{1,39}\/[a-z0-9_-][a-z0-9_.-]{0,99}$/.test(repo))throw Error("Use owner/repo.");
  let dir=await realpath(home);
  for(const part of [".paperfocus","github-passes"]){
    dir=path.join(dir,part);
    if(create)await mkdir(dir,{mode:0o700}).catch(e=>{if(e.code!=="EEXIST")throw e});
    const stat=await lstat(dir).catch(e=>{if(e.code!=="ENOENT")throw e});
    if(stat&&!stat.isDirectory())throw Error("Use a local inbox directory.");
  }
  const file=path.join(dir,repo.replace("/","_")+".json");
  const stat=await lstat(file).catch(e=>{if(e.code!=="ENOENT")throw e});
  if(!stat)return {file,index:undefined};
  if(!stat.isFile()||stat.size>1_000_000)throw Error("Invalid inbox pass index.");
  const index:PassIndex=JSON.parse(await readFile(file,"utf8"));
  if(index.repo!==repo||!Array.isArray(index.rows))throw Error("Wrong inbox pass index.");
  return {file,index};
}
// Rebuildable metadata only. Never copy agent messages, personal notes or patches.
export async function updatePasses(home:string,repo:string,identity:string,user:string,rows:PassEntry[]){
  const {file,index}=await readPasses(repo,home,true);
  const old=index?.identity===identity&&index.user===user?index.rows:[];
  const merged=[...rows,...old].filter((r,i,a)=>a.findIndex(t=>t.after===r.after&&t.ref===r.ref)===i)
    .sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,60);
  if(index&&old===index.rows&&JSON.stringify(old)===JSON.stringify(merged)&&Date.now()-Date.parse(index.checked)<180000)return;
  const result={repo,identity,user,checked:new Date().toISOString(),rows:merged};
  const tmp=file+"."+randomUUID()+".tmp";
  const bytes=JSON.stringify(result,null,2);
  if(Buffer.byteLength(bytes)>1_000_000)throw Error("Inbox index too large.");
  await writeFile(tmp,bytes,{flag:"wx",mode:0o600});
  try{await rename(tmp,file)}finally{await unlink(tmp).catch(()=>{})}
}
