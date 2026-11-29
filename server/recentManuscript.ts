import {readFile, stat} from 'node:fs/promises';
import path from 'node:path';
import {getProject, projectFiles} from './projects.ts';
import {manuscriptRoots} from './manuscriptRoots.ts';
import {guardedTarget} from './guardedFile.ts';
import type {RecentManuscript} from '../src/recentManuscript.ts';

/** Only source activity counts. Rebuilt PDFs, figures and opening a file do not. */
export function chooseRecentManuscript(sources:Record<string,string>, modified:Record<string,number>, current:string):RecentManuscript|undefined {
 const roots=manuscriptRoots(sources), files=Object.keys(sources);
 const resolve=(from:string,name:string)=>{
  if(/[\\:{}#$]/.test(name)||name.startsWith('/'))return;
  const tex=name.endsWith('.tex')?name:name+'.tex';
  return [path.posix.normalize(tex),path.posix.join(path.posix.dirname(from),tex)]
   .find(file=>file!=='..'&&!file.startsWith('../')&&files.includes(file));
 };
 const candidates=roots.map(file=>{
  const seen=new Set<string>(), pending=[file];let time=0,changedFile=file;
  while(pending.length){
   const next=pending.pop()!;if(seen.has(next))continue;seen.add(next);
   if((modified[next]??0)>time){time=modified[next];changedFile=next;}
   const text=sources[next].replace(/(?<!\\)%[^\r\n]*/g,'');
   for(const match of text.matchAll(/\\(?:input|include)\s*\{([^{}]+)\}/g)){
    const child=resolve(next,match[1].trim());if(child)pending.push(child);
   }
  }
  return {file,changedFile,time};
 }).filter(item=>Number.isFinite(item.time)&&item.time>0);
 if(!candidates.length)return;
 const latest=Math.max(...candidates.map(item=>item.time));
 // Pulls and transfers often stamp a batch together. Prefer the current root
 // within that one-second batch instead of switching on filesystem noise.
 const tied=candidates.filter(item=>latest-item.time<1000);
 const winner=tied.find(item=>item.file===current)??tied.sort((a,b)=>a.file.localeCompare(b.file))[0];
 const item=(value:typeof winner)=>({file:value.file,changedFile:value.changedFile,changedAt:new Date(value.time).toISOString()});
 const alternatives=candidates.filter(value=>value.file!==winner.file)
  .sort((a,b)=>b.time-a.time||a.file.localeCompare(b.file)).slice(0,12).map(item);
 return {...item(winner),alternatives};
}

/** On refresh/menu opening only: no polling, Git commands or per-key scans. */
export async function recentManuscript(home:string,id?:string):Promise<RecentManuscript|undefined> {
 const {project,root}=await getProject(home,id),files=(await projectFiles(root)).filter(file=>file.endsWith('.tex'));
 const sources:Record<string,string>={},modified:Record<string,number>={};
 for(const file of files){
  try{
   const target=await guardedTarget(root,file),before=await stat(target);
   if(before.size>4*1024**2)continue;
   const source=await readFile(target,'utf8'),after=await stat(target);
   if(before.size!==after.size||before.mtimeMs!==after.mtimeMs)continue;
   sources[file]=source;modified[file]=after.mtimeMs;
  }catch(error){if(!['ENOENT','ENOTDIR'].includes((error as NodeJS.ErrnoException).code??''))throw error;}
 }
 return chooseRecentManuscript(sources,modified,project.mainFile);
}
