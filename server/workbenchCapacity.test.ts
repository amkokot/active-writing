import assert from'node:assert/strict';import{test}from'node:test';import{mkdtemp,mkdir,writeFile}from'node:fs/promises';import{tmpdir}from'node:os';import path from'node:path';
import{emptyWorkbench}from'../src/workbench.ts';import{registerProject}from'./projects.ts';import{validateWorkbench,writeWorkbench,readWorkbench,WorkbenchConflict}from'./workbenchStore.ts';
import{Readable}from'node:stream';import{latexMiddleware}from'./latexPlugin.ts';
function history(count:number){return{...emptyWorkbench(),attentionTasks:Array.from({length:count},(_,i)=>({id:'comment-'+i,title:'Retained history',nodeId:'section',route:'local' as const,status:'ready' as const,createdAt:'2026-12-09T00:00:00Z',updatedAt:'2026-12-09T00:00:00Z',reply:'x'.repeat(90000)}))};}
test('mature history above old disk and HTTP budgets saves, reads and keeps revision guards',async()=>{
 const h=await mkdtemp(path.join(tmpdir(),'aw-comment-capacity-'));await mkdir(h+'/paper');await writeFile(h+'/paper/main.tex','\\documentclass{article}\n\\begin{document}Trial\\end{document}');const p=await registerProject(h,'paper','Capacity trial'),v=history(70);
 assert.ok(Buffer.byteLength(JSON.stringify(v))>5_000_000);validateWorkbench(v);const saved=await writeWorkbench(h,p.id,0,v);assert.deepEqual((await readWorkbench(h,p.id)).attentionTasks,v.attentionTasks);await assert.rejects(writeWorkbench(h,p.id,0,emptyWorkbench()),WorkbenchConflict);assert.equal(saved.revision,1);
 const req=Object.assign(Readable.from([JSON.stringify({projectId:p.id,revision:1,data:v})]),{method:'POST',url:'/api/paperfocus/workbench',headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173'}});
 const res:any={setHeader(){},end(s:string){this.body=JSON.parse(s);}};await latexMiddleware(h)(req as any,res,()=>assert.fail('wrong route'));assert.equal(res.statusCode,200);assert.equal(res.body.attentionTasks.length,70);
});
test('expanded capacity still refuses oversized stores without accepting malformed records',()=>{
 assert.throws(()=>validateWorkbench(history(180)),/16 MB/);const v=history(1);v.attentionTasks[0].id='';assert.throws(()=>validateWorkbench(v),/unique|identifier/);
});
