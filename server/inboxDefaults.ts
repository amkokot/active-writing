import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
let cached:Promise<string[]>|undefined,until=0;
export async function inboxDefaults(){
 const config=await readFile(fileURLToPath(new URL("../.paperfocus/inbox-watches.json",import.meta.url)),"utf8")
   .then(s=>JSON.parse(s)).catch(()=>({version:1,repositories:[]}));
 if(!config.watchAll)return config;
 if(!cached||Date.now()>until){
   until=Date.now()+600000;
   cached=promisify(execFile)("gh",["api","--paginate","--slurp","user/repos?per_page=100&affiliation=owner,collaborator,organization_member"],{windowsHide:true,timeout:30000,maxBuffer:16*1024*1024})
     .then(({stdout})=>[...new Set<string>(JSON.parse(stdout).flat().map((r:{full_name:string})=>r.full_name.toLowerCase()))])
     .catch(e=>{cached=undefined;throw e;});
 }
 try{
   const names=await cached;
   return {version:1,watchAll:true,repositories:names.map(repo=>({repo,all:false}))};
 }catch{return config;}
}
