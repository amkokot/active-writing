import assert from'node:assert/strict';import{test}from'node:test';import{mkdtemp,mkdir,writeFile,readFile}from'node:fs/promises';import{tmpdir}from'node:os';import path from'node:path';
import{registerProject,registry,saveRegistry,parseProject}from'./projects.ts';import{initializeSyncDevice,syncStatus}from'./deviceSync.ts';import{previewSshPeer,commitSshPeer,handleExchangeMessage}from'./syncSsh.ts';import{syncReadingRecords}from'./syncReading.ts';import{readWorkbench,writeWorkbench}from'./workbenchStore.ts';import{emptyWorkbench}from'../src/workbench.ts';import{makeReviewComment}from'../src/review.ts';import{commentContent}from'./syncComments.ts';
test('comment transfer, independent two-way union and repeated catch-up exceed 4MB safely',async()=>{
 const base=await mkdtemp(path.join(tmpdir(),'aw-comment-transfer-')),home=path.join(base,'laptop'),desktop=path.join(base,'desktop'),source='\\documentclass{article}\n\\begin{document}\nThe claim needs detail.\n\\end{document}\n';
 for(const h of [home,desktop]){await mkdir(h+'/paper',{recursive:true});await writeFile(h+'/paper/main.tex',source);await initializeSyncDevice(h,path.basename(h));}
 const project=await registerProject(home,'paper','Comment capacity');await saveRegistry(desktop,await registry(home));const id=project.id;
 const opts={host:'test-desktop',platform:'posix' as const,tool:'/code/scripts/awSync.ts',workspace:'/data/aw',deviceId:(await syncStatus(desktop)).device!.id},peer=await previewSshPeer(home,id,opts);await commitSshPeer(home,id,opts,peer.id);
 const runner=async(_host:string,_cmd:string,input:Buffer)=>Buffer.from(JSON.stringify(await handleExchangeMessage(desktop,id,JSON.parse(input.toString()))));
 const doc=await parseProject(home,id),p=doc.paragraphs.find(p=>p.text.includes('claim needs'))!,selection={paragraphId:p.id,nodeId:p.nodeId,start:0,end:p.text.length,text:p.text};
 const comment=(body:string)=>makeReviewComment(doc,{},selection,body);
 const original=Array.from({length:800},()=>comment('x'.repeat(5200)));await writeWorkbench(home,id,0,{...emptyWorkbench(),attentionTasks:original});
 let result=await syncReadingRecords(home,id,peer.id,runner,{fastOnly:true});assert.deepEqual(result.held,[]);assert.ok(result.copied.includes('comments'));assert.equal((await readWorkbench(desktop,id)).attentionTasks.length,800);
 const a=await readWorkbench(home,id),b=await readWorkbench(desktop,id);await writeWorkbench(home,id,a.revision,{...a,attentionTasks:[...a.attentionTasks,comment('New laptop comment')]});await writeWorkbench(desktop,id,b.revision,{...b,attentionTasks:[...b.attentionTasks,comment('New desktop comment')]});
 result=await syncReadingRecords(home,id,peer.id,runner,{fastOnly:true});assert.deepEqual(result.held,[]);assert.deepEqual(result.issues,[]);assert.ok(result.copied.includes('comments'));
 const left=await readWorkbench(home,id),right=await readWorkbench(desktop,id);assert.equal(left.attentionTasks.length,802);assert.ok(Buffer.byteLength(JSON.stringify(left))>4_000_000);assert.deepEqual(left.attentionTasks.map(commentContent),right.attentionTasks.map(commentContent));
 for(const c of original)assert.deepEqual(commentContent(left.attentionTasks.find(t=>t.id===c.id)!),commentContent(c));
 result=await syncReadingRecords(home,id,peer.id,runner,{fastOnly:true});assert.deepEqual(result.held,[]);assert.ok(!result.copied.includes('comments'));assert.equal(await readFile(home+'/paper/main.tex','utf8'),source);
});
