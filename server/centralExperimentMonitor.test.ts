import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,lstat} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createPaperProject} from './projectFiles.ts';
import {beginMonitoredRun,receiveMonitorSnapshot,finishMonitoredRun} from './experimentMonitor.ts';
import {readCentralExperimentMonitor} from './centralExperimentMonitor.ts';
import {initializeSyncDevice,captureSyncSnapshot} from './deviceSync.ts';
import {previewSyncClone,commitSyncClone} from './syncClone.ts';
import {registerLinkedWorkspace} from './linkedWorkspaces.ts';
import {projectDataPath} from './projectStorage.ts';
import type {MonitoredExperiment} from '../src/experimentMonitor.ts';
const run=(id='same-id'):MonitoredExperiment=>({version:1,id,title:'Bandwidth sweep',status:'working',startedAt:'2026-12-01T10:00:00Z',updatedAt:'2026-12-01T10:01:00Z',completed:3,total:10});
async function fixture(){const home=await mkdtemp(path.join(os.tmpdir(),'aw-central-monitor-'));const a=await createPaperProject(home,'First project'),b=await createPaperProject(home,'Second project');return {home,a,b};}
test('central experiments combine projects, distinguish repeated run IDs and preserve etags',async()=>{
 const f=await fixture();await beginMonitoredRun(f.home,f.a.id,run());await beginMonitoredRun(f.home,f.b.id,{...run(),title:'Other sweep'});
 await receiveMonitorSnapshot(f.home,f.a.id,[{...run(),title:'Desktop sweep'}]);
 const first=await readCentralExperimentMonitor(f.home),again=await readCentralExperimentMonitor(f.home);
 assert.equal(first.runs.length,3);assert.equal(new Set(first.runs.map(r=>`${r.projectId}:${r.location}:${r.id}`)).size,3);assert.equal(first.projects.length,2);assert.equal(first.etag,again.etag);
 const folder=path.join(projectDataPath(f.home,f.a.id),'research/experiment-monitor');await finishMonitoredRun(folder,'same-id','complete');
 const updated=await readCentralExperimentMonitor(f.home);assert.notEqual(first.etag,updated.etag);assert.equal(updated.runs.at(-1)!.status,'complete');
});
test('unused monitor reads create no project records, and a corrupt project does not hide other runs',async()=>{
 const f=await fixture(),target=path.join(projectDataPath(f.home,f.b.id),'research/experiment-monitor');
 await beginMonitoredRun(f.home,f.a.id,run());await readCentralExperimentMonitor(f.home);await assert.rejects(lstat(target),{code:'ENOENT'});
 await mkdir(target,{recursive:true});await writeFile(path.join(target,'index.json'),'not json');
 const value=await readCentralExperimentMonitor(f.home);assert.equal(value.runs.length,1);assert.equal(value.unavailable,1);
});
test('central monitor includes linked reading homes from either view without launching services',async()=>{
 const f=await fixture(),original=path.join(f.home,'origin');await mkdir(original);const p=await createPaperProject(original,'Linked project');await initializeSyncDevice(original,'Desktop');
 const snap=await captureSyncSnapshot(original,p.id),options={destination:path.join(f.home,'reading'),mainFile:'main.tex',label:'Laptop'};
 const plan=await previewSyncClone(snap,options);await commitSyncClone(snap,options,plan.planId);await registerLinkedWorkspace(f.home,options.destination,p.id);
 await beginMonitoredRun(f.home,f.a.id,run('first'));await beginMonitoredRun(options.destination,p.id,run('linked'));
 const before=await readFile(path.join(f.home,'.paperfocus/projects.json'));
 for(const home of [f.home,options.destination]){const value=await readCentralExperimentMonitor(home);assert.equal(value.runs.length,2);assert.ok(value.runs.some(r=>r.projectName==='Linked project'));assert.equal(value.unavailable,0);}
 assert.deepEqual(await readFile(path.join(f.home,'.paperfocus/projects.json')),before);
 await assert.rejects(lstat(path.join(options.destination,'.paperfocus/launcher')),{code:'ENOENT'});
});
