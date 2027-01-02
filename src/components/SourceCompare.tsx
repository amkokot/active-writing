import {useEffect,useMemo,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {ArrowLeftRight,ChevronDown,ChevronUp,X} from "lucide-react";
import {lineDiff} from "../lineDiff";
import {preferenceMarks} from "../comparisonPreference";
import "./SourceCompare.css";
import {markedLine} from "./MarkedLine";
import {HighlightToggle,useComparisonHighlights} from "./ComparisonHighlights";
import {ComparisonPages,ComparisonPdf,fetchComparisonPdf,useComparisonCache} from "./ComparisonPages";
import {differenceIndex,PdfDifferences} from "../pdfDifferences";
import {changeReaders} from "../pdfChangeNavigation";
import {PlainSourceEditor} from "./PlainSourceEditor";
import {pdfHit,type ComparisonHit} from "../comparisonJump";
import type {ProjectDocument,AttentionTask} from "../types";
import {CommentField} from "./CommentField";
import {BuildWarning} from "./BuildWarning";
import {comparisonComments} from "../comparisonComments";
import {PdfCommentAction} from "./PdfCommentAction";
import {pdfComment} from "../pdfComment";
import {rememberLocation} from "../previewComments";
import {isNewCommentShortcut} from "../commentKeyboard";

type Choice={file:string;key:string;at?:number;author?:string;commit?:string;pass?:string};
type List={files:string[];sync:Choice[];saves:Choice[];incoming:Choice[];passes?:Choice[]};
const label=(c:Choice)=>c.key==="current"?"Saved now":c.author?c.author+" · "+new Date(c.at!).toLocaleString()+(c.commit?" · "+c.commit.slice(0,7):""):(c.key.endsWith(".tex")?"Before save · ":"Before sync · ")+new Date(c.at!).toLocaleString();
const current=(file:string):Choice=>({file,key:"current"});
export function SourceCompare({onOpenComments,darkPdf,onComment,projectId,initial,close,paper,prepare,onSaved,notice:preferenceNotice}:{onOpenComments?:()=>void;notice?:string;darkPdf:boolean;projectId:string;initial:string;close:()=>void;paper:ProjectDocument;onComment:(tasks:AttentionTask[],body:string)=>void;prepare:()=>Promise<ProjectDocument>;onSaved:(after:ProjectDocument,reason?:"reload")=>void}){
 const [edit,setEdit]=useState<{side:number;hit:ComparisonHit;sequence:number}>();
 const flush=useRef<(()=>Promise<void>)|undefined>(undefined),busy=useRef(false);
 const [leaving,setLeaving]=useState(false),[updated,setUpdated]=useState(false);
 const [building,setBuilding]=useState(false),[buildNote,setBuildNote]=useState("");
 const [buildError,setBuildError]=useState("");
 const [version,setVersion]=useState(0);
 const [preview,setPreview]=useState<{source:string;digest:string;page:number}>();
 const sequence=useRef(0);
 async function openEditor(event:React.MouseEvent,k:number){
   if(!diff||busy.current||comment||edit?.side===k)return;
   const target=event.target as HTMLElement;
   const lines=k?diff.b:diff.a;
   const mark=target.closest<HTMLElement>("mark[data-column]");
   const line=diff.rows[Number(mark?.closest<HTMLElement>("[data-row]")?.dataset.row)]?.[k];
   const hit=mark&&line!=null?
     {page:lines[line],point:Number(mark.dataset.column),fraction:line/lines.length,source:lines.join("\n")}:
     pdfHit(target,event.clientX,event.clientY,preview?.source??lines.join("\n"));
   if(!hit)return;
   event.preventDefault();touched.current=true;busy.current=true;
   try{
     if(edit)await flush.current?.();else await prepare();
     if(ref.current?.open)setEdit(prev=>({side:1-k,hit,sequence:(prev?.sequence??0)+1}));
   }catch(e){setPassError((e as Error).message);}
   finally{busy.current=false;}
 }
 async function back(){
   if(busy.current)return;
   busy.current=true;setLeaving(true);
   try{await flush.current?.();setPreview(undefined);setEdit(undefined);}
   catch(e){setPassError((e as Error).message);}
   finally{busy.current=false;setLeaving(false);}
 }
 const ref=useRef<HTMLDialogElement>(null),body=useRef<HTMLDivElement>(null);
 const [comment,setComment]=useState<AttentionTask[]>(),[commentBusy,setCommentBusy]=useState(false);
 const [commentNote,setCommentNote]=useState("");
 const editor=()=>ref.current?.querySelector<HTMLTextAreaElement>(".plain-source-input textarea");
 function cancelComment(){
   setComment(undefined);setCommentNote("");editor()?.focus({preventScroll:true});
 }
 async function startComment(){
   const input=editor();
   if(!input||input.readOnly||comment||busy.current)return;
   const {value,selectionStart,selectionEnd}=input;
   setCommentBusy(true);busy.current=true;setCommentNote("");
   try{
     await flush.current?.();
     const doc=await prepare();
     const res=await fetch("/api/paperfocus/document?"+new URLSearchParams({projectId,sourceFile:initial}));
     if(!res.ok||input.value!==value||doc.project.id!==projectId)throw Error("Select the passage again.");
     setComment(comparisonComments(doc,await res.json(),value,selectionStart,selectionEnd));
   }catch(e){setCommentNote((e as Error).message);}
   finally{busy.current=false;setCommentBusy(false);}
 }
 const [lists,setLists]=useState<Record<string,List>>({});
 const [pair,setPair]=useState<Choice[]>([current(initial),current(initial)]);
 useEffect(()=>{setBuildNote("");setBuildError("");return ()=>{sequence.current++}},[pair,edit?.side]);
 const [error,setError]=useState(""),[index,setIndex]=useState(0),[full,setFull]=useState(false);
 const [data,setData]=useState<{pair:Choice[];diff:ReturnType<typeof lineDiff>;digests:string[]}>();
 const [pdf,setPdf]=useState([false,false]),[locked,setLocked]=useState(true);
 const pages=!!edit||pdf.some(Boolean),both=pdf.every(Boolean),cache=useComparisonCache();
 const diff=data?.pair===pair?data.diff:undefined;
 async function recompile(){
   if(building||!diff||busy.current)return;
   const token=++sequence.current;
   setBuilding(true);setBuildNote("");setBuildError("");
   const results:Array<{body:string;pdf:Awaited<ReturnType<typeof fetchComparisonPdf>>}>=[];
   try{
     if(edit)await flush.current?.();else await prepare();
     const choices=edit?[current(initial)]:pair;
     const ctrl=new AbortController();
     const copies=await Promise.all(choices.map(c=>get(c,ctrl.signal)));
     if(token!==sequence.current)return;
     const jobs=choices.flatMap((c,k)=>edit||pdf[k]?[{projectId,file:c.file,key:c.key,digest:copies[k].digest}]:[]);
     const done=await Promise.allSettled(jobs.map(async request=>{
       results.push({body:JSON.stringify(request),pdf:await fetchComparisonPdf(request)});
     }));
     const failure=done.find(r=>r.status==="rejected");
     if(failure)throw failure.reason;
     if(token!==sequence.current)return;
     const reused=results.filter(v=>v.pdf.cached).length;
     setBuildNote((edit?"Current manuscript · ":"")+(reused===results.length?"Saved PDF reused":reused?"One rebuilt, one reused":"Compiled"));
     for(const {body,pdf:built} of results){
       const previous=cache.get(body);
       cache.set(body,Promise.resolve(built));
       if(previous)void previous.then(p=>URL.revokeObjectURL(p.url),()=>{});
     }
     results.length=0;
     // Keep the displayed pair and the newest preview. Discard superseded
     // edit previews so repeated compiles cannot retain every PDF in memory.
     if(edit&&data){
       const keep=new Set(pair.map((c,k)=>JSON.stringify({projectId,file:c.file,key:c.key,digest:data.digests[k]})));
       for(const [key,p] of cache){
         const item=JSON.parse(key);
         if(item.key==="current"&&item.file===initial&&item.digest!==copies[0].digest&&!keep.has(key)){
           cache.delete(key);void p.then(v=>URL.revokeObjectURL(v.url),()=>{});
         }
       }
     }
     if(edit){
       const pane=ref.current?.querySelectorAll(".compare-pane")[1-edit.side];
       const top=pane?.getBoundingClientRect().top??0;
       const visible=Array.from(pane?.querySelectorAll<HTMLElement>("[data-pdf-page]")??[]).find(el=>el.getBoundingClientRect().bottom>top+48);
       setPreview({...copies[0],page:Number(visible?.dataset.pdfPage)||1});
       const live=pair.map(c=>c.key==="current"&&c.file===initial);
       if(data&&live.some(Boolean)){
         setData({pair,diff:lineDiff(live[0]?copies[0].source:diff.a.join("\n"),live[1]?copies[0].source:diff.b.join("\n")),
           digests:data.digests.map((d,i)=>live[i]?copies[0].digest:d)});
         setUpdated(false);
       }
     }else{
       setData({pair,diff:lineDiff(copies[0].source,copies[1].source),digests:copies.map(c=>c.digest)});
       setUpdated(false);
     }
     setVersion(v=>v+1);
   }catch(e){if(token===sequence.current)setBuildError((e as Error).message);}
   finally{for(const r of results)URL.revokeObjectURL(r.pdf.url);setBuilding(false);}
 }
 const highlights=useMemo(()=>pages&&diff?differenceIndex(diff).map((match,k)=>({match,name:k?"aw-added":"aw-removed",diff,file:pair[k].file})):[],[pages,diff,pair]);
 const stops=useMemo(()=>Array.from(new Set(highlights.flatMap(h=>Array.from(h.match.rows)))).sort((a,b)=>a-b),[highlights]);
 const [stop,setStop]=useState(-1),[finding,setFinding]=useState(false),[hint,setHint]=useState("");
 const search=useRef(0);
 useEffect(()=>{
   setStop(-1);setHint("");setFinding(false);
   return ()=>{search.current++};
 },[highlights,pdf,!!edit,version]);
 async function step(direction:number){
   const root=ref.current?.querySelector(".aw-comparison-pages");
   if(!root||finding||!stops.length)return;
   const panes=Array.from(root.querySelectorAll<HTMLElement>(".pdf-continuous-scroll,.aw-diff"));
   if(panes.length!==2||panes.some((p,k)=>pdf[k]&&!changeReaders.has(p))){setHint("Waiting for PDFs");return;}
   const token=++search.current;
   setFinding(true);setHint("");
   try{
     let n=stop<0&&direction<0?0:stop;
     for(let i=0;i<stops.length;i++){
       n=(n+direction+stops.length)%stops.length;
       const row=stops[n];
       const targets=await Promise.all(panes.map((pane,k)=>{
         if(pdf[k])return highlights[k].match.rows.has(row)?changeReaders.get(pane)?.(row):undefined;
         const line=pane.querySelector<HTMLElement>('[data-row="'+row+'"]');
         if(line)return ()=>{pane.scrollTop+=line.getBoundingClientRect().top-pane.getBoundingClientRect().top-pane.clientHeight*.32};
       }));
       if(token!==search.current)return;
       if(!targets.some(Boolean))continue;
       targets.forEach(jump=>jump?.());
       if(targets.every(Boolean))root.dispatchEvent(new Event("compare-align"));
       setStop(n);
       return;
     }
     setHint("No matching PDF text · try LaTeX");
   }catch{if(token===search.current)setHint("Couldn’t locate change · try LaTeX")}
   finally{if(token===search.current)setFinding(false)}
 }
 const previewHighlights=useMemo(()=>{
   if(!preview||!edit||!diff)return null;
   const live=pair.findIndex(c=>c.key==="current"&&c.file===initial);
   if(live>=0)return highlights[live];
   const current=lineDiff((edit.side?diff.a:diff.b).join("\n"),preview.source);
   return {name:"aw-added",match:differenceIndex(current)[1],diff:current,file:initial};
 },[preview,edit?.side,diff,pair,highlights]);
 async function get(c:Choice,signal:AbortSignal){
   const q=new URLSearchParams({projectId,file:c.file,key:c.key});
   const res=await fetch("/api/paperfocus/compare?"+q,{signal});
   if(!res.ok)throw Error("Couldn’t load this copy. Try another file or reopen Compare changes.");
   return res.json();
 }
 useEffect(()=>{const el=ref.current!;el.showModal();return ()=>el.close();},[]);
 useEffect(()=>{
   const ctrl=new AbortController(),signal=ctrl.signal;
   setError("");setIndex(0);
   (async()=>{
     const next={...lists};
     for(const {file} of pair)if(!next[file]){
       const list:List=await get({file,key:"list"},signal);
       if(signal.aborted)return;
       next[file]=list;setLists({...next});
       if(!lists[initial]&&file===initial){
         const before=list.incoming.find(c=>c.file===initial)??list.sync.find(c=>c.file===initial)??list.saves[0];
         if(before){setPair([before,current(initial)]);return;}
       }
     }
     const [a,b]=await Promise.all(pair.map(c=>get(c,signal)));
     if(!signal.aborted)setData({pair,diff:lineDiff(a.source,b.source),digests:[a.digest,b.digest]});
   })().catch(e=>{if(!signal.aborted)setError(e.message)});
   return ()=>ctrl.abort();
 },[pair]);
 const count=diff?.changes.length??0;
 useEffect(()=>{
   if(body.current)body.current.scrollTop=0;
   body.current?.querySelector('[data-change="'+index+'"]')?.scrollIntoView({block:"center"});
 },[diff,index,full]);
 const highlight=useComparisonHighlights();
 const marks=useMemo(()=>highlight&&diff&&!both?preferenceMarks(diff):undefined,[diff,both,highlight]);
 const rows=useMemo(()=>{
   if(!diff||both)return null;
   const {a,b,rows,changes}=diff;
   const output:React.ReactNode[]=[];
   let group=-1,hidden=0;
   function fold(i:number){
     if(hidden)output.push(<button key={"gap"+i} onClick={()=>setFull(true)}>{hidden} unchanged lines · Show full text</button>);
     hidden=0;
   }
   for(let i=0;i<rows.length;i++){
     const [x,y]=rows[i],l=x===null?"":a[x],r=y===null?"":b[y];
     const changed=x===null||y===null||l!==r,start=changes[group+1]===i;
     if(start)group++;
     if(!pages&&!full&&!changed&&i-(changes[group]??-10)>2&&(changes[group+1]??Infinity)-i>2&&
       [1,2].every(k=>{const p=rows[i-k];return !p||(p[0]!==null&&p[1]!==null&&a[p[0]]===b[p[1]])})){hidden++;continue;}
     fold(i);
     const text=[l,r].map((line,k)=>markedLine(line,marks?.[k].get(i),diff,k,pair[k].file,i));
     output.push(<div key={i} data-row={changed?i:undefined} data-change={start?group:undefined} className={highlight&&changed?"changed":""}>
       {[x,y].map((n,k)=><div key={k} className={n===null?"absent":""}><small>{n===null?"":n+1}</small><span>{text[k]}</span></div>)}
     </div>);
   }
   fold(rows.length);return output;
 },[diff,full,pages,both,marks,pair,highlight]);
 function choose(k:number,c:Choice){setPair(pair.map((v,i)=>i===k?c:v))}
 const list=lists[initial];
 const touched=useRef(false),picker=useRef<HTMLInputElement>(null);
 const [notice,setNotice]=useState("");
 const [passFrom,setPassFrom]=useState(""),[passName,setPassName]=useState(""),[saving,setSaving]=useState(false);
 const passes=list?.passes??[];
 const starts=passes.filter(c=>c.key.endsWith("-before"));
 const endOf=(c:Choice)=>passes.find(v=>v.key===c.key.replace(/before$/,"after"));
 const active=starts.find(c=>c.key===pair[0].key);
 const [passError,setPassError]=useState("");
 async function mark(finish=false){
   const side=finish?1:passFrom==="left"?0:-1;
   const choice=side<0?current(initial):pair[side];
   if(saving||choice.file!==initial||side>=0&&!diff)return;
   setSaving(true);setPassError("");
   try{
     const res=await fetch("/api/paperfocus/compare/pass",{method:"POST",headers:{"Content-Type":"application/json"},
       body:JSON.stringify({projectId,file:initial,name:passName,key:choice.key,digest:side<0?undefined:data?.digests[side],before:finish?active?.key:undefined})});
     if(!res.ok)throw Error();
     const row:Choice=await res.json();
     setLists(prev=>({...prev,[initial]:{...prev[initial],passes:[row,...prev[initial].passes??[]]}}));
     setPair(finish?[active!,row]:[row,side===0&&pair[1].file===initial?pair[1]:current(initial)]);
     setPassName("");setPassFrom("");
   }catch{setPassError("Couldn’t save the pass. Reopen Compare changes to check for newer edits.");}
   finally{setSaving(false);}
 }
 async function refresh(signal:AbortSignal,upload?:File){
   setNotice(upload?"Saving original…":"Checking Git history…");
   try{
     if(upload&&(!/\.tex$/i.test(upload.name)||upload.size>4*1024*1024))throw Error();
     const source=upload?new TextDecoder("utf8",{fatal:true,ignoreBOM:true}).decode(await upload.arrayBuffer()):undefined;
     const res=await fetch("/api/paperfocus/compare",{method:"POST",signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({projectId,file:initial,source})});
     if(!res.ok)throw Error();
     const {key}=await res.json();
     if(!key){setNotice("");return;}
     if(!upload&&original?.key==="saved-"+key){setNotice("");return;}
     const fresh:List=await get({file:initial,key:"list"},signal);
     if(signal.aborted)return;
     setLists(prev=>({...prev,[initial]:{...fresh,passes:prev[initial]?.passes??fresh.passes}}));
     const newest=fresh.incoming[0];
     if(newest&&(upload||!touched.current&&newest.key!==original?.key))setPair([newest,current(initial)]);
     setNotice("");
   }catch{if(!signal.aborted)setNotice(upload?"Couldn’t save this file. Choose a UTF-8 .tex file up to 4 MB.":original?"Using saved original":"");}
 }
 useEffect(()=>{
   if(!list)return;
   const ctrl=new AbortController();
   void refresh(ctrl.signal);
   return ()=>ctrl.abort();
 },[!!list]);
 const original=list?.incoming.find(c=>c.file===initial);
 const selected=original&&pair[0].key===original.key&&pair[1].file===initial&&pair[1].key==="current";
 const display=(file:string)=>file===initial?"Current manuscript":file;
 const [versions,setVersions]=useState(false);
 const caption=(c:Choice)=>{
   const file=c.file===initial?"Current manuscript":c.file.split("/").pop();
   if(c.key==="current")return file||c.file;
   if(c.pass)return c.pass+(c.key.endsWith("-before")?" · Before":" · After");
   return c.author||label(c);
 };
 return createPortal(<dialog className="aw-compare reading-pair" ref={ref} aria-label="Compare changes" onCancel={e=>{e.preventDefault();if(comment)cancelComment();else if(versions)setVersions(false);else if(edit)void back();else close()}} onPointerDown={()=>{touched.current=true}} onKeyDown={e=>{touched.current=true;e.stopPropagation();if(!comment&&!e.defaultPrevented&&isNewCommentShortcut(e.nativeEvent)){
     e.preventDefault();
     const field=editor();
     if(edit&&field&&field===e.target&&field.selectionStart!==field.selectionEnd)void startComment();
     else onOpenComments?.();
   }}}>
   <header>{edit?<><button disabled={leaving||!!comment||commentBusy} onClick={()=>void back()}>← Back to comparison</button><button title="Comment on the selection (Ctrl+M) or current paragraph" disabled={!!comment||commentBusy||leaving} onClick={()=>void startComment()}>Comment</button></>:<><button className="compare-versions" aria-expanded={versions} onClick={()=>setVersions(!versions)}>Versions <ChevronDown size={14}/></button>
     {!pages&&updated&&pair.some(c=>c.key==="current"&&c.file===initial)&&<button onClick={()=>{setUpdated(false);setPair([...pair])}}>Refresh edited text</button>}
     <button disabled={!diff} onClick={()=>{setVersions(false);setPdf([!both,!both])}}>{both?"Both LaTeX":"Both PDFs"}</button>
     {pages?<>
       <button disabled={finding||!stops.length} title="Previous change" aria-label="Previous change" onClick={()=>void step(-1)}><ChevronUp size={15}/></button>
       <button disabled={finding||!stops.length} title="Next change" aria-label="Next change" onClick={()=>void step(1)}><ChevronDown size={15}/></button>
       <small role="status">{finding?"Locating…":hint||(stop>=0?(stop+1)+" / "+stops.length:!stops.length?"No text changes":"")}</small>
       <label><input type="checkbox" checked={locked} onChange={e=>setLocked(e.target.checked)}/>Lock scrolling</label></>:<>
     <small title={pair.map(c=>c.file+" · "+caption(c)).join(" → ")}>{caption(pair[0])} → {caption(pair[1])}</small>
     {diff&&<span>−{diff.minus} / +{diff.plus} lines</span>}
     <label><input type="checkbox" checked={full} onChange={e=>setFull(e.target.checked)}/>Full text</label>
     <button disabled={!count} aria-label="Previous change" onClick={()=>setIndex((index+count-1)%count)}><ChevronUp size={16}/></button>
     <span>{count?index+1:0} / {count}</span>
     <button disabled={!count} aria-label="Next change" onClick={()=>setIndex((index+1)%count)}><ChevronDown size={16}/></button>
     </>}
     </>}
     {pages&&<><button disabled={building||leaving||!diff} title={edit?"Save and compile the current manuscript":"Refresh selected revisions and reuse matching PDFs"} onClick={()=>void recompile()}>{building?"Compiling…":"Recompile"}</button>
     {buildError&&<BuildWarning message={buildError}/>}
     <small role="status" title={buildNote}>{buildNote||(!edit&&updated?"Manuscript edited":"")}</small>
     {buildNote&&<button aria-label="Dismiss compilation notice" onClick={()=>setBuildNote("")}><X size={13}/></button>}</>}
     {!edit&&<button aria-label="Close comparison" onClick={close}><X size={17}/></button>}
   </header>
   {pages&&!comment&&<PdfCommentAction root={ref} onComment={async (quote,surface)=>{
     if(busy.current)return;
     busy.current=true;
     try{
       const side=Array.from(ref.current!.querySelectorAll(".compare-pane")).findIndex(el=>el.contains(surface));
       const choice=pair[side];
       if(!choice)return;
       if(edit)await flush.current?.();
       const doc=await prepare();
       if(!ref.current?.open||doc.project.mainFile!==initial||doc.project.id!==projectId)return;
       const copy=(preview||(choice.key==="current"&&choice.file===initial))?"current":choice.file===initial?"earlier":"comparison";
       const task=pdfComment(doc,{},{...quote,copy});
       rememberLocation(task.id,quote.anchor);
       setComment([task]);
       window.getSelection()?.removeAllRanges();setCommentNote("");
     }catch(e){setCommentNote((e as Error).message)}
     finally{busy.current=false}
   }}/>}
   {!edit&&comment&&<div className="compare-pdf-comment review-panel">
     <div className="thread-heading">Comment on current manuscript<button onClick={cancelComment}>Cancel</button></div>
     <blockquote>{comment[0].sourceSnapshot?.pdfSelection?.text}</blockquote>
     {comment[0].sourceSnapshot?.pdfSelection?.approximate&&<small>Approximate LaTeX match · {comment[0].review?.kind==="comment"&&comment[0].review.quote}</small>}
     <CommentField projectId={projectId} id={comment[0].id} body="" autoFocus isNew onEdit={(_,value)=>{
       try{onComment(comment,value);cancelComment()}catch(e){setCommentNote((e as Error).message)}
     }}/>
   </div>}
   {preferenceNotice&&!commentNote&&<small className="compare-pdf-note" role="status">{preferenceNotice}</small>}
   {!edit&&commentNote&&<button className="compare-pdf-note" role="status" onClick={()=>setCommentNote("")}>{commentNote} ×</button>}
   <div className="compare-options-anchor" hidden={!!edit||!versions}>
   <div className="compare-options">
   <HighlightToggle/>
   <div className="compare-options-title">{pages?"Uses current figures and included files":"Choose files and revisions"}<button onClick={()=>setVersions(false)}>Done</button></div>
   {!edit&&list&&<footer onClick={()=>{touched.current=true}}>
     {original&&<><button aria-pressed={!!selected} onClick={()=>setPair([original,current(initial)])}>Collaborator → Current manuscript</button>
     <span title={original.commit}>{label(original)}</span></>}
     <button title="Save an unchanged .tex copy for this manuscript" onClick={()=>picker.current?.click()}>Import original…</button>
     <select aria-label="Writing passes" disabled={saving} value={passFrom||active?.key||""} onChange={e=>{
       const value=e.target.value,start=starts.find(c=>c.key===value);
       setPassError("");setPassFrom(start?"":value);
       if(start)setPair([start,endOf(start)??current(initial)]);
     }}>
       <option value="" disabled>Writing passes…</option>
       <option value="now">Start from saved text</option>
       {pair[0].file===initial&&<option value="left">Start from left revision</option>}
       {starts.map(c=><option key={c.key} value={c.key}>{c.pass} · {endOf(c)?"Before → After":"Before → Now"} · {new Date(c.at!).toLocaleString()}</option>)}
     </select>
     {passFrom?<form onSubmit={e=>{e.preventDefault();void mark()}}>
       <input autoFocus aria-label="Pass name" maxLength={80} placeholder="Pass name" value={passName} onChange={e=>setPassName(e.target.value)}/>
       <button disabled={saving||!passName.trim()||!diff}>Start pass</button>
       <button type="button" disabled={saving} onClick={()=>setPassFrom("")}>Cancel</button>
     </form>:active&&!endOf(active)&&pair[1].file===initial&&<button title="Save the right revision as the end of this pass" disabled={saving||!diff||!count} onClick={()=>void mark(true)}>Finish pass</button>}
     {passError&&<span role="alert">{passError}</span>}
     <input ref={picker} hidden type="file" accept=".tex" onChange={e=>{const f=e.target.files?.[0];if(f)void refresh(new AbortController().signal,f);e.target.value="";}}/>
     <span role="status">{notice}</span></footer>}
   {!edit&&list&&<section>{pair.map((c,k)=>{
     const opts=[current(c.file),...(lists[c.file]?.passes??[]),...(lists[c.file]?.incoming??[]),...list.sync.filter(t=>t.file===c.file),...(lists[c.file]?.saves??[])];
     const side=k?"Right":"Left";
     return <div key={side}>
       <select className="compare-mode" aria-label={side+" view"} value={pdf[k]?"PDF":"LaTeX"} onChange={e=>setPdf(pdf.map((v,i)=>k===i?e.target.value==="PDF":v))}><option>LaTeX</option><option>PDF</option></select>
       <select aria-label={side+" file"} title={c.file} value={c.file} onChange={e=>choose(k,current(e.target.value))}>
         <option value={initial}>{c.author&&c.file===initial?"Collaborator’s original":display(initial)}</option>
         {list.files.filter(f=>f!==initial).map(f=><option key={f} value={f}>{f}</option>)}</select>
       <select aria-label={side+" revision"} value={c.key} onChange={e=>choose(k,opts.find(v=>v.key===e.target.value)!)}>{opts.map(v=><option key={v.key} value={v.key}>{v.pass?v.pass+(v.key.endsWith("-before")?" · Before":" · After"):label(v)}</option>)}</select>
     </div>
   })}<button aria-label="Swap sides" title="Swap sides" onClick={()=>setPair([pair[1],pair[0]])}><ArrowLeftRight size={15}/></button></section>}
   {!edit&&list?.sync.length>0&&<footer>Recent syncs <select aria-label="Compare a recent sync" value="" onChange={e=>{const c=list.sync.find(v=>v.key===e.target.value);if(c)setPair([c,current(c.file)])}}><option value="" disabled>Choose a changed file…</option>{list.sync.slice(0,40).map(c=><option key={c.key} value={c.key}>{c.file} · {new Date(c.at!).toLocaleString()}</option>)}</select></footer>}
   </div></div>
   <div className="compare-content" onPointerDownCapture={()=>{if(versions)setVersions(false)}}>
   {pages&&diff&&data&&!error?<ComparisonPages locked={locked&&!edit}>
     {pair.map((c,k)=><div className="compare-pane" key={k} onDoubleClick={e=>void openEditor(e,k)}>
       <div className="comparison-copy" inert={edit?.side===k||!!preview} style={{visibility:edit?.side===k||preview?"hidden":"visible"}}>
       {pdf[k]?<PdfDifferences.Provider value={highlights[k]}><ComparisonPdf darkPdf={darkPdf} title={caption(c)} cache={cache} version={version} request={{projectId,file:c.file,key:c.key,digest:data.digests[k]}}/></PdfDifferences.Provider>:
         <div className={"aw-diff single-side side-"+k}>{rows}</div>}
       </div>
       {preview&&edit?.side!==k&&<div className="comparison-copy current-preview"><PdfDifferences.Provider value={previewHighlights}><ComparisonPdf darkPdf={darkPdf} title="Current manuscript" cache={cache} version={version} initialPage={preview.page} request={{projectId,file:initial,key:"current",digest:preview.digest}}/></PdfDifferences.Provider></div>}
       {edit?.side===k&&<div className="compare-edit">
         <PlainSourceEditor comparison={edit.hit} document={paper} file={initial} flushRef={flush}
         jump={{sequence:edit.sequence}} readOnly={leaving} onCompareComment={()=>void startComment()} onFocus={()=>{}}
         onSaved={(after,reason)=>{setUpdated(true);onSaved(after,reason);setCommentNote("")}}/>
         {comment&&<div className="compare-comment">
           <div><span>{comment.length>1?comment.length+" passages":comment[0].review?.kind==="comment"?comment[0].review.quote:"Comment"}</span><button onClick={cancelComment}>Cancel</button></div>
           {comment[0].sourceSnapshot?.pdfSelection?.approximate&&<small>Approximate match · PDF selection: {comment[0].sourceSnapshot.pdfSelection.text}</small>}
           <CommentField projectId={projectId} id={comment[0].id} body="" autoFocus isNew onEdit={(_,value)=>{
             try{onComment(comment,value);cancelComment();setCommentNote("Comment saved");}
             catch(e){setCommentNote((e as Error).message);}
           }}/>
         </div>}
         {commentNote&&<small role="status">{commentNote}</small>}
       </div>}
     </div>)}
   </ComparisonPages>:<div ref={body} className="aw-diff" onDoubleClick={e=>{
     const side=(e.target as HTMLElement).closest<HTMLElement>("mark[data-side]")?.dataset.side;
     if(side==="0"||side==="1")void openEditor(e,Number(side));
   }}>{error?<p role="alert">{error}</p>:!diff?<p>Loading saved text…</p>:!count&&!full?<p>Same text. Choose a different file or earlier copy on either side.</p>:rows}</div>}
   </div>
 </dialog>,document.body);
}
