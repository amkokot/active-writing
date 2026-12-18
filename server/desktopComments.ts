import {withRecordLock} from "./recordLock.ts";
import {privateSyncPath} from "./deviceSync.ts";
import {saveImmutableSyncArtifact} from "./syncStaging.ts";
import {commentSharingSettings,saveCommentsToRepository,importRepositoryComments} from "./commentSharing.ts";
import {projectGitStatus} from "./projectGit.ts";
import {getProject} from "./projects.ts";
import {checked} from "./commands.ts";
import {syncHash} from "./syncProtocol.ts";

const opts=["--no-optional-locks","-c","gc.auto=0","-c","maintenance.auto=false","-c","core.hooksPath=/dev/null"];
export async function desktopCommentPreview(home:string,id:string){
  const project=(await getProject(home,id)).project;
  const plan=await saveCommentsToRepository(home,id,project.mainFile),status=await projectGitStatus(home,id);
  if(status.conflicts || status.behind || status.ahead)throw Error("Pull or push existing desktop commits before publishing comments.");
  if(status.paths.some(p=>p!==plan.file&&p!=="aw/comments/settings.json"))throw Error("The publication checkout has other unfinished edits. Commit or resolve those first.");
  const review=syncHash(JSON.stringify({plan:plan.review,git:status.review}));
  return {status,commentPreview:{...plan,review,saveReview:plan.review,url:status.url}};
}
export async function publishDesktopComments(home:string,id:string,review:string,runtime:{push?:(root:string,args:string[])=>Promise<string>}={}){
  return withRecordLock(await privateSyncPath(home,"git/"+id+"/operation",true),async()=>{
    const preview=await desktopCommentPreview(home,id),{status,commentPreview:p}=preview;
    if(review!==p.review)throw Error("Comment review changed. Review again before publishing.");
    await saveCommentsToRepository(home,id,(await getProject(home,id)).project.mainFile,p.saveReview);
    const files=[p.file,"aw/comments/settings.json"];
    await checked("git",[...opts,"add","--",...files],status.root);
    const changes=await checked("git",[...opts,"diff","--cached","--name-only","--",...files],status.root);
    if(changes.trim())await checked("git",[...opts,"commit","--only","-m","Share Aw comments","--",...files],status.root);
    const head=await checked("git",[...opts,"rev-parse","HEAD"],status.root);
    const auth=status.url.startsWith("https:")?["-c","credential.helper=","-c","credential.helper=!gh auth git-credential"]:[];
    const args=[...opts,...auth,"push","--no-verify","--no-follow-tags","--recurse-submodules=no","origin",head+":refs/heads/"+status.branch];
    if(runtime.push)await runtime.push(status.root,args);
    else await checked("git",args,status.root,{timeoutMs:90000});
    const current=await projectGitStatus(home,id);
    await saveImmutableSyncArtifact(await privateSyncPath(home,"git/"+id+"/comment-publish-"+review+".json",true),
      Buffer.from(JSON.stringify({version:1,projectId:id,files,comments:p.comments,head,at:new Date().toISOString()})),20000);
    return {status:current,commentSharing:await commentSharingSettings(home,id),message:p.comments+" comments and replies published to the project's repository."};
  },0);
}
export async function desktopComments(home:string,id:string,action:string,review?:string){
  if(action==="comments-review")return desktopCommentPreview(home,id);
  if(action==="comments-publish")return publishDesktopComments(home,id,review??"");
  if(action==="comments-read"){
    const imported=await importRepositoryComments(home,id);
    return {status:await projectGitStatus(home,id),commentSharing:await commentSharingSettings(home,id),message:imported.added+" new comments and replies imported on the desktop; reading sync brings them to the laptop."};
  }
  const settings=await commentSharingSettings(home,id,action==="comments-enable"?true:action==="comments-disable"?false:undefined);
  return {status:await projectGitStatus(home,id),commentSharing:settings,message:settings.enabled?"Shared comments enabled for this repository.":"Shared comments are off for this repository."};
}
