import {getProject,hash} from "./projects.ts";
import {guardedTarget,guardedFileHash,saveGuardedFile} from "./guardedFile.ts";
import {withRecordLock} from "./recordLock.ts";
import {readSyncBytes} from "./deviceSync.ts";
import {randomUUID} from "node:crypto";

type Session={key:string;file:string;at:number;digest:string;edits:number;comments:number;replies:number;side:number};
const directory=(id:string,file:string)=>".paperfocus/project-data/"+id+"/review-history/"+hash(file);
const maximum=12;
async function index(home:string,id:string,file:string){
  const path=directory(id,file)+"/index.json";
  let raw="";
  try{raw=(await readSyncBytes(await guardedTarget(home,path),64000)).toString()}
  catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e}
  const rows:Session[]=raw?JSON.parse(raw):[];
  if(!Array.isArray(rows)||rows.length>maximum||rows.some(r=>!/^review-[a-f0-9]{32}$/.test(r.key)||r.file!==file||!Number.isSafeInteger(r.at)))throw Error("Invalid review history");
  return {path,rows,expected:raw?hash(raw):""};
}
export async function reviewHistory(home:string,id:string,file:string){
  return (await index(home,id,file)).rows;
}
export async function reviewSource(home:string,id:string,file:string,key:string){
  const rows=await reviewHistory(home,id,file);
  const i=rows.findIndex(r=>r.key===key);
  if(i<0)throw Error("Review copy expired");
  const source=(await readSyncBytes(await guardedTarget(home,directory(id,file)+"/"+i+"-"+rows[i].side+".tex"),4194304)).toString();
  if(hash(source)!==rows[i].digest)throw Error("Review copy changed");
  return source;
}
// Only explicit editor actions enter this history. A changed root from another
// writer breaks continuity even during a short break between human edits.
export async function recordReview(home:string,input:{projectId:string;file:string;digest:string;previous?:string;kind:"edits"|"comments"|"replies"}){
  const {projectId:id,file,digest,previous,kind}=input;
  if(!/^[\w-]+$/.test(id)||!["edits","comments","replies"].includes(kind))throw Error("Invalid activity");
  const {root,project}=await getProject(home,id);
  if(project.id!==id||project.mainFile!==file||!file.endsWith(".tex"))throw Error("Wrong manuscript");
  const lock=await guardedTarget(home,directory(id,file)+"/update",true);
  return withRecordLock(lock,async()=>{
  const bytes=await readSyncBytes(await guardedTarget(root,file),4194304);
  if(hash(bytes.toString())!==digest)throw Error("The manuscript changed");
  const {path,rows,expected}=await index(home,id,file);
  const at=Date.now(),last=rows.findIndex(r=>r.at===Math.max(...rows.map(t=>t.at)));
  const prior=rows[last];
  const same=prior&&at-prior.at<30*60*1000&&(prior.digest===digest||kind==="edits"&&prior.digest===previous);
  const slot=same?last:rows.length<maximum?rows.length:rows.findIndex(r=>r.at===Math.min(...rows.map(t=>t.at)));
  const old=rows[slot];
  const entry:Session={...(same?prior:{edits:0,comments:0,replies:0}),file,at,digest,
    side:old?.digest===digest?old.side:old?.side===1?0:1,
    key:old?.digest===digest&&same?old.key:"review-"+randomUUID().replaceAll("-","")};
  entry[kind]++;
  if(old?.digest!==digest){
    const target=directory(id,file)+"/"+slot+"-"+entry.side+".tex";
    await saveGuardedFile(home,target,await guardedFileHash(home,target),bytes,4194304);
  }
  rows[slot]=entry;
  await saveGuardedFile(home,path,expected,Buffer.from(JSON.stringify(rows)),64000);
  });
}
