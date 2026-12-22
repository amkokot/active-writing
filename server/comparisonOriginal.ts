import path from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {readdir} from "node:fs/promises";
import {getProject,hash,projectFiles} from "./projects.ts";
import {repositoryRoot} from "./projectGit.ts";
import {allowedGitFile,gitReadingMappings,savedGitBinding} from "./projectGitBinding.ts";
import {guardedTarget,saveGuardedFile} from "./guardedFile.ts";
import {readSyncBytes} from "./deviceSync.ts";
import {passOrigin,type Origin} from "./passOrigin.ts";

export type Original={file:string;source:string;at:number;author:string;commit?:string;gitPath?:string;tracked?:boolean;origin?:Origin};
const size=8*1024*1024;
function directory(id:string,file:string){
 if(!/^[\w-]+$/.test(id)||!file.endsWith(".tex"))throw Error("Invalid manuscript.");
 return ".paperfocus/project-data/"+id+"/comparison-originals/"+hash(file);
}
function checked(v:Original,file:string){
 if(v.file!==file||!Number.isSafeInteger(v.at)||typeof v.author!=="string"||v.author.length>150||
    typeof v.source!=="string"||!v.source||v.source.includes("\0")||Buffer.byteLength(v.source)>4*1024*1024||
    (v.commit!==undefined&&!/^[a-f0-9]{40}$/.test(v.commit)))throw Error("Invalid comparison source.");
 return v;
}
export async function saveOriginal(home:string,id:string,v:Original){
 const {root}=await getProject(home,id);
 if(!(await projectFiles(root)).includes(v.file))throw Error("Choose a manuscript in this project.");
 const raw=Buffer.from(JSON.stringify(checked(v,v.file))),key=hash(raw.toString());
 const name=directory(id,v.file)+"/"+key+".json";
 try{await saveGuardedFile(home,name,"",raw,size);}
 catch(e){if(!(await readSyncBytes(await guardedTarget(home,name),size)).equals(raw))throw e;}
 return key;
}
export async function readOriginal(home:string,id:string,file:string,key:string){
 if(!/^[a-f0-9]{64}$/.test(key))throw Error("Invalid copy.");
 const raw=await readSyncBytes(await guardedTarget(home,directory(id,file)+"/"+key+".json"),size);
 if(hash(raw.toString())!==key)throw Error("Original changed.");
 return checked(JSON.parse(raw.toString()),file);
}
export async function originals(home:string,id:string,file:string){
 const dir=path.dirname(await guardedTarget(home,directory(id,file)+"/index"));
 let names:string[];
 try{names=await readdir(dir);}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return [];throw e;}
 const rows=[];
 for(const n of names){
   if(!/^[a-f0-9]{64}\.json$/.test(n))continue;
   const key=n.slice(0,-5);
   const {at,author,commit,tracked,source,origin}=await readOriginal(home,id,file,key);
   rows.push({file,at,author,commit,tracked,origin,digest:hash(source),key:"saved-"+key});
 }
 return rows.sort((a,b)=>b.at-a.at);
}
export async function gitOriginal(home:string,id:string,file:string,explicit?:{commit:string;gitPath:string},tracked=false):Promise<Original|undefined>{
 const {root}=await getProject(home,id);
 if(!file.endsWith(".tex")||!(await projectFiles(root)).includes(file))return;
 const repo=await repositoryRoot(home,id),binding=await savedGitBinding(home,id);
 const git=async(...args:string[])=>(await promisify(execFile)("git",["--no-optional-locks","--literal-pathspecs","-c","core.hooksPath=/dev/null",...args],
   {cwd:repo,windowsHide:true,timeout:8000,maxBuffer:4*1024*1024,encoding:"buffer"})).stdout;
 let gitPath=explicit?.gitPath;
 if(!gitPath){
   const latest=(await originals(home,id,file)).find(x=>x.commit);
   if(latest)gitPath=(await readOriginal(home,id,file,latest.key.slice(6))).gitPath;
 }
 if(!gitPath&&binding){
   const paths=[...await gitReadingMappings(binding,root)].filter(([,local])=>local===file);
   if(paths.length===1)gitPath=paths[0][0];
 }else if(!gitPath)gitPath=path.relative(repo,path.join(root,file)).split(path.sep).join("/");
 if(!gitPath||!gitPath.endsWith(".tex")||!allowedGitFile(gitPath,binding?.allow_paths))return;
 if(explicit&&!/^[a-f0-9]{40}$/.test(explicit.commit))throw Error("Use a full commit ID.");
 const identity=async(k:string)=>(await git("config","--get",k).catch(()=>Buffer.alloc(0))).toString().trim().toLowerCase();
 let tip=explicit?.commit??"HEAD";
 if(tracked){
   // Only the already fetched branch. Comparing never fetches or merges.
   const branch=(await git("branch","--show-current")).toString().trim();
   if(!branch)return;
   const remote=await identity("branch."+branch+".remote")||"origin";
   if(!/^[a-z0-9][a-z0-9_.-]*$/i.test(remote))return;
   const url=(await git("remote","get-url",remote)).toString().trim();
   if(!/^(?:https:\/\/github\.com\/|git@github\.com:)[\w.-]+\/[\w.-]+$/.test(url))return;
   tip="refs/remotes/"+remote+"/"+branch;
 }
 const email=tracked?"":await identity("user.email"),name=tracked?"":await identity("user.name");
 if(!tracked&&!explicit&&!email&&!name)return;
 const history=(await git("log",tracked?"-1":"-100","--format=%H%x00%ct%x00%an%x00%ae%x00%B%x00",tip,"--",gitPath)).toString().split("\0\n");
 let fallback:Original|undefined,lookups=0;
 for(const line of history){
   const [commit,date,author,mail,message]=line.split("\0");
   if(!author||!/^\w{40}$/.test(commit))continue;
   const self=email&&mail?.toLowerCase()===email||name&&author.toLowerCase()===name;
   if(!explicit&&self&&passOrigin(message,[])!=="human")continue;
   if(++lookups>8)break;
   const relay=(await git("diff-tree","--root","--no-commit-id","-r","--diff-filter=A","--name-only",commit,"--","aw/updates/agent")).toString().split("\n");
   const origin=passOrigin(message,relay);
   const automated=origin!=="human"&&origin!=="unknown";
   if(!explicit&&!tracked&&automated&&fallback)continue;
   const ref=(explicit?.commit??commit)+":"+gitPath;
   if(!/^100(644|755) blob /.test((await git("ls-tree",explicit?.commit??commit,"--",gitPath)).toString()))return;
   const bytes=await git("cat-file","blob",ref);
   const source=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes);
   const copy=checked({file,source,author,commit:explicit?.commit??commit,gitPath,at:Number(date)*1000,...(tracked?{tracked:true}:{}),...(origin==="unknown"?{}:{origin})},file);
   if(explicit||tracked||!automated)return copy;
   fallback=copy;
 }
 return fallback;
}
