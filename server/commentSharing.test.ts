import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,rm,access} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {registerProject,parseProject} from "./projects.ts";
import {readWorkbench,writeWorkbench} from "./workbenchStore.ts";
import {makeReviewComment,makeReviewCommentReply} from "../src/review.ts";
import {exportComments,importComments,saveCommentsToRepository,commentSharingSettings,importRepositoryComments,mergeSharedComments} from "./commentSharing.ts";
import {checked} from "./commands.ts";

test("optional Git comment sharing survives different Aw IDs, replies, repeated import, conflicts and source guards",async()=>{
  const home=await mkdtemp(path.join(tmpdir(),"aw-comments-"));
  try{
    for(const dir of ["a","b"]) {await mkdir(path.join(home,dir));await writeFile(path.join(home,dir,"main.tex"),"\\documentclass{article}\n\\begin{document}\nAn explanation with a worked example.\n\\end{document}\n")}
    const a=await registerProject(home,"a","Author"),b=await registerProject(home,"b","Reader");
    const doc=await parseProject(home,a.id,true),p=doc.paragraphs[0];
    let task=makeReviewComment(doc,{}, {paragraphId:p.id,nodeId:p.nodeId,start:0,end:p.text.length,text:p.text},"Expand the calculation.");
    const reply=makeReviewCommentReply(task,"Will show the intermediate line.");
    let store=await readWorkbench(home,a.id);
    await writeWorkbench(home,a.id,store.revision,{...store,attentionTasks:[task,reply]});
    assert.equal((await commentSharingSettings(home,a.id)).enabled,false);
    await assert.rejects(access(path.join(home,"a","aw")));
    assert.equal((await importRepositoryComments(home,b.id)).enabled,false);
    const bundle=await exportComments(home,a.id,"main.tex");
    assert.equal(bundle.comments.length,2);
    assert.equal(bundle.comments[0].sourceSnapshot!.paragraphs.length,1);
    const preview=await importComments(home,b.id,bundle);
    assert.equal((await readWorkbench(home,b.id)).attentionTasks.length,0);
    await assert.rejects(importComments(home,b.id,bundle,true,"wrong"),/Preview|preview/);
    await importComments(home,b.id,bundle,true,preview.review);
    assert.equal((await importComments(home,b.id,bundle)).added,0);
    const local=await readWorkbench(home,b.id);
    local.attentionTasks[0].status="reviewed";
    if(local.attentionTasks[0].review?.kind==="comment"){
      const at=new Date().toISOString();local.attentionTasks[0].review.humanDecision={action:"resolve",at};
      local.attentionTasks[0].review.resolvedAt=at;
    }
    assert.equal(mergeSharedComments(local.attentionTasks,bundle,b.id,doc.files).tasks[0].status,"reviewed");
    const changed=structuredClone(bundle);changed.comments[0].review!.kind==="comment"&&(changed.comments[0].review.body="Explain this more fully.");
    const merged=mergeSharedComments(local.attentionTasks,changed,b.id,doc.files);
    assert.equal(merged.variants,1);
    assert.equal(mergeSharedComments(merged.tasks,changed,b.id,doc.files).added,0);
    const unsafe=structuredClone(bundle);unsafe.comments[0].localJobId="not-a-job";
    assert.throws(()=>mergeSharedComments([],unsafe,b.id,doc.files),/comment|unrelated/);
    await checked("git",["init","-b","main"],path.join(home,"a"));
    await assert.rejects(saveCommentsToRepository(home,a.id,"main.tex"),/Enable/);
    await commentSharingSettings(home,a.id,true);
    const plan=await saveCommentsToRepository(home,a.id,"main.tex");
    await saveCommentsToRepository(home,a.id,"main.tex",plan.review);
    assert.equal((await parseProject(home,a.id,true)).revision,doc.revision);
    assert.equal(JSON.parse(await readFile(path.join(home,"a",plan.file),"utf8")).comments.length,2);
    assert.equal((await importRepositoryComments(home,a.id)).added,0);
    await commentSharingSettings(home,a.id,false);
    assert.equal((await importRepositoryComments(home,a.id)).enabled,false);
  }finally{await rm(home,{recursive:true,force:true})}
});
