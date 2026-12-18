// Explicit SSH entry point. Reads one bounded request, never arbitrary commands.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {previewGitCommit,commitReviewedGit} from '../server/projectGitCommit.ts';
import {syncStatus} from '../server/deviceSync.ts';
import {projectGitStatus,checkProjectGit,moveProjectGit,linkProjectGit} from '../server/projectGit.ts';
import {desktopComments} from '../server/desktopComments.ts';
export async function desktopGitCommand(args:string[],input:unknown){
  if(args.length!==4||args[0]!=='--workspace'||args[2]!=='--project')throw Error('Use --workspace HOME --project ID.');
  const home=path.resolve(args[1]),id=args[3],v=input as Record<string,unknown>;
  if(!v||v.version!==1||!['status','pull','push','link','review-commit','commit-push','comments-status','comments-enable','comments-disable','comments-review','comments-publish','comments-read'].includes(String(v.action))||typeof v.remote!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,80}$/.test(v.remote)||
    Object.keys(v).some(k=>!['version','action','remote','review','expectedDeviceId','checkout','commit'].includes(k))||
    v.expectedDeviceId!==(await syncStatus(home)).device?.id)throw Error('Wrong desktop identity or invalid Git request.');
  if(String(v.action).startsWith("comments-"))return {version:1,...await desktopComments(home,id,String(v.action),v.review as string|undefined)};
  if(v.action==='review-commit')return {version:1,...await previewGitCommit(home,id)};
  if(v.action==='commit-push'){const c=v.commit as any;return {version:1,...await commitReviewedGit(home,id,c?.previewId,c?.files,c?.message)};}
  if(v.action==='status')return {version:1,status:await checkProjectGit(home,id,v.remote)};
  if(v.action==='link')return {version:1,status:await linkProjectGit(home,id,v.checkout as string,v.remote),message:'Desktop checkout linked. No files moved.'};
  if(typeof v.review!=='string'||!/^[a-f0-9]{64}$/.test(v.review))throw Error('Refresh desktop status before Pull or Push.');
  return {version:1,...await moveProjectGit(home,id,v.action as 'pull'|'push',v.remote,v.review)};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  let input='';
  try{
    for await(const chunk of process.stdin){input+=chunk;if(input.length>32000)throw Error('Git request too large.');}
    console.log(JSON.stringify(await desktopGitCommand(process.argv.slice(2),JSON.parse(input))));
  }catch(e){console.log(JSON.stringify({version:1,error:(e as Error).message}));}
}
