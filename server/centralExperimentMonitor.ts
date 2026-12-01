import {createHash} from 'node:crypto';
import path from 'node:path';
import {linkedProjectHomes} from './linkedWorkspaces.ts';
import {readExperimentMonitor} from './experimentMonitor.ts';
const catalogues=new Map<string,{until:number;value:ReturnType<typeof linkedProjectHomes>}>();
/** Visible-tab polling reads only small indexed reports already held locally. */
export async function readCentralExperimentMonitor(workspace:string){
 const key=path.resolve(workspace);let cached=catalogues.get(key);
 if(!cached||cached.until<Date.now()){
  if(catalogues.size>16)catalogues.delete(catalogues.keys().next().value!);
  cached={until:Date.now()+10000,value:linkedProjectHomes(workspace)};catalogues.set(key,cached);
  cached.value.catch(()=>{if(catalogues.get(key)===cached)catalogues.delete(key);});
 }
 const catalogue=await cached.value,runs: Array<Awaited<ReturnType<typeof readExperimentMonitor>>['runs'][number]&{projectId:string;projectName:string;projectUrl:string;openLinked:boolean}>=[];
 let unavailable=catalogue.errors.length,truncated=catalogue.truncated;
 for(let offset=0;offset<catalogue.sources.length;offset+=4){
  const batch=await Promise.all(catalogue.sources.slice(offset,offset+4).map(async source=>{
   try{return {source,monitor:await readExperimentMonitor(source.workspace,source.projectId,true)};}catch{return {source};}
  }));
  for(const {source,monitor}of batch){if(!monitor){unavailable++;continue;}unavailable+=monitor.unavailable;truncated||=monitor.truncated;
   for(const run of monitor.runs)runs.push({...run,projectId:source.projectId,projectName:source.name,projectUrl:source.url,openLinked:source.openLinked});
  }
 }
 runs.sort((a,b)=>Number(b.status==='working')-Number(a.status==='working')||b.updatedAt.localeCompare(a.updatedAt)||a.projectName.localeCompare(b.projectName)||a.id.localeCompare(b.id));
 const projects=catalogue.sources.filter(p=>runs.some(r=>r.projectId===p.projectId)).map(p=>({id:p.projectId,name:p.name})).sort((a,b)=>a.name.localeCompare(b.name));
 const result={runs:runs.slice(0,240),projects,unavailable,truncated:truncated||runs.length>240,directory:'',scope:'all-projects'};
 return {...result,etag:`"${createHash('sha256').update(JSON.stringify(result)).digest('hex')}"`};
}
