import {mkdtemp,readFile,readdir,rename,rm,writeFile,stat} from "node:fs/promises";
import {createHash,randomUUID} from "node:crypto";
import {tmpdir} from "node:os";
import path from "node:path";
import {compareSource} from "./compareSource.ts";
import {getProject,hash,inside,projectFiles} from "./projects.ts";
import {readSyncBytes} from "./deviceSync.ts";
import {prepareBuildFolders,projectBuildFolder,checkedBuildFile} from "./projectStorage.ts";
import {buildDependencies,dependenciesUnchanged,compilationCommand,compilationOutcome} from "./buildCache.ts";
import {run} from "./commands.ts";

let active=0;
const limit=96*1024*1024;
const checksum=(pdf:Buffer)=>createHash("sha256").update(pdf).digest("hex");
async function savedPdf(build:string,base:string,full?:{folder:string;file:string;digest:string;engine?:string}){
 const record=JSON.parse(await readFile(await checkedBuildFile(build,base+".json"),"utf8"));
 const filename=full?path.basename(full.file,".tex")+".pdf":base+".pdf";
 const target=await checkedBuildFile(full?.folder??build,filename);
 if(full&&(record.cacheVersion!==1||!record.success||record.draft||record.corpusRevision||
    record.mainFile!==full.file||record.engine!==full.engine||record.inputHash!==full.digest||
    !record.dependencies?.some((d:{file:string})=>d.file===target)))return;
 if(!await dependenciesUnchanged(record.dependencies))return;
 const pdf=await readSyncBytes(target,limit);
 if(pdf.subarray(0,5).toString()!=="%PDF-"||(!full&&record.sha!==checksum(pdf)))return;
 if(full){
   const entry=record.dependencies.find((d:{file:string})=>d.file===target);
   if(!await dependenciesUnchanged([entry]))return;
 }
 return {pdf,recovered:Boolean(record.recovered),cached:true};
}
async function remember(build:string,base:string,folder:string,root:string,files:string[],pdf:Buffer){
 const bib=files.filter(f=>/\.(bib|bst)$/i.test(f)).map(f=>path.resolve(root,f));
 const dependencies=(await buildDependencies(folder,folder,"comparison",bib)).filter(d=>!inside(folder,d.file));
 if(!dependencies.length)return;
 async function store(name:string,data:Buffer|string){
   const target=await checkedBuildFile(build,name),temp=target+"."+randomUUID();
   await writeFile(temp,data,{flag:"wx"});
   try{await rename(temp,target);}finally{await rm(temp,{force:true});}
 }
 await store(base+".pdf",pdf);
 await store(base+".json",JSON.stringify({dependencies,sha:checksum(pdf)}));
 const records=(await readdir(build)).filter(n=>/^compare-[a-f0-9]{64}\.json$/.test(n));
 const ages=await Promise.all(records.map(async name=>({name,time:(await stat(await checkedBuildFile(build,name))).mtimeMs})));
 for(const {name} of ages.sort((a,b)=>b.time-a.time).slice(6)){
   for(const file of [name,name.replace(/json$/,"pdf")])await rm(await checkedBuildFile(build,file),{force:true});
 }
}
export async function comparePdf(home:string,id:string,file:string,key:string,digest:string){
 if(active>=2)throw Error("Two comparison builds are running. Retry shortly.");
 active++;
 try{
   const {source}=await compareSource(home,id,file,key);
   if(!source||hash(source)!==digest)throw Error("The saved text has changed. Reopen Compare changes.");
   if(!/\\(?:documentclass|begin\s*\{document\})/.test(source))throw Error("Choose a complete LaTeX document to view its PDF.");
   const {root,project}=await getProject(home,id);
   const build=await projectBuildFolder(home,id);
   const base="compare-"+hash(JSON.stringify([root,file,digest,project.engine]));
   if(file===project.mainFile){
     try{
       const folder=await projectBuildFolder(home,id,"full",undefined,false);
       const hit=await savedPdf(build,"full-compile",{folder,file,digest,engine:project.engine});
       if(hit)return hit;
     }catch{ /* No complete matching full build. */ }
   }
   const hit=await savedPdf(build,base).catch(()=>undefined);
   if(hit)return hit;
   const folder=await mkdtemp(path.join(tmpdir(),"aw-compare-"));
   try{
     const files=await projectFiles(root);
     await prepareBuildFolders(folder,files);
     await writeFile(path.join(folder,"comparison.tex"),source,"utf8");
     const dirs=[".",path.dirname(path.join(root,file)),root].map(d=>d.replaceAll("\\","/")+"/");
     const env:NodeJS.ProcessEnv={openout_any:"p"};
     for(const name of ["TEXINPUTS","BIBINPUTS","BSTINPUTS"])env[name]=[...dirs,process.env[name]??""].join(path.delimiter);
     const magic=source.match(/%\s*!?\s*TeX\s+(?:TS-)?program\s*=\s*(pdflatex|xelatex|lualatex)/i)?.[1]?.toLowerCase();
     const cmd=compilationCommand(magic??project.engine,"comparison.tex",".");
     const result=await run(cmd.command,cmd.args,folder,{env});
     const log=await readFile(path.join(folder,"comparison.log"),"utf8").catch(()=>result.output);
     const pdf=await readSyncBytes(path.join(folder,"comparison.pdf"),96*1024*1024).catch(()=>null);
     const outcome=compilationOutcome(result.code,!!pdf,!!pdf,log);
     if(!pdf||!outcome.success||pdf.subarray(0,5).toString()!=="%PDF-"){
       const issue=log.split(/\r?\n/).find(l=>/Error:|^! |^.*\.tex:\d+: /.test(l));
       throw Error(issue?.slice(0,220)??"No PDF produced. Check the document and its included files.");
     }
     if(!outcome.recovered)await remember(build,base,folder,root,files,pdf).catch(()=>undefined);
     return {pdf,recovered:outcome.recovered,cached:false};
   }finally{await rm(folder,{recursive:true,force:true,maxRetries:2});}
 }finally{active--;}
}
