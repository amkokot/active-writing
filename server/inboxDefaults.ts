import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
let cached:Promise<string[]>|undefined,until=0;
let configUntil=0,settings:Promise<{version:number;watchAll?:boolean;repositories:{repo:string;all:boolean}[]}>|undefined;
function watchConfig(){
 if(settings&&Date.now()<configUntil)return settings;
 configUntil=Date.now()+30000;
 return settings=readFile(fileURLToPath(new URL("../.paperfocus/inbox-watches.json",import.meta.url)),"utf8")
   .then(s=>JSON.parse(s)).catch(()=>({version:1,repositories:[]}));
}
export function withBranchPreferences(names:string[],config:{repositories?:{repo:string;all:boolean}[]}){
 const all=new Set(config.repositories?.filter(row=>row.all===true).map(row=>row.repo.toLowerCase()));
 return names.map(repo=>({repo,all:all.has(repo.toLowerCase())})).sort((a,b)=>Number(b.all)-Number(a.all));
}
// Older clients store a copy of the initial default. Honor expanded local
// watches on their next poll without discarding the last seen activity ID.
export async function watchScope(input:{repo:string;all?:boolean;branchChoice?:boolean}){
 if(input.all===true||input.branchChoice===true||typeof input.repo!=="string")return input;
 return withBranchPreferences([input.repo],await watchConfig())[0].all?{...input,all:true}:input;
}
export async function inboxDefaults(){
 const config=await watchConfig();
 if(!config.watchAll)return config;
 if(!cached||Date.now()>until){
   until=Date.now()+600000;
   cached=promisify(execFile)("gh",["api","--paginate","--slurp","user/repos?per_page=100&affiliation=owner,collaborator,organization_member"],{windowsHide:true,timeout:30000,maxBuffer:16*1024*1024})
     .then(({stdout})=>[...new Set<string>(JSON.parse(stdout).flat().map((r:{full_name:string})=>r.full_name.toLowerCase()))])
     .catch(e=>{cached=undefined;throw e;});
 }
 try{
   const names=await cached;
   return {version:1,watchAll:true,repositories:withBranchPreferences(names,config)};
 }catch{return config;}
}
