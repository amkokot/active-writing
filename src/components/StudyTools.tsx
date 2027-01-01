import {useEffect,useMemo,useState} from "react";
import {inspectTex,notation,since,snapshots,trace,type StudyTool,type StudyRow} from "../manuscriptStudy";
import type {Context,ToolProps} from "../SourceToolsHost";
import {tokenAt,type SourcePage,type Spot} from "../sourceTools";
import {recordFor,type RecordData} from "../readingRecord";
import {writingLocks} from "../writing";
import {mainPane} from "../readingContext";
import {pdfGesture,travel} from "../pdfReadingTools";
import {coverage} from "../revisionFocus";
import {WordingDiff} from "./WordingDiff";
import {BriefComposer} from "./BriefComposer";
type Version={key:string;at:number;file:string;author?:string;pass?:string;commit?:string;origin?:string};
type Props=Pick<ToolProps,"read"|"jump"|"notice">&{which:StudyTool;context:Context;close:()=>void;load:(signal:AbortSignal)=>Promise<{pages:SourcePage[];origin?:Spot}>};
export function StudyTools({which,context,read,close,jump,notice,load}:Props){
  const [data]=useState(read);
  const {doc,place,tasks}=data;
  const key=JSON.stringify([doc.project.id,doc.project.mainFile]);
  const [records,setRecords]=useState<RecordData>(),[message,report]=useState("");
  const [rows,list]=useState<StudyRow[]>([]),[pending,wait]=useState(false);
  const [limit,more]=useState(25);
  const [filter,type]=useState(which==="notation"?(context.selection.trim()||tokenAt(context.text,context.offset)).slice(0,512):"");
  const [versions,setVersions]=useState<Version[]>([]),[past,setPast]=useState("");
  const [allFiles,all]=useState(false);
  // Plain TeX can retain an earlier block's focus after saving or opening the palette.
  // Only offer a lock when the caret actually intersects the saved wording.
  const p=useMemo(()=>{
    if(!context.raw||(which!=="history"&&which!=="links"))return doc.paragraphs.find(p=>p.id===(context.paragraph??place.id)&&(!place.file||(p.file??doc.project.mainFile)===place.file));
    if(context.raw.dataset.folded)return undefined;
    const hits=doc.paragraphs.filter(p=>{
      if((p.file??doc.project.mainFile)!==context.file||!p.text.trim())return false;
      const text=p.text.replace(/\r\n?/g,"\n");
      return context.text.slice(Math.max(0,context.offset-text.length),context.offset+text.length).includes(text);
    });
    if(hits.length===1)return hits[0];
    const line=context.text.slice(0,context.offset).split("\n").length;
    const exact=hits.filter(p=>p.sourceLine===line);
    return exact.length===1?exact[0]:undefined;
  },[context,doc,place,which]);
  const id=p?.id;
  const file=place.file??p?.file??doc.project.mainFile;
  const current=p?(data.edits[p.id]??p.text):"";
  const locked=useMemo(()=>which==="history"?writingLocks(tasks,doc,data.edits):new Map(),[data,which]);
  const section=doc.nodes.find(n=>n.id===p?.nodeId);
  const files=(allFiles?doc.files:doc.sourceFiles??[doc.project.mainFile]).filter(f=>f.endsWith(".tex")&&f.toLowerCase().includes(filter.toLowerCase()));
  const getVersion=async (k:string,signal?:AbortSignal)=>{
    const res=await fetch("/api/paperfocus/compare?"+new URLSearchParams({projectId:doc.project.id,file,key:k}),{signal});
    if(!res.ok)throw Error("Could not read the previous version.");
    return res.json();
  };
  async function perform(action:()=>Promise<unknown>){
    report("");wait(true);
    try{await action()}catch(e){report((e as Error).message||"Unable to complete that action.")}finally{wait(false)}
  }
  useEffect(()=>{
    const request=new AbortController();
    const signal=request.signal;
    if(which==="places"||which==="read")void perform(async()=>setRecords(await recordFor(key)));
    if(which==="history")void perform(async()=>{
      const v=await getVersion("list",signal);
      const entries:Version[]=[...v.incoming,...v.github??[],...v.reviews??[],...v.passes??[],...v.sync,...v.saves];
      setVersions([...new Map(entries.filter(x=>x.file===file).map(x=>[x.key,x])).values()].sort((a,b)=>b.at-a.at));
    });
    if(which==="audit")void perform(async()=>{
      const {pages}=await load(signal);
      if(!signal.aborted)list(inspectTex(pages,doc));
    });
    if(which==="links")list(trace(doc,p?.id??""));

    return()=>request.abort();
  },[]);
  useEffect(()=>{
    if(which!=="notation")return;
    const timer=setTimeout(()=>{more(25);list(notation(doc,filter))},120);
    return()=>clearTimeout(timer);
  },[which,doc,filter]);
  const changes=useMemo(()=>records?.baseline&&which==="read"?since(records.baseline,doc):[],[records,which,doc]);
  const save=(edit:(r:RecordData)=>RecordData)=>void perform(async()=>{
    if(read().doc.revision!==doc.revision)throw Error("The source changed. Reopen this panel.");
    setRecords(await recordFor(key,r=>{
      if(r.at!==records?.at)throw Error("Another tab changed these entries. Reopen the panel.");
      return {...edit(r),at:Date.now()};
    }));
  });
  const locate=(target:string)=>void perform(async()=>{if(await data.locate(target))close()});
  const go=(f:string,line?:number)=>void perform(async()=>{
    let n=0;
    if(line){
      const page=(await load(new AbortController().signal)).pages.find(x=>x.file===f);
      if(!page)throw Error("This file is no longer included.");
      const text=page.source.replace(/\r\n/g,"\n");
      for(let j=1;j<line;j++)n=text.indexOf("\n",n)+1;
    }
    if(await jump({file:f,start:n}))close();
  });
  function previous(v:Version){
    void perform(async()=>{
      const {source}=await getVersion(v.key);
      const lines=(source as string).replace(/\r\n/g,"\n").split("\n");
      const at=Math.min(lines.length-1,Math.max(0,(p?.sourceLine??1)-1));
      const match=current&&source.includes(current);
      setPast(match?"This passage appears unchanged in the earlier file.":"Near the original line · check alignment\n"+lines.slice(Math.max(0,at-2),at+Math.min(18,current.split("\n").length+3)).join("\n"));
    });
  }
  const relevant=which==="history"?tasks.filter(t=>t.sourceSnapshot?.rootFile===doc.project.mainFile&&t.sourceSnapshot.paragraphs.some(a=>a.id===id)&&(t.review?.kind==="comment"||t.writing?.kind==="paragraph")):[];
  const search=which==="files"||which==="notation";
  const reportRows=useMemo(()=>which==="coverage"?coverage(doc,tasks,data.edits):[],[data,which]);
  const [category,show]=useState("");
  const [expanded,expand]=useState("");
  const visible=reportRows.filter(row=>!category||row.state===category);
  return <div className="aw-study">
    {which==="handoff"&&<BriefComposer data={data} context={context}/>}
    {which==="coverage"&&<div className="aw-coverage">
      <small>Changes since each comment. Threads stay open until you resolve them.</small>
      {new Set(reportRows.map(r=>r.state)).size>1&&<div>{["","Unchanged","Nearby edit","Passage edited","Check location"].map(state=>{
        const n=state?reportRows.filter(r=>r.state===state).length:reportRows.length;
        return n?<button key={state} aria-pressed={category===state} onClick={()=>{show(state);more(25)}}>{state||"All"} · {n}</button>:null;
      })}</div>}
      {!reportRows.length&&<p>No open threads in this manuscript.</p>}
      {visible.slice(0,limit).map(({task,state,body,section,quote,before,now})=><details key={task.id} open={expanded===task.id} onToggle={e=>{
        const open=e.currentTarget.open;expand(id=>open?task.id:id===task.id?"":id);
      }}>
        <summary><small>{state} · {section||"Manuscript"}</small>{body||quote}</summary>
        {quote&&<blockquote>{quote}</blockquote>}
        {expanded===task.id&&state!=="Unchanged"&&before&&now!==undefined&&<WordingDiff before={before} now={now} approximate={state==="Check location"}/>}
        <button onClick={()=>{
          if(window.document.querySelector('.review-panel[aria-label="New comment"],.review-panel [data-comment-dirty="true"],.comment-reply-composer')){report("Finish the current comment first.");return}
          const current=read().tasks.find(t=>t.id===task.id);
          if(!current||current.status==="reviewed"){report("This thread changed. Reopen coverage.");return}
          close();data.comment(current);
        }}>Open thread ↗</button>
      </details>)}
      {visible.length>limit&&<button onClick={()=>more(limit+25)}>Show more</button>}
    </div>}
    {search&&<form onSubmit={e=>{e.preventDefault();if(which==="notation"){more(25);list(notation(doc,filter))}else if(files[0])go(files[0])}}>
      <input autoFocus aria-label={which==="notation"?"Notation":"Find file"} placeholder={which==="notation"?"Symbol or LaTeX expression":"Filter by filename"} value={filter} onChange={e=>type(e.target.value)}/>
      <button type="submit">{which==="notation"?"Find":"Open"}</button></form>}
    {which==="files"&&<>
      <label><input type="checkbox" checked={allFiles} onChange={e=>all(e.target.checked)}/>Include other TeX files</label>
      {files.slice(0,limit).map(f=><button key={f} onClick={()=>go(f)}>{f}</button>)}
      {!files.length&&<small>No matching files.</small>}
    </>}
    {which==="links"&&<small>{section?.title} · Direct references and one further step through cited results and proofs. These links suggest possible dependencies.</small>}
    {which==="audit"&&<small>Checks direct commands in included files. Custom macros and external bibliography entries may need a manual check.</small>}
    {["links","audit","notation"].includes(which)&&<>
      {which==="notation"&&<small>Search the manuscript by symbol or LaTeX. Spaces are ignored. {rows.length>0&&`${rows.length} matching passage${rows.length===1?"":"s"}`}</small>}
      {!pending&&!rows.length&&!message&&(which!=="notation"||filter.trim())&&<small>No matches found.</small>}
      {rows.slice(0,limit).map((r,i)=><button key={i} onClick={()=>r.id?locate(r.id):r.file&&go(r.file,r.line)}>
        <small>{r.title} · {r.note??r.file}{r.line?" · "+r.line:""}</small>{r.match?<span>
          {r.match[0]>125?"…":""}{r.body.slice(Math.max(0,r.match[0]-125),r.match[0])}<mark>{r.body.slice(...r.match)}</mark>{r.body.slice(r.match[1],r.match[1]+180)}{r.body.length>r.match[1]+180?"…":""}
        </span>:r.body.slice(0,360)}</button>)}
    </>}
    {which==="places"&&records&&<>
      <small>Alt+B marks a temporary place. Alt+J switches between it and your current spot.</small>
      <form onSubmit={e=>{e.preventDefault();if(!filter.trim())return;
        if(records.places.length>=32){report("Remove a bookmark before adding another.");return}
        save(r=>({...r,places:[{...place,name:filter.trim()},...r.places]}));type("");
      }}><input autoFocus value={filter} maxLength={70} onChange={e=>type(e.target.value)} placeholder="Name this position" aria-label="Bookmark name"/><button disabled={pending||!filter.trim()}>Save here</button></form>
      <small>Saved in this browser for this manuscript. PDF and source positions can shift after revisions.</small>
      {records.places.map((item,i)=><div className="aw-study-row" key={i}><button disabled={pending} onClick={()=>void perform(async()=>{if(await data.restore(item))close()})}>{item.name}<small>{item.pdf?"Page "+item.pdf.page+" · ":""}{item.file??item.mode}{item.comment?" · comment":""}</small></button>
        <button aria-label={"Remove "+item.name} disabled={pending} onClick={()=>save(r=>({...r,places:r.places.filter((_,k)=>k!==i)}))}>×</button></div>)}
    </>}
    {which==="read"&&records&&<>
      <small>Tracks saved manuscript paragraphs in this browser. Moved paragraphs can appear as additions and removals. Checkpoints never resolve comments.</small>
      <div className="aw-study-row">
        <button disabled={pending} onClick={()=>save(r=>({...r,baseline:snapshots(doc)}))}>{records.baseline?"Mark all as read":"Set first reading checkpoint"}</button>
        {records.baseline&&<button disabled={pending} onClick={()=>save(r=>({...r,baseline:undefined}))}>Clear checkpoint</button>}
      </div>
      {records.baseline&&<small>{changes.length} unread changes</small>}
      {changes.slice(0,limit).map(({before,now},i)=><section key={i}>
        <div className="aw-study-row"><button disabled={!now} onClick={()=>now&&locate(now.id)}>{!now?"Removed":before?"Revised":"Added"} · {doc.nodes.find(n=>n.id===(now??before)?.nodeId)?.title??before?.file}</button>
        <button disabled={pending} onClick={()=>save(r=>({...r,baseline:[...r.baseline!.filter(p=>!before||p.id!==before.id||p.text!==before.text),...(now?[{id:now.id,nodeId:now.nodeId,file:now.file,text:now.text}]:[])]}))}>Read ✓</button></div>
        {before&&<pre className="old">{before.text}</pre>}{now&&<pre>{now.text}</pre>}
      </section>)}
    </>}
    {which==="history"&&<>
      <small>{file} · {section?.title} {id&&locked.has(id)?" · Wording locked":""}</small>
      {!p&&<small>To lock wording, unfold the source and place the cursor inside a saved paragraph.</small>}
      {p&&<details><summary>Review current passage</summary><pre>{current}</pre>
        <button disabled={pending} onClick={()=>void perform(async()=>{
          await data.wording(p.id,current,locked.get(p.id)?.id);
          notice(locked.has(p.id)?"Wording unlocked.":"Locked for future Aw writing passes.");close();
        })}>{locked.has(p.id)?"Unlock wording":"Lock this wording for writing passes"}</button>
        <small>Applies to Aw writing proposals. You can still edit the source directly.</small></details>}
      {relevant.map(t=><details key={t.id}><summary>{t.review?.kind==="comment"?t.review.author==="human"?"Reviewer comment":"Suggested comment":t.writing?.kind==="paragraph"&&t.writing.roundId.startsWith("manual-")?"Wording review":"Writing pass"} · {new Date(t.createdAt).toLocaleDateString()}</summary>
        <pre>{t.sourceSnapshot?.paragraphs.find(x=>x.id===id)?.text}</pre>
        {t.review?.kind==="comment"&&<button onClick={()=>{close();data.comment(t)}}>{t.review.body}</button>}
        {t.writing?.kind==="paragraph"&&<pre>{t.writing.curatedText??t.writing.draftText}</pre>}
      </details>)}
      {locked.size>0&&<details><summary>Locked passages ({locked.size})</summary>
        {Array.from(locked.keys()).map(key=><button key={key} onClick={()=>locate(key)}>{doc.paragraphs.find(p=>p.id===key)?.text.slice(0,160)}</button>)}
        <button onClick={()=>void perform(async()=>{await navigator.clipboard.writeText("Preserve these reviewed passages verbatim:\n\n"+doc.paragraphs.filter(p=>locked.has(p.id)).map(p=>p.text).join("\n\n"));notice("Copied locked wording.")})}>Copy wording instructions</button>
      </details>}
      <small>Earlier file snapshots · authors and pass labels only where recorded</small>
      {past&&<pre className="old">{past}</pre>}
      {versions.slice(0,limit).map((v,i)=><button key={i} disabled={pending} onClick={()=>previous(v)}>{v.author??"Saved copy"}{v.pass?" · "+v.pass:""} · {new Date(v.at).toLocaleString()}{v.commit?" · "+v.commit.slice(0,7):""}{v.origin?" · "+(v.origin==="human"?"Manual":v.origin==="agent"?"Automated":v.origin):""}</button>)}
      {!versions.length&&!pending&&<small>No earlier copies found for this file.</small>}
    </>}
    {which==="pdf"&&(mainPane()?<>
      <small>Use Ctrl+Alt+C on a PDF selection to copy its matching LaTeX. Confirm approximate matches before copying.</small>
      <button onClick={()=>{close();pdfGesture("crop",notice)}}>Copy rectangular area · drag on one page</button>
      <button onClick={()=>{close();pdfGesture("pointer",notice)}}>Presentation pointer · click or Esc to exit</button>
      <button onClick={()=>{close();window.dispatchEvent(new CustomEvent("active-writing-pane-zoom",{detail:{key:"preview",zoom:(place.zoom??1)>1.1?1:1.2}}))}}>{(place.zoom??1)>1.1?"Return to page width":"Enlarge page to reduce margins"}</button>
      {[false,true].map(f=><button key={String(f)} onClick={()=>{if(travel(f))close();else report("No further PDF history.")}}>{f?"Forward":"Back"} through PDF links</button>)}
    </>:<small>Open a compiled PDF first.</small>)}
    {Math.max(rows.length,changes.length,versions.length,which==="files"?files.length:0)>limit&&<button onClick={()=>more(limit+25)}>Show more</button>}
    {pending&&<small>Loading…</small>}{message&&<p role="alert">{message}</p>}
  </div>;
}
