import {usePlainCommands} from "../usePlainCommands";
import {Pin} from "lucide-react";
import { usePlainViewport } from "../usePlainViewport";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import {Scan,Focus,CircleHelp,WandSparkles,Sparkles,Notebook,MessageSquareText,BookmarkPlus,Copy} from "lucide-react";
import {isNewCommentShortcut} from "../commentKeyboard";
import type {ChunkAction} from "../sourceChunks";
import { useStableEvent } from "../useStableEvent";
import { initialWindowRequest, windowStateCache } from "../windowCache";
import { createPlainRecoveryWriter } from "../windowWorkspace";
import { useSavedReadingPosition } from "../useSavedReadingPosition";
import type { ProjectDocument } from "../types";
import { usePaneZoomGestures, useStoredPaneZoom } from "../usePaneZoom";
import { revealSourceLine } from "../sourceViewport";
import { textareaCaretTop } from "../textareaViewport";
import { SourceLineNumbers } from "./SourceLineNumbers";
interface SourceFile {file:string;source:string;revision:string;mainFile:string;positions:Array<{paragraphId:string;nodeId?:string;start:number;end:number}>}
import {comparisonPosition,type ComparisonHit} from "../comparisonJump";
type Action=ChunkAction|"theme"|"notebook"|"preview";
const tools=[
  ["preview","Show highlighted text in preview",Scan],["focus","Focus highlighted blocks",Focus],
  ["ask","Ask about highlighted blocks",CircleHelp],["rewrite","Rephrase highlighted blocks",WandSparkles],
  ["theme","Find related passages",Sparkles],["notebook","Open highlighted blocks in the notebook",Notebook],
  ["comment","Comment on highlighted blocks",MessageSquareText],["later","Return to highlighted blocks later",BookmarkPlus]
] as const;
interface Props {onAction?:(action:Action,saved:SourceFile,value:string,start:number,end:number)=>void;onCompareComment?:()=>void;comparison?:ComparisonHit;document:ProjectDocument;file:string;onFile:(file:string)=>Promise<void>;onSaved:(document:ProjectDocument,reason?:"reload")=>void;flushRef:MutableRefObject<(()=>Promise<void>)|undefined>;jump?:{fromPdf?:boolean;paragraphId?:string;nodeId?:string;sequence:number;sourceOffset?:number;paragraphOffset?:number};preamble?:boolean;onFocus:(paragraphId:string,nodeId:string)=>void;onSyncToPreview?:(paragraphId:string)=>void;readOnly?:boolean}
export function PlainSourceEditor({comparison,document:paper,file,onFile,onSaved,flushRef,jump,preamble,onFocus,onSyncToPreview,readOnly,onAction,onCompareComment}:Props){
  const [text,setText]=useState(""),[loaded,setLoaded]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState<string>();
  const [keptDrafts,setKeptDrafts]=useState<Array<{at:string;text:string}>>([]);
  const [incomingConflict,setIncomingConflict]=useState<string>();
  useEffect(()=>{
    window.dispatchEvent(new CustomEvent("aw-plain-health",{detail:error||incomingConflict}));
    return ()=>{window.dispatchEvent(new CustomEvent("aw-plain-health"));};
  },[error,incomingConflict]);
  const baseline=useRef<SourceFile|undefined>(undefined),draft=useRef(""),running=useRef<Promise<void>|undefined>(undefined),input=useRef<HTMLTextAreaElement>(null);
  const [toolsAt,showTools]=useState<{left:number;top:number}>();
  const [notice,setNotice]=useState("");
  const commands=usePlainCommands(input,text,baseline.current?.source,loaded,setNotice,()=>showTools(undefined),paper);
  usePlainViewport(input,commands.view,commands.lineOffsets);
  const pointer=useRef(false);
  const positionsFor=useRef<SourceFile|undefined>(undefined);
  const dispatch=useStableEvent((...args:Parameters<NonNullable<Props["onAction"]>>)=>onAction?.(...args));
  const registration=useRef(0);
  const appliedJump=useRef<string|undefined>(undefined);
  const [zoom,setZoom]=useStoredPaneZoom("editor");
  usePaneZoomGestures(input,zoom,setZoom,false);
  const cacheKey=`active-writing.raw.v2.${paper.project.id}.${file}`;
  useSavedReadingPosition(input,{key:`raw:${paper.project.id}:${file}`,revision:paper.revision},loaded);
  const saved=useStableEvent(onSaved);
  useEffect(()=>{try{const copies=JSON.parse(localStorage.getItem(`${cacheKey}.kept`)||"[]");if(Array.isArray(copies))setKeptDrafts(copies.filter(copy=>typeof copy.at==="string" && typeof copy.text==="string"));}catch{ /* leave unknown recovery untouched */ }},[cacheKey]);
  const recovery=useRef<{base:SourceFile;checkpoint:string;store:ReturnType<typeof createPlainRecoveryWriter>}|undefined>(undefined);
  function keep(value:string){
    try{
      const base=baseline.current;
      if(!base)return;
      if(recovery.current?.base!==base){
        recovery.current={base,checkpoint:JSON.stringify({...base,draft:base.source}),store:createPlainRecoveryWriter()};
      }
      // Reuse the unchanged source and position table. Each window still
      // writes a complete synchronous snapshot, including the latest draft.
      const {checkpoint,store}=recovery.current;
      const snapshot={...base,draft:value};
      store(snapshot,packed=>windowStateCache().writePackedSnapshot(cacheKey,packed,checkpoint));
    }catch{setError("Browser storage is full. Keep this editor open and copy your draft before leaving.");}
  }
  const flush=useStableEvent(async(retry=false)=>{
    if(running.current)await running.current;
    const before=baseline.current;if(!before || draft.current===before.source)return;
    if(error && !retry)throw new Error(error);
    const value=draft.current;
    const operation=(async()=>{
      setSaving(true);
      try{
        const id=`raw:${file}`,response=await fetch("/api/paperfocus/document",{method:"POST",signal:AbortSignal.timeout(60000),headers:{"Content-Type":"application/json"},body:JSON.stringify({projectId:paper.project.id,mainFile:before.mainFile,revision:before.revision,paragraphEdits:{[id]:value},sourceRanges:[{paragraphId:id,file,start:0,end:before.source.length,text:before.source}]})});
        const result=await response.json();if(!response.ok)throw new Error(result.error || "Source could not be saved. Your draft is kept.");
        baseline.current={...before,source:value,revision:result.document.revision};keep(draft.current);saved(result.document);
        if(draft.current===value){try{windowStateCache().clearOwn(cacheKey);}catch{ /* retain recovery if storage is unavailable */ }}
      }catch(reason){setError((reason as Error).message);throw reason;}finally{setSaving(false);}
    })();running.current=operation;try{await operation;}finally{running.current=undefined;}
    if(draft.current!==baseline.current?.source)await flush(retry);
  });
  async function loadSavedFile(){
    try{
      if(running.current)await running.current.catch(()=>undefined);
      const responses=await Promise.all([fetch(`/api/paperfocus/document?projectId=${encodeURIComponent(paper.project.id)}&sourceFile=${encodeURIComponent(file)}`),fetch(`/api/paperfocus/document?projectId=${encodeURIComponent(paper.project.id)}`)]);
      const incoming=await responses[0].json() as SourceFile & {error?:string},document=await responses[1].json() as ProjectDocument;
      if(!responses.every(response=>response.ok) || typeof incoming.source!=="string")throw new Error(incoming.error || "The saved file could not be opened. Your draft is kept.");
      if(document.revision!==incoming.revision || document.project.id!==paper.project.id || document.project.mainFile!==incoming.mainFile)throw new Error("Files changed while opening. Try again; your draft is kept.");
      const previous=JSON.parse(localStorage.getItem(`${cacheKey}.kept`)||"[]");
      if(!Array.isArray(previous) || previous.some(copy=>typeof copy.at!=="string" || typeof copy.text!=="string"))throw new Error("A saved draft collection could not be read. Copy your draft before replacing it.");
      const copies=[...previous,{at:new Date().toISOString(),text:draft.current}];
      // Keep a recoverable copy before replacing the editor, including on quota failure.
      localStorage.setItem(`${cacheKey}.kept`,JSON.stringify(copies));windowStateCache().clearOwn(cacheKey);
      setKeptDrafts(copies);positionsFor.current=incoming;baseline.current=incoming;draft.current=incoming.source;setText(incoming.source);setLoaded(true);setError(undefined);setIncomingConflict(undefined);saved(document,"reload");
    }catch(reason){setError((reason as Error).message);}
  }
  useEffect(()=>{const owner=++registration.current;flushRef.current=flush;return()=>{void flush().catch(()=>undefined).finally(()=>{if(registration.current===owner && flushRef.current===flush)flushRef.current=undefined;});};},[flush,flushRef]);
  useEffect(()=>{
    let cancelled=false;
    void fetch(`/api/paperfocus/document?projectId=${encodeURIComponent(paper.project.id)}&sourceFile=${encodeURIComponent(file)}`).then(async response=>{
      const incoming=await response.json() as SourceFile & {error?:string};if(!response.ok || typeof incoming.source!=="string")throw new Error(incoming.error || "Restart Aw to load the plain-source editor.");
      if(cancelled)return;
      positionsFor.current=incoming;const old=baseline.current;
      if(old && draft.current!==old.source){if(incoming.source===old.source){baseline.current=incoming;return;}setIncomingConflict(incoming.source);setError("This file changed in another editor. Your draft is kept; compare the saved text before replacing it.");return;}
      let recovered:{draft:string;source:string;revision:string}|undefined;try{const cached=JSON.parse(windowStateCache().read(cacheKey,Boolean(initialWindowRequest))||"null");if(cached && typeof cached.draft==="string" && typeof cached.source==="string" && typeof cached.revision==="string" && cached.mainFile===incoming.mainFile && cached.file===file && cached.draft!==cached.source)recovered=cached;}catch{ /* ignore invalid recovery, never erase it */ }
      baseline.current=recovered && recovered.source!==incoming.source?{...incoming,source:recovered.source,revision:recovered.revision}:incoming;
      draft.current=recovered?.draft ?? incoming.source;setText(draft.current);setLoaded(true);
      if(recovered && recovered.source!==incoming.source){setIncomingConflict(incoming.source);setError("The file changed outside this editor. Your recovered draft is kept. Copy it before opening the updated file.");}
    }).catch(reason=>{if(!cancelled)setError((reason as Error).message);});
    return()=>{cancelled=true;};
  },[paper.project.id,paper.revision,file,cacheKey]);
  useEffect(()=>{if(!loaded || error || readOnly || draft.current===baseline.current?.source)return;const timer=setTimeout(()=>{void flush().catch(()=>undefined);},650);return()=>clearTimeout(timer);},[text,loaded,error,readOnly,flush]);
  useEffect(()=>{
    if(!loaded || !input.current || baseline.current?.file!==file || draft.current!==baseline.current?.source)return;
    const key=`${file}:${jump?.sequence}:${Boolean(preamble)}`;
    if(appliedJump.current===key)return;
    const passage=baseline.current?.positions.find(p=>jump?.paragraphId?p.paragraphId===jump.paragraphId:p.nodeId===jump?.nodeId);
    const position=comparison?comparisonPosition(comparison,draft.current):preamble?0:jump?.sourceOffset ?? (passage ? Math.min(passage.end,passage.start+(jump?.paragraphOffset ?? 0)) : undefined);
    if(position===undefined)return;
    appliedJump.current=key;
    if(commands.folded||commands.multi){commands.reveal(position);return}
    const editor=input.current,top=editor.scrollTop;
    editor.focus({preventScroll:true});editor.setSelectionRange(position,position);
    const line=textareaCaretTop(editor,position);
    editor.scrollTop=jump?.fromPdf||comparison?revealSourceLine(top,line,editor.clientHeight):Math.max(0,line-40);
    if(jump?.fromPdf)editor.closest(".editor-stage")?.dispatchEvent(new Event("compare-align"));
  },[jump?.sequence,preamble,loaded,file,text,paper.revision]);
  function locate(x?:number,y?:number){
    const el=input.current;
    if(commands.multi||!el||pointer.current||el.selectionStart===el.selectionEnd||(!onAction&&!onCompareComment)){showTools(undefined);return;}
    const r=el.getBoundingClientRect();
    const endpoint=el.selectionDirection==="backward"?el.selectionStart:el.selectionEnd;
    const lineHeight=parseFloat(getComputedStyle(el).lineHeight)||20;
    const bottom=y===undefined?textareaCaretTop(el,endpoint)-el.scrollTop+lineHeight:y-r.top+lineHeight/2;
    showTools({left:Math.max(0,Math.min(r.width-232,(x??r.right)-r.left+16)),
      top:Math.max(0,Math.min(r.height-38,bottom+6))});
  }
  async function act(action:Action){
    const el=input.current;if(!el)return;
    const value=el.value,start=commands.full(el.selectionStart),end=commands.full(el.selectionEnd);
    if(commands.folded&&end-start!==el.selectionEnd-el.selectionStart){setNotice("Expand the folded passage before selecting across it.");return}
    showTools(undefined);setNotice("");
    if(comparison){onCompareComment?.();return;}
    try{
      await flush();
      let saved=positionsFor.current;
      if(!saved||saved!==baseline.current){
        const res=await fetch("/api/paperfocus/document?"+new URLSearchParams({projectId:paper.project.id,sourceFile:file}));
        if(!res.ok)throw Error("Could not locate the saved passage.");
        saved=await res.json() as SourceFile;
      }
      if(input.current!==el||el.value!==value)return;
      dispatch(action,saved,commands.folded?draft.current:value,start,end);
    }catch(e){setNotice((e as Error).message);}
  }
  return <div className="plain-source-editor">
    {commands.panel}{comparison?<div className="plain-source-heading">{commands.status}<strong title={file}>Current manuscript · {file}</strong><small>{saving?"Saving…":error?"Draft kept":!loaded?"Opening…":draft.current!==baseline.current?.source?"Editing…":"Saved locally"}</small></div>:<div className="plain-source-heading">{commands.status}<select aria-label="Source file" value={file} onChange={event=>{void onFile(event.target.value);}}>{paper.files.filter(f=>f.endsWith(".tex")).map(f=><option key={f}>{f}</option>)}</select><small>{saving?"Saving…":error?"Draft kept":loaded?"Saved locally":"Opening source…"}</small><button disabled={!loaded || draft.current!==baseline.current?.source} onClick={()=>{
      const caret=commands.full(input.current?.selectionStart ?? 0), positions=baseline.current?.positions ?? [];
      const position=positions.find(p=>caret>=p.start && caret<=p.end) ?? positions.filter(p=>p.start<=caret).at(-1) ?? positions[0];
      if(position)onSyncToPreview?.(position.paragraphId);
    }}>Show in preview</button></div>}
    {error && <div className="plain-source-error" role="alert">{error} <button onClick={()=>{setError(undefined);void flush(true).catch(()=>undefined);}}>Retry save</button><button onClick={()=>{void navigator.clipboard.writeText(draft.current);}}>Copy draft</button><button onClick={()=>{void loadSavedFile();}}>Keep draft & load saved file</button></div>}
    {incomingConflict!==undefined && <details className="plain-source-error" open><summary>Saved text from the other editor</summary><textarea aria-label="Incoming LaTeX source" readOnly rows={5} value={incomingConflict}/><small>Your editable draft remains below. Neither version was overwritten.</small></details>}
    {!!keptDrafts.length && <details className="plain-source-error"><summary>Kept drafts ({keptDrafts.length})</summary>{keptDrafts.map((copy,i)=><div key={`${copy.at}:${i}`}><small>{new Date(copy.at).toLocaleString()}</small><button onClick={()=>{void navigator.clipboard.writeText(copy.text);}}>Copy</button><pre>{copy.text}</pre></div>)}</details>}
    {notice&&<small role="status">{notice}</small>}
    <div className="plain-source-input" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))showTools(undefined);}}>
    {toolsAt&&<div className="selection-actions selected-block-actions" role="group" aria-label="Highlight actions" style={{...toolsAt,position:"absolute",maxWidth:"100%"}} onMouseDown={e=>e.preventDefault()}>
      {!comparison&&<button title="Pin to math shelf · Ctrl+Shift+Y" aria-label="Pin to math shelf" onClick={()=>window.dispatchEvent(new CustomEvent("aw-pin"))}><Pin size={12}/></button>}
      {tools.map(([action,label,Icon])=>comparison&&action!=="comment"?null:<button key={action} aria-label={label} title={label+(action==="comment"?" · Ctrl+M":"")} onClick={()=>void act(action)}><Icon size={12}/></button>)}
      <button title="Copy selection" aria-label="Copy selection" onClick={()=>{const el=input.current;if(el)void navigator.clipboard.writeText((commands.folded?text.replace(/\r\n?/g,"\n"):el.value).slice(commands.full(el.selectionStart),commands.full(el.selectionEnd))).catch(()=>setNotice("Press Ctrl+C to copy."));}}><Copy size={12}/></button>
    </div>}{typeof document.caretPositionFromPoint!=="function"&&<SourceLineNumbers target={input} text={commands.view} start={loaded?1:undefined}/>}<textarea ref={input} data-folded={commands.folded||undefined} data-multiple={commands.multi||undefined} aria-label="Plain LaTeX source" wrap="soft" style={{fontSize:15*zoom,lineHeight:Math.round(25.5*zoom*2)/2+"px"}} spellCheck={false} readOnly={!loaded || readOnly} value={commands.view}
    onPointerDown={()=>{pointer.current=true;showTools(undefined);setNotice("");}}
    onPointerUp={e=>{pointer.current=false;locate(e.clientX,e.clientY);}}
    onPointerCancel={()=>{pointer.current=false;}}
    onScroll={()=>showTools(undefined)}
    onKeyDown={e=>{if(e.key==="Escape"&&toolsAt){e.preventDefault();showTools(undefined);}if(onAction&&isNewCommentShortcut(e.nativeEvent)&&e.currentTarget.selectionStart!==e.currentTarget.selectionEnd){e.preventDefault();void act("comment");}}}
    onKeyUp={e=>{if(e.shiftKey||((e.ctrlKey||e.metaKey)&&e.key==="a"))locate();}}
    onChange={event=>{showTools(undefined);setNotice("");const updated=commands.accept(event.target.value);if(updated===undefined)return;draft.current=updated;setText(draft.current);keep(draft.current);}} onSelect={()=>{if(input.current?.selectionStart===input.current?.selectionEnd)showTools(undefined);if(draft.current!==baseline.current?.source)return;const caret=commands.full(input.current?.selectionStart??0),position=baseline.current?.positions.find(p=>caret!==undefined && caret>=p.start && caret<=p.end);if(position?.nodeId)onFocus(position.paragraphId,position.nodeId);}}/></div>
  </div>;
}
