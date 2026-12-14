import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,lstat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {routeStep,routeStanza,replaceJump,validateRoutes,saveRoute} from './sshRouteGuard.mjs';
const input=(now,ok=false,fingerprint='vpn-A')=>({now,ok,fingerprint,eligible:true,route:'trusted-a'});
const source='Host other\r\n  HostName other.example\r\n\r\nHost desktop\r\n  HostName desktop.example\r\n  User researcher\r\n  ProxyJump trusted-a\r\n  IdentityFile ~/.ssh/id_ed25519\r\n\r\nHost trusted-a\r\n  HostName gateway.example\r\n';
test('brief failures, reconnects and clock rollback cannot trigger switching',()=>{
 let s=routeStep({},input(1000));assert.equal(s.status,'waiting-failure');
 s=routeStep(s,input(61000));assert.notEqual(s.status,'try-alternate');
 s=routeStep(s,input(121000,false,'vpn-B'));assert.equal(s.failures,1);
 s=routeStep(s,{...input(181000),eligible:false});assert.equal(s.status,'waiting-network');assert.equal(s.failures,0);
 s=routeStep(s,input(241000));assert.equal(s.failures,1);
 s=routeStep(s,input(100));assert.equal(s.failures,1);
});
test('sustained failures permit verified alternatives, never prefer a different healthy route',()=>{
 let s=routeStep({},input(1000));s=routeStep(s,input(61000));s=routeStep(s,input(121000));assert.equal(s.status,'try-alternate');
 s=routeStep(s,input(181000,true));assert.equal(s.status,'healthy');assert.equal(s.failures,0);assert.equal(s.nextCheckAt,481000);
});
test('cooldown and hourly switch cap prevent oscillation',()=>{
 let s={fingerprint:'vpn-A',route:'trusted-a',stableSince:1000,firstFailure:1000,failures:4,switches:[50000]};
 assert.equal(routeStep(s,input(200000)).status,'waiting-failure');
 assert.equal(routeStep(s,input(700000)).status,'try-alternate');
 assert.equal(routeStep({...s,switches:[2000,3000]},input(700000)).status,'waiting-failure');
});
test('route edit preserves every unrelated byte and holds complex or changed configuration',()=>{
 const result=replaceJump(source,'desktop','trusted-a','trusted-b');assert.equal(result,source.replace('ProxyJump trusted-a','ProxyJump trusted-b'));
 assert.equal(routeStanza(result,'desktop').jump,'trusted-b');
 assert.throws(()=>replaceJump(source,'desktop','old','new'),/changed/);
 for(const prefix of ['Include another.conf\n','Match user somebody\n','Host desktop\n  ProxyJump different\n'])assert.throws(()=>routeStanza(prefix+source,'desktop'));
 assert.throws(()=>routeStanza(source.replace('  ProxyJump trusted-a','  ProxyJump trusted-a\r\n  ProxyJump trusted-b'),'desktop'));
 assert.throws(()=>validateRoutes({version:1,enabled:true,target:'x;bad',hostname:'x',user:'u',routes:[]}));
});
test('guarded route save backs up exact config; changed bytes/network/claims stay untouched',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'aw-route-test-')),file=path.join(dir,'config'),digest=createHash('sha256').update(source).digest('hex');
 try{
  await writeFile(file,source);
  await assert.rejects(saveRoute(file,digest,'desktop','trusted-a','trusted-b',async()=>false),/Network changed/);assert.equal(await readFile(file,'utf8'),source);
  await writeFile(file,source+'# human edit\r\n');await assert.rejects(saveRoute(file,digest,'desktop','trusted-a','trusted-b',async()=>true),/changed/);
  await writeFile(file,source);await saveRoute(file,digest,'desktop','trusted-a','trusted-b',async()=>true);
  assert.equal(await readFile(file,'utf8'),source.replace('ProxyJump trusted-a','ProxyJump trusted-b'));assert.ok((await lstat(path.join(dir,'aw-route-backups'))).isDirectory());
  await writeFile(file+'.aw-route-lock','held');await assert.rejects(saveRoute(file,digest,'desktop','trusted-a','trusted-b',async()=>true),/EEXIST/);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('full fallback loop requires sustained failure and two good candidate probes, then preserves cooldown',async()=>{
 const {checkRoutes}=await import('./sshRouteGuard.mjs');const dir=await mkdtemp(path.join(tmpdir(),'aw-route-loop-'));
 const folder=path.join(dir,'.paperfocus/device-sync/auto');const file=path.join(dir,'config');
 const config={version:1,enabled:true,target:'desktop',hostname:'desktop.example',user:'researcher',routes:[{jump:'trusted-a',hostname:'a.example',user:'researcher'},{jump:'trusted-b',hostname:'b.example',user:'researcher'}]};
 const {mkdir}=await import('node:fs/promises');await mkdir(folder,{recursive:true});await writeFile(path.join(folder,'ssh-routes.json'),JSON.stringify(config));await writeFile(file,source);
 const calls=[];const networkCheck=async()=>({allowed:true,fingerprint:'stable'});const probe=async(c,r)=>{calls.push(r.jump);return {ok:r.jump==='trusted-b',detail:'fixture'};};
 try{
  await checkRoutes(dir,{now:1000,configFile:file,networkCheck,probe});await checkRoutes(dir,{now:61000,configFile:file,networkCheck,probe});
  assert.equal(await readFile(file,'utf8'),source);
  const s=await checkRoutes(dir,{now:121000,configFile:file,networkCheck,probe});assert.equal(s.status,'switched');assert.deepEqual(calls,['trusted-a','trusted-a','trusted-a','trusted-b','trusted-b','trusted-a']);
  assert.equal(routeStanza(await readFile(file,'utf8'),'desktop').jump,'trusted-b');
  const skipped=await checkRoutes(dir,{now:s.nextCheckAt-1,configFile:file,networkCheck,probe});assert.equal(skipped.status,'switched');assert.equal(calls.length,6);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('a rejected second candidate probe never edits SSH config',async()=>{
 const {checkRoutes}=await import('./sshRouteGuard.mjs');const dir=await mkdtemp(path.join(tmpdir(),'aw-route-loop-'));const folder=path.join(dir,'.paperfocus/device-sync/auto');const file=path.join(dir,'config');
 const {mkdir}=await import('node:fs/promises');await mkdir(folder,{recursive:true});await writeFile(file,source);
 await writeFile(path.join(folder,'ssh-routes.json'),JSON.stringify({version:1,enabled:true,target:'desktop',hostname:'desktop.example',user:'u',routes:[{jump:'trusted-a',hostname:'a',user:'u'},{jump:'trusted-b',hostname:'b',user:'u'}]}));
 let count=0;const options={configFile:file,networkCheck:async()=>({allowed:true,fingerprint:'stable'}),probe:async(c,r)=>({ok:r.jump==='trusted-b'&&++count===1,detail:'fixture'})};
 try{await checkRoutes(dir,{...options,now:1000});await checkRoutes(dir,{...options,now:61000});assert.equal((await checkRoutes(dir,{...options,now:121000})).status,'no-working-alternate');assert.equal(await readFile(file,'utf8'),source);}
 finally{await rm(dir,{recursive:true,force:true});}
});

test('confirmed authentication failure offers only one opt-in private sign-in per day',async()=>{
 const {checkRoutes}=await import('./sshRouteGuard.mjs');const dir=await mkdtemp(path.join(tmpdir(),'aw-route-auth-')),folder=path.join(dir,'.paperfocus/device-sync/auto'),file=path.join(dir,'config');
 const {mkdir}=await import('node:fs/promises');await mkdir(folder,{recursive:true});await writeFile(file,source);
 await writeFile(path.join(folder,'ssh-routes.json'),JSON.stringify({version:1,enabled:true,allowSignInPrompt:true,target:'desktop',hostname:'desktop.example',user:'u',routes:[{jump:'trusted-a',hostname:'a',user:'u'},{jump:'trusted-b',hostname:'b',user:'u'}]}));
 let prompts=0;const options={configFile:file,networkCheck:async()=>({allowed:true,fingerprint:'stable'}),probe:async()=>({ok:false,failureKind:'authentication',detail:'Permission denied'}),signIn:async()=>{prompts++;}};
 try{await checkRoutes(dir,{...options,now:1000});await checkRoutes(dir,{...options,now:61000});assert.equal((await checkRoutes(dir,{...options,now:121000})).status,'sign-in-needed');await checkRoutes(dir,{...options,now:421000});assert.equal(prompts,1);assert.equal(await readFile(file,'utf8'),source);}
 finally{await rm(dir,{recursive:true,force:true});}
});


test('a long sleep resets the failure window without discarding the switch cooldown',()=>{
 let s=routeStep({},input(1000));s=routeStep(s,input(61000));s={...s,switches:[50000]};
 s=routeStep(s,input(1800000));assert.equal(s.failures,1);assert.equal(s.firstFailure,1800000);assert.notEqual(s.status,'try-alternate');
});


test('private sign-in launchers parse in Windows PowerShell and keep errors visible',{skip:process.platform!=='win32'},async()=>{
 const {spawnSync}=await import('node:child_process');
 const check=`$errors=$null;$tokens=$null;foreach($p in @('scripts/sshRouteSignIn.ps1','scripts/requestSshSignIn.ps1')){[void][System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path -LiteralPath $p).Path,[ref]$tokens,[ref]$errors);if($errors.Count){Write-Error ($errors|Out-String);exit 1}}`;
 const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',check],{encoding:'utf8',timeout:15000,windowsHide:true});
 assert.equal(result.status,0,result.stderr);
 assert.match(await readFile('scripts/requestSshSignIn.ps1','utf8'),/'-NoExit'/);
});
