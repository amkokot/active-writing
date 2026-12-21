import path from "node:path";
import {gitOriginal,saveOriginal} from "../server/comparisonOriginal.ts";
import {syncStatus} from "../server/deviceSync.ts";
import {hash} from "../server/projects.ts";
const [mode,workspace,id,file,commit,gitPath]=process.argv.slice(2);
if(!workspace||!id)throw Error("Use record HOME PROJECT FILE COMMIT REPOSITORY_PATH.");
const home=path.resolve(workspace);
if(mode==="record"&&file&&commit&&gitPath){
 const v=await gitOriginal(home,id,file,{commit,gitPath});
 if(!v)throw Error("No mapped TeX file at this commit.");
 console.log(JSON.stringify({key:await saveOriginal(home,id,v),file,commit,author:v.author}));
}else if(mode==="read"){
 let raw="";
 for await(const part of process.stdin){raw+=part;if(raw.length>4096)throw Error("Invalid request.");}
 const v=JSON.parse(raw);
 if(!v.device||v.device!==(await syncStatus(home)).device?.id)throw Error("Desktop pairing changed.");
 const original=await gitOriginal(home,id,v.file);
 console.log(JSON.stringify(original?{original,digest:hash(original.source)}:{}));
}else throw Error("Use record HOME PROJECT FILE COMMIT REPOSITORY_PATH.");
