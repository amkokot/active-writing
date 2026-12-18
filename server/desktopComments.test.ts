import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {checked} from "./commands.ts";
import {registerProject,parseProject} from "./projects.ts";
import {readWorkbench,writeWorkbench} from "./workbenchStore.ts";
import {makeReviewComment} from "../src/review.ts";
import {configureCommentPaths,commentSharingSettings,exportComments,importRepositoryComments} from "./commentSharing.ts";
import {desktopCommentPreview,publishDesktopComments} from "./desktopComments.ts";

test("desktop publication checkout shares and imports comments through exact source mappings",async()=>{
 const base=await mkdtemp(path.join(tmpdir(),"aw-desktop-comments-")),home=path.join(base,"project"),
   paper=path.join(home,"paper"),repo=path.join(base,"checkout"),support=path.join(base,"desktop-github");
 try{
  await mkdir(paper,{recursive:true});await mkdir(path.join(repo,"manuscript"),{recursive:true});
  await mkdir(path.join(support,"state/plans"),{recursive:true});
  const source="\\documentclass{article}\n\\begin{document}\nA sufficiently detailed worked calculation.\n\\end{document}\n";
  await writeFile(path.join(paper,"revision.tex"),source);await writeFile(path.join(repo,"manuscript/note.tex"),source);
  const project=await registerProject(home,"paper","Desktop comment trial"),id=project.id;
  const url="https://github.com/example/comment-trial.git";
  await writeFile(path.join(support,"state/repositories.json"),JSON.stringify({projects:{[id]:{project:id,workspace:home,checkout:repo,url,branch:"main",allow_paths:["manuscript"]}}}));
  await checked("git",["init","-b","main"],repo);
  for(const [k,v]of [["user.name","Trial"],["user.email","trial@example.invalid"]])await checked("git",["config",k,v],repo);
  await checked("git",["add","."],repo);await checked("git",["commit","-m","Initial"],repo);
  const bare=path.join(base,"remote.git");await checked("git",["clone","--bare",repo,bare],base);
  await checked("git",["remote","add","origin",url],repo);
  await checked("git",["fetch",bare,"main:refs/remotes/origin/main"],repo);
  const mapping={"revision.tex":"manuscript/note.tex"},plan=await configureCommentPaths(home,id,mapping);
  await configureCommentPaths(home,id,mapping,plan.review);
  const doc=await parseProject(home,id,true),p=doc.paragraphs[0],store=await readWorkbench(home,id);
  const task=makeReviewComment(doc,{}, {nodeId:p.nodeId,paragraphId:p.id,start:0,end:p.text.length,text:p.text},"Show the intermediate computation.");
  await writeWorkbench(home,id,store.revision,{...store,attentionTasks:[task]});
  await commentSharingSettings(home,id,true);
  const bundle=await exportComments(home,id,"revision.tex");
  assert.equal(bundle.comments[0].sourceSnapshot!.rootFile,"manuscript/note.tex");
  assert.equal(JSON.stringify(bundle).includes(paper),false);
  const preview=await desktopCommentPreview(home,id);
  await assert.rejects(publishDesktopComments(home,id,"wrong"),/review changed/i);
  await publishDesktopComments(home,id,preview.commentPreview.review,{push:async(root,args)=>checked("git",args.map(a=>a==="origin"?bare:a),root)});
  const changed=await checked("git",["diff-tree","--no-commit-id","--name-only","-r","HEAD"],repo);
  assert.ok(changed.split("\n").every(f=>f.startsWith("aw/comments/")));
  const shared=JSON.parse(await readFile(path.join(repo,preview.commentPreview.file),"utf8"));
  shared.comments[0].review.body="A collaborator asks for one more algebraic line.";
  await writeFile(path.join(repo,"aw/comments/collaborator.json"),JSON.stringify(shared));
  assert.equal((await importRepositoryComments(home,id)).added,1);
  const after=await readWorkbench(home,id);
  assert.equal(after.attentionTasks[1].sourceSnapshot!.rootFile,"revision.tex");
  assert.equal(after.attentionTasks[1].sourceSnapshot!.paragraphs[0].file,"revision.tex");
  assert.equal((await importRepositoryComments(home,id)).added,0);
  assert.equal(await readFile(path.join(paper,"revision.tex"),"utf8"),source);
 }finally{await rm(base,{recursive:true,force:true})}
});
