import {readFile,lstat,writeFile,rename,unlink,mkdir,open,readdir} from 'node:fs/promises';
import path from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash,randomUUID} from 'node:crypto';
const hash=b=>createHash('sha256').update(b).digest('hex');
const name='.paperfocus/device-sync/auto/ssh-routes.json';
const valid=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._@-]{0,180}$/.test(s);
export function validateRoutes(c){
 if(c?.version!==1||typeof c.enabled!=='boolean'||(c.allowSignInPrompt!==undefined&&typeof c.allowSignInPrompt!=='boolean')||!valid(c.target)||c.target.includes('@')||!valid(c.hostname)||!valid(c.user)
 ||!Array.isArray(c.routes)||c.routes.length<2||c.routes.length>3||new Set(c.routes.map(r=>r.jump)).size!==c.routes.length
 ||c.routes.some(r=>!valid(r.jump)||!valid(r.hostname)||!valid(r.user)))throw Error('Invalid bounded SSH route configuration.');
 return c;
}
export function routeStanza(raw,target){
 if(Buffer.byteLength(raw)>128000||/\0|^\s*(?:Include|Match)\s/im.test(raw))throw Error('Complex SSH configuration: automatic editing held.');
 const lines=raw.split(/(?<=\n)/),found=[];
 for(let i=0;i<lines.length;i++)if(new RegExp('^Host '+target.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*$','i').test(lines[i].trimEnd())){
  let end=i+1;while(end<lines.length&&!/^\s*Host\s/i.test(lines[end]))end++;
  found.push({start:i,end});
 }
 if(found.length!==1)throw Error('Expected one exact SSH Host stanza; automatic editing held.');
 const {start,end}=found[0],body=lines.slice(start,end).join('');
 const jumps=[...body.matchAll(/^\s*ProxyJump\s+(\S+)\s*$/gim)];
 if(jumps.length!==1)throw Error('Expected one simple ProxyJump; current configuration preserved.');
 return {lines,start,end,body,jump:jumps[0][1]};
}
export function replaceJump(raw,target,from,to){
 const s=routeStanza(raw,target);if(s.jump!==from)throw Error('SSH route changed since inspection; preserved.');
 s.lines.splice(s.start,s.end-s.start,s.body.replace(/^(\s*ProxyJump\s+)\S+([ \t]*\r?)$/im,(_,prefix,suffix)=>prefix+to+suffix));
 return s.lines.join('');
}
export function routeStep(previous,{now,fingerprint,eligible,route,ok}){
 const s={...previous,version:1};
 if(!eligible)return {...s,status:'waiting-network',fingerprint:'',stableSince:0,failures:0,firstFailure:0,nextCheckAt:now+60000};
 if(s.fingerprint!==fingerprint||s.route!==route||s.stableSince>now||(s.lastObservation!==undefined&&(now<s.lastObservation||now-s.lastObservation>600000))){s.fingerprint=fingerprint;s.stableSince=now;s.failures=0;s.firstFailure=0;}
 s.route=route;s.lastObservation=now;
 if(ok)return {...s,status:'healthy',failures:0,firstFailure:0,nextCheckAt:now+300000};
 s.firstFailure=s.failures?s.firstFailure:now;s.failures=(s.failures??0)+1;
 const recent=(s.switches??[]).filter(t=>t<=now&&now-t<3600000);s.switches=recent;
 const sustained=s.failures>=3&&now-s.firstFailure>=120000&&now-s.stableSince>=120000;
 s.status=sustained&&recent.length<2&&(!recent.length||now-recent.at(-1)>=600000)?'try-alternate':'waiting-failure';
 s.nextCheckAt=now+(sustained?300000:60000);return s;
}
async function ordinary(file,max=128000){const info=await lstat(file);if(info.isSymbolicLink()||!info.isFile()||info.size>max)throw Error('Expected bounded ordinary route file.');return readFile(file,'utf8');}
async function atomic(file,text){const tmp=file+'.tmp-'+randomUUID();try{await writeFile(tmp,text,{flag:'wx',mode:0o600});await rename(tmp,file);}finally{await unlink(tmp).catch(()=>{});}}
async function runSsh(args){
 const {spawnOwnedSsh}=await import('./ownedProcess.ts');const p=await spawnOwnedSsh(args);
 let out='',err='';p.stdout.on('data',d=>out=(out+d).slice(-18000));p.stderr.on('data',d=>err=(err+d).slice(-2000));p.stdin.on('error',()=>{});p.stdin.end();
 const timer=setTimeout(()=>p.kill(),18000);const exit=await new Promise(r=>{p.once('close',r);p.once('error',()=>r(-1));});clearTimeout(timer);return {exit,out,err};
}
async function effective(alias,extra=[]){
 const r=await runSsh(['-G',...extra,alias]);if(r.exit!==0)throw Error('Unable to inspect effective SSH settings.');
 const fields={};for(const line of r.out.split(/\r?\n/)){const [k,...rest]=line.split(' ');if(['hostname','user','port','proxyjump','proxycommand','stricthostkeychecking'].includes(k))fields[k]=rest.join(' ');}
 return fields;
}
async function checkIdentity(c,route){
 const target=await effective(c.target,['-J',route.jump]),jump=await effective(route.jump);
 if(target.hostname!==c.hostname||target.user!==c.user||target.port!=='22'||!['true','yes'].includes(target.stricthostkeychecking)
 ||jump.hostname!==route.hostname||jump.user!==route.user||jump.port!=='22'||(jump.proxyjump&&jump.proxyjump!=='none')||(jump.proxycommand&&jump.proxycommand!=='none'))throw Error('SSH identity/host/port or gateway scope changed; held.');
}
export async function probeRoute(c,route){
 await checkIdentity(c,route);
 const marker='AW_ROUTE_'+randomUUID().replaceAll('-','');
 const ssh=process.platform==='win32'?path.join(process.env.SystemRoot||'C:\\Windows','System32/OpenSSH/ssh.exe'):'ssh';
 const proxy=`"${ssh}" -oBatchMode=yes -oStrictHostKeyChecking=yes -oConnectTimeout=7 -oConnectionAttempts=1 -W %h:%p ${route.jump}`;
 const r=await runSsh(['-T','-o','ProxyCommand='+proxy,'-o','BatchMode=yes' ,'-o','NumberOfPasswordPrompts=0','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=7','-o','ConnectionAttempts=1','-o','ClearAllForwardings=yes',c.target,`printf '${marker}\\n'; hostname`]);
 const lines=r.out.trim().split(/\r?\n/);
 return {failureKind:/Permission denied|Authentication failed|Too many authentication failures/i.test(r.err)?'authentication':'connection',ok:r.exit===0&&lines.includes(marker)&&[c.hostname,c.hostname.split('.')[0]].includes(lines.at(-1)),detail:r.exit===0?'Desktop identity probe returned.':r.err.split(/\r?\n/).filter(Boolean).slice(-2).join(' ').slice(0,350)};
}
export async function saveRoute(configFile,expected,target,from,to,stillEligible){
 // The directory claim is not a research lock. A crashed claim holds the edit
 // for inspection; it is never stolen. Temp/backup contain config, not keys.
 const claim=configFile+'.aw-route-lock';const handle=await open(claim,'wx');await handle.close();
 try{
  const raw=await ordinary(configFile);if(hash(raw)!==expected)throw Error('SSH config changed while testing; preserved.');
  const updated=replaceJump(raw,target,from,to);if(!await stillEligible())throw Error('Network changed while testing; current route preserved.');
  const folder=path.join(path.dirname(configFile),'aw-route-backups');await mkdir(folder,{recursive:true});if((await lstat(folder)).isSymbolicLink())throw Error('Linked route backup folder; held.');
  await writeFile(path.join(folder,Date.now()+'-'+randomUUID()+'.config'),raw,{flag:'wx',mode:0o600});
  if(hash(await ordinary(configFile))!==expected)throw Error('SSH config changed; backup and current file preserved.');
  await atomic(configFile,updated);
  const backups=(await readdir(folder)).filter(f=>/^\d+-[a-f0-9-]+\.config$/.test(f)).sort();
  for(const old of backups.slice(0,-8))await unlink(path.join(folder,old));
 }finally{await unlink(claim);}
}
export async function offerSignIn(target){
 if(process.platform!=='win32'||!valid(target)||target.includes('@'))throw Error('Interactive route sign-in needs Windows and a configured alias.');
 const launcher=fileURLToPath(new URL('../scripts/requestSshSignIn.ps1',import.meta.url));
 await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-File',launcher,'-Target',target],{windowsHide:true,timeout:10000,maxBuffer:1000});
}
let busy=false;
export async function checkRoutes(home,{now=Date.now(),configFile=path.join(homedir(),'.ssh/config'),force=false,networkCheck,probe=probeRoute,signIn=offerSignIn}={}){
 if(busy)return {status:'busy'};busy=true;
 try{
  const settings=path.join(home,name),statusFile=settings+'.status.json';let c;
  try{c=validateRoutes(JSON.parse(await ordinary(settings,8000)));}catch(e){if(e.code==='ENOENT')return {status:'not-configured'};throw e;}
  if(!c.enabled)return {status:'disabled'};
  let old={};try{old=JSON.parse(await ordinary(statusFile,16000));}catch(e){if(e.code!=='ENOENT')throw e;}
  if(!force&&old.nextCheckAt>now&&old.nextCheckAt<now+301000)return old;
  const readNetwork=networkCheck??(await import('./syncNetwork.ts')).syncNetworkEligibility;const network=await readNetwork(home);
  if(!network.allowed){const s=routeStep(old,{now,fingerprint:'',eligible:false});await atomic(statusFile,JSON.stringify(s));return s;}
  const raw=await ordinary(configFile),current=routeStanza(raw,c.target).jump;
  const route=c.routes.find(r=>r.jump===current);if(!route)throw Error('Current route is outside approved list; automatic switching held.');
  const result=await probe(c,route);
  let state={...routeStep(old,{now,fingerprint:network.fingerprint,eligible:true,route:current,ok:result.ok}),checkedAt:new Date(now).toISOString(),detail:result.detail};
  if(state.status==='try-alternate'){
   state.status='no-working-alternate';
   for(const candidate of c.routes.filter(r=>r.jump!==current)){
    const first=await probe(c,candidate);if(!first.ok)continue;
    if(!(await probe(c,candidate)).ok)continue;
    if((await probe(c,route)).ok){state={...routeStep(state,{now:Date.now(),fingerprint:network.fingerprint,eligible:true,route:current,ok:true}),detail:'Current route recovered; no switch needed.'};break;}
    await saveRoute(configFile,hash(raw),c.target,current,candidate.jump,async()=>{
     const after=await readNetwork(home);return after.allowed&&after.fingerprint===network.fingerprint;
    });
    const switchedAt=Date.now();state={...state,status:'switched',route:candidate.jump,failures:0,firstFailure:0,switches:[...state.switches,switchedAt],nextCheckAt:switchedAt+300000,detail:'Verified alternate saved. Existing sessions/research were not stopped; clients reconnect normally.'};break;
   }
  }
  if(state.status==='no-working-alternate'&&result.failureKind==='authentication'){
   state.status='sign-in-needed';
   if(c.allowSignInPrompt&&(!state.lastSignInAt||now-state.lastSignInAt>=86400000)){
    // Record before launch: a crash or a cancelled prompt must not open a loop.
    state.lastSignInAt=now;await atomic(statusFile,JSON.stringify(state));await signIn(c.target);
    state.detail='Private sign-in window offered. No password is stored or read by the worker.';
   }
  }
  await atomic(statusFile,JSON.stringify(state));return state;
 }finally{busy=false;}
}
