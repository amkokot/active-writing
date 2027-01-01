import {useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowUp,Github,LoaderCircle,RefreshCw} from 'lucide-react';
import type {GitCommitPreview} from '../../server/projectGitCommit';
import type {ProjectGitStatus} from '../../server/projectGit';
type CommentPreview={review:string;comments:number;file:string;url:string};
interface Snapshot {configured:boolean;host?:string;unavailable?:string;job?:{state:string;action:string;status?:ProjectGitStatus;message?:string;error?:string;commitPreview?:GitCommitPreview;commentPreview?:CommentPreview;commentSharing?:{enabled:boolean}}}

export function DesktopGit({projectId}:{projectId:string}){
  const [pass,setPass]=useState("");
  const [snapshot,setSnapshot]=useState<Snapshot>(),[status,setStatus]=useState<ProjectGitStatus>(),[error,setError]=useState(''),[remote,setRemote]=useState('origin'),[checkout,setCheckout]=useState('');
  const [preview,setPreview]=useState<GitCommitPreview>(),[selected,setSelected]=useState<string[]>([]),[message,setMessage]=useState('Update research notes');
  const [commentPreview,setCommentPreview]=useState<CommentPreview>(),[commentSharing,setCommentSharing]=useState<{enabled:boolean}>();
  const refresh=useRef<()=>void>(()=>{}),actionBusy=useRef(false),[submitting,setSubmitting]=useState(false);
  useEffect(()=>{
    let stopped=false,timer:ReturnType<typeof setTimeout>;const controller=new AbortController();
    setSnapshot(undefined);setStatus(undefined);setError('');setPass("");setPreview(undefined);
    async function load(delay=400){
      clearTimeout(timer);
      try{
        const r=await fetch(`/api/paperfocus/git/desktop?${new URLSearchParams({projectId})}`,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(8000)])});
        const v=await r.json();if(!r.ok)throw Error(v.error??'Git controls could not be loaded.');
        if(stopped)return;setSnapshot(v);
        if(v.job?.state==='complete'&&v.job.status){setStatus(v.job.status);if(v.job.commitPreview){setPreview(v.job.commitPreview);setSelected(v.job.commitPreview.files.map((f:{path:string})=>f.path));}}
        if(v.job?.state==="complete"){if(v.job.commentPreview)setCommentPreview(v.job.commentPreview);if(v.job.commentSharing)setCommentSharing(v.job.commentSharing);}
        if(v.job?.state==='working')timer=setTimeout(()=>void load(Math.min(1500,delay*2)),delay);
      }catch(e){if(!stopped)setError((e as Error).message);}
    }
    refresh.current=()=>void load();void load();
    return()=>{stopped=true;controller.abort();clearTimeout(timer);};
  },[projectId]);
  const busy=submitting||snapshot?.job?.state==='working';
  async function send(action:'status'|'pull'|'push'|'link'|'review-commit'|'commit-push'|'comments-status'|'comments-enable'|'comments-disable'|'comments-review'|'comments-publish'|'comments-read'){
    if(actionBusy.current)return;actionBusy.current=true;setSubmitting(true);setError('');
    try{
      const r=await fetch('/api/paperfocus/git/desktop',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({projectId,action,remote,review:action==="comments-publish"?commentPreview?.review:status?.review,...(action==='link'?{checkout}: {}),...(action==='commit-push'?{commit:{previewId:preview?.id,files:selected,message:pass?message.trim()+"\n\nAw-Pass: "+pass:message}}:{})}),signal:AbortSignal.timeout(10000)});
      const v=await r.json();if(!r.ok)throw Error(v.error??'Git command could not start.');setSnapshot(v);setStatus(undefined);setPreview(undefined);refresh.current();
      if(action==="comments-publish")setCommentPreview(undefined);
      if(action==="commit-push"||action==="review-commit")setPass("");
    }catch(e){setError((e as Error).message);refresh.current();}
    finally{actionBusy.current=false;setSubmitting(false);}
  }
  return <section className="desktop-git" aria-label="Desktop Git">
    <header><h2><Github size={21}/>Repository</h2><span>{snapshot?.host??'Desktop repository'}</span></header>
    <p>Pulls update the desktop checkout. Selected files sync to this laptop.</p>
    {!snapshot&&!error&&<p role="status">Loading Git controls…</p>}
    <div className="desktop-git-actions">
      <button disabled={busy||!snapshot?.configured} onClick={()=>void send('status')}><RefreshCw size={14}/>Check GitHub</button>
      <button disabled={busy||!snapshot?.configured||!status||status.remote!==remote||status.conflicts||!!status.changed} onClick={()=>void send('pull')}><ArrowDown size={14}/>Pull</button>
      <button disabled={busy||!snapshot?.configured||!status||status.remote!==remote||status.conflicts} onClick={()=>void send('push')}><ArrowUp size={14}/>Push commits</button>
      <button disabled={busy||!snapshot?.configured} onClick={()=>void send('review-commit')}>Review changes…</button>
    </div>
    <details><summary>Shared Aw comments</summary>
      <p>Optional sharing through the desktop repository. Published files include comments, replies and their quoted passages.</p>
      <button disabled={busy||!snapshot?.configured} onClick={()=>void send("comments-status")}>Check sharing</button>
      {commentSharing&&<><span>{commentSharing.enabled?"Enabled":"Off"}</span><button disabled={busy} onClick={()=>void send(commentSharing.enabled?"comments-disable":"comments-enable")}>{commentSharing.enabled?"Turn off":"Enable for this repository"}</button></>}
      <button disabled={busy||!snapshot?.configured} onClick={()=>void send("comments-review")}>Review comment update</button>
      <button disabled={busy||!snapshot?.configured} onClick={()=>void send("comments-read")}>Read desktop Git comments</button>
      {commentPreview&&<div><p>{commentPreview.comments} comments and replies, including quoted passages, will be published to {commentPreview.url} under {commentPreview.file}.</p>
        <button disabled={busy} onClick={()=>void send("comments-publish")}>Publish comments</button>
        <button onClick={()=>setCommentPreview(undefined)}>Cancel</button></div>}
    </details>
    {preview&&<div className="desktop-git-review"><h3>Commit saved desktop edits</h3><p>Previously shared paper files only. Save and let laptop edits sync before reviewing. No files are committed until you press the button below.</p>
      {preview.files.map(f=><label key={f.path}><input type="checkbox" checked={selected.includes(f.path)} disabled={busy} onChange={e=>setSelected(current=>e.target.checked?[...current,f.path]:current.filter(p=>p!==f.path))}/><code>{f.path}</code><small>{(f.bytes/1024).toFixed(1)} KB</small></label>)}
      {!preview.files.length&&<p>No changes in previously shared paper files.</p>}
      <label>Commit message<input aria-label="Git commit message" value={message} maxLength={pass?480:500} disabled={busy} onChange={e=>setMessage(e.target.value)}/></label>
      <label>Writing pass<select value={pass} disabled={busy} onChange={e=>setPass(e.target.value)}>
        <option value="">Unmarked</option><option value="human">Manual</option><option value="agent">Automated</option><option value="mixed">Mixed</option>
      </select></label>
      {pass&&<small>Commit includes Aw-Pass: {pass}{message.length>480?" · Shorten the message to 480 characters.":""}</small>}
      <p>New files need an explicit sharing mapping first. Bulk data and private Aw records stay excluded.</p>
      <button disabled={busy||!selected.length||!message.trim()||!!pass&&message.length>480} onClick={()=>void send('commit-push')}>Commit &amp; push {selected.length?`(${selected.length})`:''}</button>
      <button disabled={busy} onClick={()=>setPreview(undefined)}>Cancel</button>
    </div>}
    {busy&&<p role="status"><LoaderCircle className="spin" size={14}/> {snapshot?.job?.action==='commit-push'?'Committing and pushing selected files…':snapshot?.job?.action==='review-commit'?'Preparing change review…':snapshot?.job?.action==='pull'?'Pulling on desktop…':snapshot?.job?.action==='push'?'Pushing desktop commits…':'Checking desktop…'} You can keep working.</p>}
    {(error||snapshot?.job?.error||snapshot?.unavailable)&&<p role="alert">{error||snapshot?.job?.error||snapshot?.unavailable}</p>}
    {!busy&&snapshot?.job?.message&&<p role="status">{snapshot.job.message}</p>}
    {status&&<div className="desktop-git-status"><strong>{status.url.replace(/\.git$/,'')}</strong><span>{status.branch} · {status.head.slice(0,8)}</span>
      <span>{status.ahead??'?'} ahead · {status.behind??'?'} behind · {status.fetchedAt?`GitHub checked ${new Date(status.fetchedAt).toLocaleTimeString()}`:'cached comparison · Check GitHub to refresh'}</span>
      {status.latestCommit&&<details><summary>Latest commit · {status.latestCommit.hash.slice(0,8)} · {status.latestCommit.subject}</summary><p>These are repository paths; archived copies do not automatically replace your current manuscript.</p><ul>{status.latestCommit.files.map(file=><li key={file}><code>{file}</code></li>)}</ul></details>}
      {status.changed>0&&<><p>{status.changed} tracked files have desktop edits. Commit them before pulling. Push sends existing commits only.</p><details><summary>Changed files</summary><ul>{status.paths.map(file=><li key={file}><code>{file}</code></li>)}</ul></details></>}
      {status.conflicts&&<p>Resolve desktop merge conflicts before continuing.</p>}
    </div>}
    <details className="desktop-git-details"><summary>Options &amp; how it works</summary>
      <label>Remote<input value={remote} maxLength={80} disabled={busy} onChange={e=>{setRemote(e.target.value);setStatus(undefined);}}/></label>
      <label>Desktop checkout<input aria-label="Desktop Git checkout" placeholder="/absolute/path/to/repo" value={checkout} maxLength={1000} disabled={busy} onChange={e=>setCheckout(e.target.value)}/><button disabled={busy||!snapshot?.configured||!checkout.startsWith('/')} onClick={()=>void send('link')}>Use checkout</button></label>
      <p>If Git is kept above this project’s paper folder, link that repository root once. It must contain the actual paper files, so pulls can sync. This changes no source files. {status?.root&&<>Current: <code>{status.root}</code>.</>}</p>
      <p>Uses this project’s existing desktop pair and GitHub sign-in. Pull accepts fast-forward updates only. Push commits sends existing commits. Review changes lets you select saved paper edits, write a message, then commit and push them.</p>
      <p>Only files selected for laptop reading arrive here. Aw comments travel through the usual sync, separately from Git. Requires the permitted campus/VPN connection. No polling of GitHub when idle.</p>
    </details>
  </section>;
}
