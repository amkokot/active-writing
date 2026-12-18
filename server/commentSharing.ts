import {createHash} from "node:crypto";
import {readFile,readdir} from "node:fs/promises";
import path from "node:path";
import {getProject,parseProject} from "./projects.ts";
import {readWorkbench,writeWorkbench,validateWorkbench} from "./workbenchStore.ts";
import {blankReviewStore} from "./syncComments.ts";
import {guardedTarget,guardedFileHash,saveGuardedFile} from "./guardedFile.ts";
import type {AttentionTask} from "../src/types.ts";
import {checked} from "./commands.ts";

const digest=(v:unknown)=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
async function sharingRoot(home:string,id:string){
  const {root}=await getProject(home,id);
  try{return (await checked("git",["--no-optional-locks","rev-parse","--show-toplevel"],root)).trim()}catch{return root}
}
export async function commentSharingSettings(home:string,id:string,enabled?:boolean){
  const root=await sharingRoot(home,id),file="aw/comments/settings.json";
  const target=await guardedTarget(root,file,enabled!==undefined);
  let current={format:"active-writing-comment-sharing",version:1,enabled:false};
  try{current=JSON.parse(await readFile(target,"utf8"))}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e}
  if(current.format!=="active-writing-comment-sharing"||current.version!==1||typeof current.enabled!=="boolean")throw Error("Unrecognized shared-comment settings. Inspect the repository file.");
  if(enabled!==undefined)await saveGuardedFile(root,file,await guardedFileHash(root,file,10000),
    Buffer.from(JSON.stringify({...current,enabled},null,2)+"\n"),10000);
  return {...current,...(enabled!==undefined?{enabled}:{}),repository:root};
}
const relative=(p:string)=>!!p && !p.includes("\\") && !p.startsWith("/") && !p.includes(":") &&
  !p.split("/").some(part=>!part || part==="." || part===".." || part.startsWith(".")) && !/[\x00-\x1f]/.test(p);
export interface CommentBundle {format:"active-writing-comments";version:1;comments:AttentionTask[]}

export async function exportComments(home:string,id:string,rootFile:string):Promise<CommentBundle>{
  const doc=await parseProject(home,id,true,rootFile),store=await readWorkbench(home,id);
  const roots=new Set(store.attentionTasks.filter(t=>t.review?.kind==="comment" && !t.review.replyTo &&
    t.status!=="reviewed" && t.sourceSnapshot?.rootFile===doc.project.mainFile).map(t=>t.id));
  const comments=store.attentionTasks.filter(t=>t.review?.kind==="comment" &&
    t.sourceSnapshot?.rootFile===doc.project.mainFile && (roots.has(t.id)||!!t.review.replyTo && roots.has(t.review.replyTo))).map(t=>{
      const snap=t.sourceSnapshot!,p=snap.paragraphs.find(p=>p.id===snap.focusParagraphId)??snap.paragraphs[0];
      if(!p?.file || !relative(p.file)||!relative(snap.rootFile))throw Error("A comment lacks a portable relative source location. Inspect it before sharing.");
      const r=t.review!;
      if(r.kind!=="comment")throw Error("Choose comments.");
      return {id:t.id,title:t.title,nodeId:t.nodeId,paragraphId:t.paragraphId,route:"local",status:"queued",
        createdAt:t.createdAt,updatedAt:t.updatedAt,review:{kind:"comment",author:r.author,body:r.body,quote:r.quote,
          start:r.start,end:r.end,...(r.replyTo?{replyTo:r.replyTo}:{})},
        sourceSnapshot:{version:1,projectId:"shared-comments",rootFile:snap.rootFile,revision:snap.revision,scope:"paragraph",
          nodeId:p.nodeId,nodeTitle:snap.nodeTitle,focusParagraphId:p.id,paragraphs:[{id:p.id,nodeId:p.nodeId,file:p.file,text:p.text,
            ...(p.command?{command:p.command}:{})}]}} as AttentionTask;
    });
  validateWorkbench({...blankReviewStore(),attentionTasks:comments});
  return {format:"active-writing-comments",version:1,comments};
}

export function mergeSharedComments(local:AttentionTask[],bundle:unknown,projectId:string,files:string[]){
  const b=bundle as CommentBundle;
  if(!b || b.format!=="active-writing-comments" || b.version!==1 || !Array.isArray(b.comments) ||
    Buffer.byteLength(JSON.stringify(b))>8_000_000)throw Error("Choose an Aw comments file smaller than 8 MB.");
  validateWorkbench({...blankReviewStore(),attentionTasks:b.comments});
  const tasks=[...local], ids=new Set(b.comments.map(t=>t.id));
  if(ids.size!==b.comments.length)throw Error("Duplicate comment identities in sharing file.");
  let added=0,variants=0;
  const content=(t:AttentionTask)=>({id:t.id,body:t.review?.kind==="comment"?t.review.body:"",snapshot:t.sourceSnapshot,
    quote:t.review?.kind==="comment"?t.review.quote:"",replyTo:t.review?.kind==="comment"?t.review.replyTo:undefined});
  for(const raw of b.comments){
    if(Object.keys(raw).some(k=>!["id","title","nodeId","paragraphId","route","status","createdAt","updatedAt","review","sourceSnapshot"].includes(k)))
      throw Error("Comment bundle contains unrelated task state.");
    const parent=raw.review?.kind==="comment"?raw.review.replyTo:undefined;
    if(raw.review?.kind!=="comment" || !raw.sourceSnapshot || raw.sourceSnapshot.paragraphs.length!==1 ||
      !relative(raw.sourceSnapshot.rootFile) || !files.includes(raw.sourceSnapshot.rootFile) ||
      raw.sourceSnapshot.paragraphs.some(p=>!p.file||!relative(p.file)||!files.includes(p.file)) ||
      parent && !ids.has(parent)&&!tasks.some(t=>t.id===parent))
      throw Error("Comment source or parent isn't in this project. Import into the matching paper repository.");
    const task=structuredClone(raw);
    task.sourceSnapshot!.projectId=projectId;
    task.route="local";task.status="queued";
    // Sharing is append-only. A remote reply never resolves a local comment.
    const r=task.review!;if(r.kind==="comment"){delete r.resolvedAt;delete r.humanDecision;}
    const existing=tasks.find(t=>t.id===task.id);
    if(existing){
      // Local capture may hold more source context; compare the authored
      // comment rather than replacing that capture with its portable excerpt.
      if(existing.review?.kind==="comment" && r.kind==="comment" &&
        existing.sourceSnapshot?.rootFile===task.sourceSnapshot?.rootFile &&
        existing.review.body===r.body && existing.review.quote===r.quote && existing.review.replyTo===r.replyTo)continue;
      task.id="shared-variant-"+digest(content(task));
      if(tasks.some(t=>t.id===task.id))continue;
      task.title=task.title.slice(0,99000)+" (shared revision)";variants++;
    }
    tasks.push(task);added++;
  }
  validateWorkbench({...blankReviewStore(),attentionTasks:tasks});
  return {tasks,added,variants};
}
export async function importComments(home:string,id:string,bundle:unknown,commit=false,review?:string){
  const {project,root}=await getProject(home,id),store=await readWorkbench(home,id);
  const doc=await parseProject(home,id,true);
  const merged=mergeSharedComments(store.attentionTasks,bundle,id,doc.files);
  const token=digest({project:id,revision:store.revision,root,main:project.mainFile,bundle});
  if(commit){
    if(review!==token)throw Error("Comments changed since preview. Preview the import again.");
    if(merged.added)await writeWorkbench(home,id,store.revision,{...store,attentionTasks:merged.tasks});
  }
  return {review:token,added:merged.added,variants:merged.variants,committed:commit,sourceChanged:false};
}
export async function saveCommentsToRepository(home:string,id:string,rootFile:string,review?:string){
  if(!(await commentSharingSettings(home,id)).enabled)throw Error("Enable shared comments for this repository first.");
  const {root}=await getProject(home,id),bundle=await exportComments(home,id,rootFile);
  const opts=["--no-optional-locks","-c","core.hooksPath=/dev/null","-c","maintenance.auto=false"];
  const repo=(await checked("git",[...opts,"rev-parse","--show-toplevel"],root)).trim();
  const file="aw/comments/"+digest({id,rootFile}).slice(0,20)+".json";
  await guardedTarget(repo,file,true);
  const before=await guardedFileHash(repo,file,8_000_000),token=digest({repo,file,before,bundle});
  if(review){
    if(review!==token)throw Error("Repository or comments changed. Preview again.");
    await saveGuardedFile(repo,file,before,Buffer.from(JSON.stringify(bundle,null,2)+"\n"),8_000_000);
  }
  return {review:token,repository:repo,file,comments:bundle.comments.length,saved:!!review,
    note:"Commit this comment file with your normal Git workflow. Saving does not commit or push."};
}
export async function importRepositoryComments(home:string,id:string){
  if(!(await commentSharingSettings(home,id)).enabled)return {enabled:false,added:0};
  const root=await sharingRoot(home,id),folder=path.dirname(await guardedTarget(root,"aw/comments/settings.json"));
  let added=0;
  const names=(await readdir(folder)).filter(f=>f.endsWith(".json")&&f!=="settings.json").sort();
  if(names.length>100)throw Error("Too many comment bundles. Import selected files.");
  const doc=await parseProject(home,id,true),store=await readWorkbench(home,id);
  let tasks=store.attentionTasks,bytes=0;
  for(const name of names){
    const raw=await readFile(await guardedTarget(root,"aw/comments/"+name));bytes+=raw.length;
    if(bytes>8_000_000)throw Error("Comment batch exceeds 8 MB. Import selected files.");
    const merged=mergeSharedComments(tasks,JSON.parse(raw.toString("utf8")),id,doc.files);
    tasks=merged.tasks;added+=merged.added;
  }
  if(added)await writeWorkbench(home,id,store.revision,{...store,attentionTasks:tasks});
  return {enabled:true,added};
}
