import {useState} from "react";
import {DesktopGit} from "./DesktopGit";
export function CommentSharing({projectId,rootFile}:{projectId:string;rootFile:string}){
  const [notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[bundle,setBundle]=useState<unknown>(),
    [preview,setPreview]=useState<{review:string;added:number;variants:number}>();
  const [desktop,setDesktop]=useState(false);
  const api=async(body:object)=>{
    const response=await fetch("/api/paperfocus/shared-comments",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({projectId,rootFile,...body})});
    const value=await response.json();if(!response.ok)throw Error(value.error);return value;
  };
  async function run(work:()=>Promise<void>){if(busy)return;setBusy(true);setNotice("");try{await work()}catch(e){setNotice((e as Error).message)}finally{setBusy(false)}}
  return <details className="comment-sharing"><summary>Share comments</summary>
    <p>Share open comments and replies with collaborators using Aw. The file includes quoted source passages.</p>
    <button disabled={busy} onClick={()=>void run(async()=>{
      const data=await api({action:"export"}),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+"\n"],{type:"application/json"}));
      const link=document.createElement("a");link.href=url;link.download="aw-comments.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
    })}>Download comments</button>
    <button disabled={busy} onClick={()=>void run(async()=>{
      const settings=await api({action:"settings"});
      if(settings.desktopManaged){setDesktop(true);return;}
      if(!settings.enabled){
        if(!window.confirm("Enable optional shared Aw comments in "+settings.repository+"? Comments saved there can be shared with everyone who can read the repository."))return;
        await api({action:"settings",enabled:true});
      }
      const plan=await api({action:"save-repository"});
      if(!window.confirm("Save "+plan.comments+" comments and their quoted passages to "+plan.repository+"/"+plan.file+"? Commit and push this file with your normal Git workflow."))return;
      await api({action:"save-repository",review:plan.review});setNotice("Saved "+plan.file+". Ready to commit and push.");
    })}>Save to Git folder</button>
    <button disabled={busy} onClick={()=>void run(async()=>{
      const result=await api({action:"read-repository"});
      if(result.desktopManaged){setDesktop(true);return;}
      setNotice(result.enabled?"Imported "+result.added+" new comments or replies.":"Shared comments are off for this repository.");
    })}>Read Git comments</button>
    <button disabled={busy} onClick={()=>void run(async()=>{const result=await api({action:"settings",enabled:false});if(result.desktopManaged){setDesktop(true);return;}setNotice("Repository comment sharing disabled. Existing comment files are kept.");})}>Turn repository sharing off</button>
    {desktop&&<><p>This project's repository is on the desktop. Use Shared Aw comments below to review, publish or import its comments.</p><DesktopGit projectId={projectId}/></>}
    <label>Import comments<input type="file" accept=".json,application/json" disabled={busy} onChange={event=>{
      const file=event.target.files?.[0];event.target.value="";if(!file)return;
      void run(async()=>{if(file.size>8_000_000)throw Error("Choose a comments file smaller than 8 MB.");
        const data=JSON.parse(await file.text());setBundle(data);setPreview(await api({action:"import",bundle:data}));
      });
    }}/></label>
    {preview&&<div><p>{preview.added} comments or replies to add; {preview.variants} competing edits kept as separate versions. Existing resolutions stay unchanged.</p>
      <button disabled={busy} onClick={()=>void run(async()=>{await api({action:"import",bundle,review:preview.review,commit:true});setPreview(undefined);setBundle(undefined);setNotice("Comments imported into the review queue.");})}>Import into Aw</button>
      <button onClick={()=>{setPreview(undefined);setBundle(undefined)}}>Cancel</button></div>}
    <small>Save the JSON file under aw/comments/ in the paper repository. After pulling your collaborator's file, import it here. Repeated imports do not duplicate unchanged comments.</small>
    {notice&&<p role="status">{notice}</p>}
  </details>;
}
