import test from 'node:test';
import assert from 'node:assert/strict';
import {checkLink,linkOptions,readingScheduler} from './awLinkReading.mjs';
import {syncHash} from '../server/syncProtocol.ts';
test('reading setup binds approved host, desktop owner and exact baseline bytes',()=>{
 const bytes=Buffer.from('baseline'),s={projectId:'project',device:{id:'desktop'},id:'snapshot',ancestors:[],records:[]};
 const p={version:1,sshAlias:'approved',projectId:s.projectId,desktopDeviceId:'desktop',snapshotId:'snapshot',packetSha256:syncHash(bytes),packetBytes:bytes.length,desktopWorkspace:'/data/p',remoteTool:'/installed/scripts/awSync.ts',mainFile:'main.tex',rawArraysIncluded:false};
 assert.equal(checkLink(p,s,bytes,'approved').workspace,'/data/p');
 for(const change of [{sshAlias:'different'},{projectId:'other'},{desktopDeviceId:'other'},{packetSha256:'0'.repeat(64)},{packetBytes:99},{rawArraysIncluded:true},{remoteTool:'relative'},{desktopWorkspace:'/data\ncommand'}])assert.throws(()=>checkLink({...p,...change},s,bytes,'approved'));
 assert.throws(()=>checkLink(p,{...s,ancestors:['missing']},bytes,'approved'));
 assert.throws(()=>checkLink(p,{...s,records:[{external:true}]},bytes,'approved'));
});
test('setup commit requires exact review and explicit scopes',()=>{
 const args=['--workspace','control','--packet','p','--link-plan','l','--destination','new','--host','approved'];
 assert.equal(linkOptions(args).host,'approved');
 assert.throws(()=>linkOptions([...args,'--commit']));
 assert.throws(()=>linkOptions([...args,'--review','hash']));
 assert.throws(()=>linkOptions([...args,'--host','other']));
 assert.throws(()=>linkOptions([...args,'--run-code','yes']));
 assert.equal(linkOptions([...args,'--review','hash','--commit']).commit,true);
});


test('new reading links honor shared enrollment without starting a nonexistent per-project task',()=>{
 const shared=JSON.stringify({sharedPool:true,enrolled:true,removed:false,projectId:'paper'});
 assert.deepEqual(readingScheduler(shared+'\nReading sync uses the existing shared worker.','C:/Aw/reading','paper'),{shared:true});
 assert.throws(()=>readingScheduler(shared,'C:/Aw/reading','different'),/different scope/);
 assert.equal(readingScheduler('ordinary standalone installer','C:/Aw/reading','paper').shared,false);
});


test('reading enrollment uses the project chooser without creating project desktop icons',async()=>{
 const {readFile}=await import('node:fs/promises');
 const setup=await readFile(new URL('./awLinkReading.mjs',import.meta.url),'utf8');
 assert.ok(setup.includes('await registerLinkedWorkspace(control,home,plan.projectId)'));
 assert.ok(setup.includes('installSyncTask.ps1'));
 assert.doesNotMatch(setup,/installReadingShortcut|shortcut installation/);
 const compatibility=await readFile(new URL('./installReadingShortcut.ps1',import.meta.url),'utf8');
 assert.doesNotMatch(compatibility,/CreateShortcut|WriteAllText|New-Item/);
 const general=await readFile(new URL('./installDesktopShortcut.ps1',import.meta.url),'utf8');
 assert.ok(general.includes('Active Writing.lnk'));
});
