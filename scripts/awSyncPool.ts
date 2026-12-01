// One laptop process shares the already guarded followers; no worker per tab.
import path from 'node:path';
import {readdir,writeFile,rename} from 'node:fs/promises';
import {readReadingPool,sharedReadingPool} from '../server/sharedReadingPool.ts';
import {setPriority,constants} from 'node:os';
import {autoSyncStatus} from '../server/syncAuto.ts';
import {followLiveReading} from '../server/syncLive.ts';
import {checkRoutes} from '../server/sshRouteGuard.mjs';
const args=process.argv.slice(2);
if(args.length===4&&args[0]==='--workspace'&&args[2]==='--scopes'){
 const home=path.resolve(args[1]),file=path.resolve(args[3]);
 if(path.dirname(file)!==path.join(home,'.paperfocus/device-sync/auto'))throw Error('Shared pool settings must stay in the controlling Aw home.');
 try{setPriority(0,constants.priority.PRIORITY_BELOW_NORMAL);}catch{}
 let stopping=false;process.on('SIGINT',()=>{stopping=true;});process.on('SIGTERM',()=>{stopping=true;});
 const pool=sharedReadingPool((scope,signal)=>followLiveReading(scope.workspace,scope.projectId,signal,value=>console.log(JSON.stringify({workspace:scope.workspace,projectId:scope.projectId,...value as object})),{fastOnly:scope.fastOnly}),async scope=>{
  const {config}=await autoSyncStatus(scope.workspace,scope.projectId);return !!config?.enabled&&config.readingOnly===true&&config.mode==='safe';
 });
 try{while(!stopping){
  try{
  // Optional route recovery shares this runtime. Its healthy path is throttled
  // to five minutes; it never blocks scope reconciliation or guarded saves.
  void checkRoutes(home).catch(error=>console.error(JSON.stringify({scope:'ssh-route-guard',detail:(error as Error).message})));
  await pool.reconcile(await readReadingPool(file));
   const state={version:1,pid:process.pid,at:new Date().toISOString(),scopes:pool.status()},temp=file+'.status-'+process.pid+'.tmp';
   await writeFile(temp,JSON.stringify(state));await rename(temp,file+'.status.json');
  }catch(error){console.error(JSON.stringify({scope:'shared-reading-pool',detail:(error as Error).message}));}
  for(let n=0;n<30&&!stopping;n++)await new Promise(resolve=>setTimeout(resolve,1000));
 }}finally{await pool.close();}
}else{
if(args.length!==4||args[0]!=='--workspace'||args[2]!=='--exclude'||!/^[-A-Za-z0-9_]{1,100}(?:,[-A-Za-z0-9_]{1,100}){0,31}$/.test(args[3]))throw Error('Use --workspace HOME --exclude EXISTING_LIVE_PROJECT[,PROJECT]');
const home=path.resolve(args[1]),excluded=new Set(args[3].split(',')),controller=new AbortController();
try{setPriority(0,constants.priority.PRIORITY_BELOW_NORMAL);}catch{}
process.on('SIGINT',()=>controller.abort());process.on('SIGTERM',()=>controller.abort());
const projects=await readdir(path.join(home,'.paperfocus/device-sync/auto'),{withFileTypes:true});
const work=[];
for(const item of projects){
 if(!item.isDirectory()||excluded.has(item.name)||!/^[A-Za-z0-9_-]{1,100}$/.test(item.name))continue;
 const {config}=await autoSyncStatus(home,item.name);
 if(!config?.enabled||!config.readingOnly||config.mode!=='safe')continue;
 work.push(followLiveReading(home,item.name,controller.signal,value=>console.log(JSON.stringify({projectId:item.name,...value as object})),{fastOnly:true}));
 // Stagger initial SSH setup; ongoing passes share the single fast slot.
 await new Promise(resolve=>setTimeout(resolve,400));
}
await Promise.all(work);
}
