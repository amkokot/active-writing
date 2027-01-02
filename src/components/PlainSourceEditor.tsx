import {HighlightTools} from "./HighlightTools";
import {cachedEditorSource,readEditorSource,rememberSource} from "../editorWarmSource";
import {useLayoutEffect} from "react";
import {usePlainCommands} from "../usePlainCommands";
import { usePlainViewport } from "../usePlainViewport";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import {Scan} from "lucide-react";
import {isNewCommentShortcut} from "../commentKeyboard";
import type {ChunkAction} from "../sourceChunks";
import { useStableEvent } from "../useStableEvent";
import { initialWindowRequest, windowStateCache } from "../windowCache";
import { createPlainRecoveryWriter } from "../windowWorkspace";
import { useSavedReadingPosition } from "../useSavedReadingPosition";
import type { ProjectDocument } from "../types";
import { usePaneZoomGestures, useStoredPaneZoom } from "../usePaneZoom";
import { revealSourceLine } from "../sourceViewport";
import { sourceJumpTop, textareaCaretTop } from "../textareaViewport";
import { SourceLineNumbers } from "./SourceLineNumbers";
import {linePosition} from "../compileHelp";
import {sourceIndex,sourceForDisk,savedFileIndex,type SourceFile} from "../editorSource";
import type {SourceJumpTarget} from "../sourceViewport";
import {useSourceSuggestions} from "../useSourceSuggestions";
import {indentLines} from "../lineCommands";
import {comparisonPosition,type ComparisonHit} from "../comparisonJump";
type Action=ChunkAction|"theme"|"notebook"|"preview";
interface Props {
  onManualSave?:()=>void;
  busyRef?:MutableRefObject<boolean>;suggestions?:boolean;spelling?:boolean;
  comment?:{paragraphId:string;start:number;end:number;text:string;spans?:{paragraphId:string;start:number;end:number;quote:string}[]};
  onAction?:(action:Action,saved:SourceFile,value:string,start:number,end:number)=>void;onCompareComment?:()=>void;comparison?:ComparisonHit;document:ProjectDocument;file:string;onSaved:(document:ProjectDocument,reason?:"reload")=>void;flushRef:MutableRefObject<(()=>Promise<void>)|undefined>;jump?:Partial<SourceJumpTarget>;preamble?:boolean;onFocus:(paragraphId:string,nodeId:string)=>void;readOnly?:boolean}
export function PlainSourceEditor({onManualSave,busyRef,suggestions,spelling,comment,comparison,document:paper,file,onSaved,flushRef,jump,preamble,onFocus,readOnly,onAction,onCompareComment}:Props){
  const [text,setText]=useState(""),[loaded,setLoaded]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState<string>();
  const [keptDrafts,setKeptDrafts]=useState<Array<{at:string;text:string}>>([]);
  const [incomingConflict,setIncomingConflict]=useState<string>();
  useEffect(()=>{
    window.dispatchEvent(new CustomEvent("aw-plain-health",{detail:error||incomingConflict}));
    return ()=>{window.dispatchEvent(new CustomEvent("aw-plain-health"));};
  },[error,incomingConflict]);
  const baseline=useRef<SourceFile|undefined>(undefined),draft=useRef(""),running=useRef<Promise<void>|undefined>(undefined),input=useRef<HTMLTextAreaElement>(null);
  const [toolsAt,showTools]=useState<{left:number;top:number}>();
  const landing=useRef<HTMLDivElement>(null);
  const [loadAttempt,reload]=useState(0);
  const [notice,setNotice]=useState("");
  const nativeText=useMemo(()=>text.includes("\r")?text.replace(/\r\n?/g,"\n"):text,[text]);
  const commands=usePlainCommands(input,nativeText,baseline.current?.source,loaded,setNotice,()=>showTools(undefined),paper);
  const [indexed,setIndexed]=useState<SourceFile>();
  const submitted=useRef(false);
  const index=useMemo(()=>indexed&&sourceIndex(indexed),[indexed]);
  const mark=useMemo(()=>{
    if(!comment||!index||!indexed||commands.folded||text!==indexed.source)return;
    const p=index.byId.get(comment.paragraphId);
    if(!p||indexed.source.slice(p.start+comment.start,p.start+comment.end)!==comment.text)return;
    let end=p.start+comment.end;
    for(const span of comment.spans?.slice(1)??[]){
      const next=index.byId.get(span.paragraphId);
      if(!next||next.start+span.start<end||indexed.source.slice(next.start+span.start,next.start+span.end)!==span.quote)break;
      end=next.start+span.end;
    }
    return {start:index.view(p.start+comment.start),end:index.view(end)};
  },[comment,index,indexed,commands.folded,text]);
  usePlainViewport(input,commands.view,commands.lineOffsets,mark);
  const completion=useSourceSuggestions(input,paper,!!suggestions&&loaded&&!readOnly&&!commands.multi&&!commands.folded);
  const pointer=useRef(false);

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
  // Coalesce recovery writes during bursts. Always checkpoint before the
  // document becomes hidden or the source component leaves the workspace.
  const scheduled=useRef<number|undefined>(undefined);
  const checkpoint=useStableEvent(()=>{
    clearTimeout(scheduled.current);scheduled.current=undefined;
    if(baseline.current&&draft.current!==baseline.current.source)keep(draft.current);
  });
  const savedText=useMemo(()=>indexed?.source.replace(/\r\n?/g,"\n"),[indexed]);
  const changed=()=>{
    if(baseline.current&&draft.current===baseline.current.source&&!running.current){
      clearTimeout(scheduled.current);scheduled.current=undefined;
      if(busyRef)busyRef.current=false;
      try{windowStateCache().clearOwn(cacheKey)}catch{/* keep the saved checkpoint */}
      return;
    }
    if(busyRef)busyRef.current=true;
    if(scheduled.current===undefined)scheduled.current=window.setTimeout(checkpoint,300);
  };
  useEffect(()=>{
    const visibility=()=>{if(document.hidden)checkpoint()};
    window.addEventListener("pagehide",checkpoint);document.addEventListener("visibilitychange",visibility);
    return ()=>{
      checkpoint();if(busyRef)busyRef.current=false;
      window.removeEventListener("pagehide",checkpoint);document.removeEventListener("visibilitychange",visibility);
    };
  },[checkpoint,busyRef]);
  const flush=useStableEvent(async(retry=false)=>{
    while(running.current)await running.current;
    const before=baseline.current;if(!before || draft.current===before.source)return;
    if(error && !retry)throw new Error(error);
    const original=draft.current,value=sourceForDisk(before.source,original);
    const operation=(async()=>{
      setSaving(true);
      try{
        const id=`raw:${file}`,response=await fetch("/api/paperfocus/document",{method:"POST",signal:AbortSignal.timeout(60000),headers:{"Content-Type":"application/json"},body:JSON.stringify({projectId:paper.project.id,mainFile:before.mainFile,revision:before.revision,paragraphEdits:{[id]:value},sourceRanges:[{paragraphId:id,file,start:0,end:before.source.length,text:before.source}]})});
        const result=await response.json();if(!response.ok)throw new Error(result.error || "Source could not be saved. Your draft is kept.");
        const confirmed=savedFileIndex(before,value,result.document,result.saveAcknowledgement);
        baseline.current=confirmed??{...before,source:value,revision:result.document.revision};
        if(confirmed){rememberSource(result.document,confirmed);setIndexed(confirmed);}
        submitted.current=true;
        if(draft.current===original){
          draft.current=value;setText(value);
          if(busyRef&&input.current)busyRef.current=false;
        }else checkpoint();
        saved(result.document);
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
      setKeptDrafts(copies);setIndexed(incoming);if(busyRef)busyRef.current=false;baseline.current=incoming;draft.current=incoming.source;setText(incoming.source);setLoaded(true);setError(undefined);setIncomingConflict(undefined);saved(document,"reload");
    }catch(reason){setError((reason as Error).message);}
  }
  useEffect(()=>{const owner=++registration.current;flushRef.current=flush;return()=>{void flush().catch(()=>undefined).finally(()=>{if(registration.current===owner && flushRef.current===flush)flushRef.current=undefined;});};},[flush,flushRef]);
  useLayoutEffect(()=>{
    if(indexed&&indexed.revision===paper.revision&&indexed===baseline.current)return;
    let cancelled=false;
    const accept=(incoming:SourceFile)=>{
      if(cancelled)return;
      const old=baseline.current;
      if(old && draft.current!==old.source){if(incoming.source===old.source){setIndexed(incoming);baseline.current=incoming;return;}setIncomingConflict(incoming.source);setError("This file changed in another editor. Your draft is kept; compare the saved text before replacing it.");return;}
      setIndexed(incoming);
      if(old&&incoming.source===old.source){baseline.current=incoming;return;}
      let recovered:{draft:string;source:string;revision:string}|undefined;try{const cached=JSON.parse(windowStateCache().read(cacheKey,Boolean(initialWindowRequest))||"null");if(cached && typeof cached.draft==="string" && typeof cached.source==="string" && typeof cached.revision==="string" && cached.mainFile===incoming.mainFile && cached.file===file && cached.draft!==cached.source)recovered=cached;}catch{ /* ignore invalid recovery, never erase it */ }
      if(recovered&&sourceForDisk(recovered.source,recovered.draft)===incoming.source)recovered=undefined;
      if(busyRef)busyRef.current=!!recovered;
      baseline.current=recovered && recovered.source!==incoming.source?{...incoming,source:recovered.source,revision:recovered.revision}:incoming;
      draft.current=recovered?.draft ?? incoming.source;setText(draft.current);setLoaded(true);
      if(recovered && recovered.source!==incoming.source){setIncomingConflict(incoming.source);setError("The file changed outside this editor. Your recovered draft is kept. Copy it before opening the updated file.");}
    };
    const cached=!loadAttempt&&cachedEditorSource(paper,file);
    if(cached)accept(cached);
    else void readEditorSource(paper,file,loadAttempt>0).then(accept).catch(reason=>{if(!cancelled)setError((reason as Error).message);});
    return()=>{cancelled=true;};
  },[paper.project.id,paper.revision,file,cacheKey,loadAttempt]);
  useEffect(()=>{if(!loaded || error || readOnly || draft.current===baseline.current?.source)return;const timer=setTimeout(()=>{void flush().catch(()=>undefined);},650);return()=>clearTimeout(timer);},[text,loaded,error,readOnly,flush]);
  useEffect(()=>{
    const el=input.current;
    if(!el||!index||!submitted.current||!indexed||indexed.revision!==paper.revision||draft.current!==indexed.source)return;
    submitted.current=false;
    const p=index.at(commands.full(el.selectionStart));
    if(p?.nodeId)onFocus(p.paragraphId,p.nodeId);
  },[indexed,paper.revision]);
  useEffect(()=>{
    if(!loaded || !input.current || !index || !indexed || indexed.file!==file || indexed.revision!==paper.revision || draft.current!==indexed.source)return;
    const key=`${file}:${jump?.sequence}:${Boolean(preamble)}`;
    if(appliedJump.current===key)return;
    const position=jump?.diagnosticLine?linePosition(nativeText,jump.diagnosticLine):comparison?comparisonPosition(comparison,draft.current):preamble?0:jump?index.locate(paper,jump):undefined;
    if(position===undefined)return;
    appliedJump.current=key;
    if(commands.folded||commands.multi){commands.reveal(position);return}
    const editor=input.current,top=editor.scrollTop;
    editor.focus({preventScroll:true});editor.setSelectionRange(position,position);
    const line=sourceJumpTop(editor,position);
    editor.scrollTop=jump?.fromPdf||comparison?revealSourceLine(top,line,editor.clientHeight):Math.max(0,line-40);
    if(jump?.fromPdf)editor.closest(".editor-stage")?.dispatchEvent(new Event("compare-align"));
    // The native textarea keeps a collapsed caret. Paint only the destination
    // row, independently of syntax highlighting and saved comment marks.
    const cue=landing.current;
    if((jump?.fromPdf||comparison)&&cue){
      const start=editor.scrollTop;
      cue.style.top=editor.offsetTop+line-start+"px";
      cue.style.height=getComputedStyle(editor).lineHeight;
      const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const animation=cue.animate([{opacity:1},{opacity:1,offset:reduced?1:.55},{opacity:0}],1500);
      const clear=()=>{
        editor.removeEventListener("scroll",moved);
        editor.removeEventListener("beforeinput",clear);
        editor.removeEventListener("pointerdown",clear);
        animation.cancel();
      };
      const moved=()=>{if(editor.scrollTop!==start)clear();};
      animation.onfinish=clear;
      editor.addEventListener("scroll",moved,{passive:true});
      editor.addEventListener("beforeinput",clear);
      editor.addEventListener("pointerdown",clear);
      return clear;
    }
  },[jump?.sequence,preamble,loaded,file,text,paper.revision,index]);
  function locate(x?:number,y?:number){
    const el=input.current;
    if(commands.multi||!el||pointer.current||el.selectionStart===el.selectionEnd||(!onAction&&!onCompareComment)){showTools(undefined);return;}
    const r=el.getBoundingClientRect();
    const endpoint=el.selectionDirection==="backward"?el.selectionStart:el.selectionEnd;
    const lineHeight=parseFloat(getComputedStyle(el).lineHeight)||20;
    const scale=r.width/el.offsetWidth||1;
    const bottom=y===undefined?textareaCaretTop(el,endpoint)-el.scrollTop+lineHeight:(y-r.top)/scale+lineHeight/2;
    showTools({left:Math.max(0,Math.min(el.clientWidth-170,((x??r.right)-r.left)/scale+16)),
      top:Math.max(0,Math.min(el.clientHeight-36,bottom+42<=el.clientHeight?bottom+6:bottom-lineHeight-40))});
  }
  function selectedText(){
    const el=input.current;
    return el?(commands.folded?text.replace(/\r\n?/g,"\n"):el.value).slice(commands.full(el.selectionStart),commands.full(el.selectionEnd)):"";
  }
  async function act(action:Action){
    const el=input.current;if(!el)return;
    const value=el.value,start=commands.full(el.selectionStart),end=commands.full(el.selectionEnd);
    if(commands.folded&&end-start!==el.selectionEnd-el.selectionStart){setNotice("Expand the folded passage before selecting across it.");return}
    showTools(undefined);setNotice("");
    if(comparison){onCompareComment?.();return;}
    try{
      await flush();
      let saved=indexed;
      if(!saved||saved!==baseline.current){
        const res=await fetch("/api/paperfocus/document?"+new URLSearchParams({projectId:paper.project.id,sourceFile:file}));
        if(!res.ok)throw Error("Could not locate the saved passage.");
        saved=await res.json() as SourceFile;
      }
      if(input.current!==el||el.value!==value)return;
      dispatch(action,saved,commands.folded?draft.current.replace(/\r\n?/g,"\n"):value,start,end);
    }catch(e){setNotice((e as Error).message);}
  }
  return <div className="plain-source-editor" data-pending={saving||draft.current!==baseline.current?.source||undefined}>
    {commands.panel}
    <div className="plain-source-heading">{commands.status}
      {comparison&&<strong title={file}>Current manuscript · {file}</strong>}
      <small role="status" className={comparison?undefined:"sr-only"}>{saving?"Saving…":error?"Draft kept":!loaded?"Opening…":draft.current!==baseline.current?.source?"Editing…":"Saved"}</small>
    </div>
    {!loaded&&<div className="source-loading" role="status">{error?<>{error} <button onClick={()=>{setError(undefined);reload(n=>n+1)}}>Retry opening</button></>:"Opening "+file+"…"}</div>}
    {loaded && error && <div className="plain-source-error" role="alert">{error} <button onClick={()=>{setError(undefined);void flush(true).catch(()=>undefined);}}>Retry save</button><button onClick={()=>{void navigator.clipboard.writeText(draft.current);}}>Copy draft</button><button onClick={()=>{void loadSavedFile();}}>Keep draft & load saved file</button></div>}
    {incomingConflict!==undefined && <details className="plain-source-error" open><summary>Saved text from the other editor</summary><textarea aria-label="Incoming LaTeX source" readOnly rows={5} value={incomingConflict}/><small>Your editable draft remains below. Neither version was overwritten.</small></details>}
    {!!keptDrafts.length && <details className="plain-source-error"><summary>Kept drafts ({keptDrafts.length})</summary>{keptDrafts.map((copy,i)=><div key={`${copy.at}:${i}`}><small>{new Date(copy.at).toLocaleString()}</small><button onClick={()=>{void navigator.clipboard.writeText(copy.text);}}>Copy</button><pre>{copy.text}</pre></div>)}</details>}
    {notice&&<small role="status">{notice}</small>}
    <div className="plain-source-input" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))showTools(undefined);}}>
      <div ref={landing} aria-hidden="true" className="pdf-source-landing"/>
    {completion}
    {toolsAt&&<div className="selection-actions selected-block-actions" role="group" aria-label="Highlight actions" style={{...toolsAt,position:"absolute",maxWidth:"100%"}} onMouseDown={e=>e.preventDefault()}>
      <HighlightTools comment={()=>void act("comment")} selection={selectedText} origin={()=>({file,offset:commands.full(input.current?.selectionStart??0)})}>
        {!comparison&&<button aria-label="Show highlighted text in preview" aria-keyshortcuts="Alt+6" data-hint="Show in preview · Alt+6" onClick={()=>void act("preview")}><Scan size={12}/></button>}
      </HighlightTools>
    </div>}{typeof document.caretPositionFromPoint!=="function"&&<SourceLineNumbers target={input} text={commands.view} start={loaded?1:undefined}/>}<textarea ref={input} data-folded={commands.folded||undefined} data-multiple={commands.multi||undefined} aria-label="Plain LaTeX source" wrap="soft" style={{fontSize:15*zoom,lineHeight:Math.round(25.5*zoom*2)/2+"px"}} spellCheck={!!spelling} readOnly={!loaded || readOnly} value={commands.view}
    onPointerDown={()=>{pointer.current=true;showTools(undefined);setNotice("");}}
    onPointerUp={e=>{pointer.current=false;locate(e.clientX,e.clientY);}}
    onPointerCancel={()=>{pointer.current=false;}}
    onScroll={()=>showTools(undefined)}
    onKeyDown={e=>{
      if(e.defaultPrevented||e.nativeEvent.isComposing)return;
      if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==="s"){
        e.preventDefault();
        if(loaded&&!error&&!readOnly&&!e.repeat)void flush().then(()=>onManualSave?.()).catch(()=>{});
        return;
      }
      const field=e.currentTarget;
      if(!field.readOnly&&!commands.multi&&!commands.folded&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        const start=field.selectionStart,end=field.selectionEnd;
        if(e.key==="Tab"&&start!==end){
          const change=indentLines(field.value,{start,end},e.shiftKey);
          if(change){
            e.preventDefault();showTools(undefined);
            const {from,to,value}=change;
            if(value!==field.value.slice(from,to)){
              field.setSelectionRange(from,to);
              if(document.execCommand(value?"insertText":"delete",false,value))field.setSelectionRange(from,from+value.length);
              else field.setSelectionRange(start,end);
            }
          }
          return;
        }
        if(e.key==="Enter"&&!e.shiftKey&&start===end&&start>0){
          const line=field.value.slice(field.value.lastIndexOf("\n",start-1)+1,start);
          const indent=/^[ \t]+(?=\S)/.exec(line)?.[0];
          if(indent&&document.execCommand("insertText",false,"\n"+indent)){e.preventDefault();return}
        }
      }
      if(!commands.multi&&!commands.folded&&(e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==="a"){
        const el=e.currentTarget,caret=el.selectionStart;
        const p=text===indexed?.source?index?.at(caret):undefined;
        const prior=el.value.lastIndexOf("\n\n",caret-1);
        const start=p&&caret<=p.end?p.start:prior<0?0:prior+2;
        const end=p&&caret<=p.end?p.end:el.value.indexOf("\n\n",caret);
        e.preventDefault();el.setSelectionRange(start,end<0?el.value.length:end);locate();return;
      }
      if(e.key==="Escape"&&toolsAt){e.preventDefault();showTools(undefined);}if(onAction&&isNewCommentShortcut(e.nativeEvent)&&e.currentTarget.selectionStart!==e.currentTarget.selectionEnd){e.preventDefault();void act("comment");}}}
    onKeyUp={e=>{if(e.shiftKey||((e.ctrlKey||e.metaKey)&&e.key==="a"))locate();}}
    onChange={event=>{showTools(undefined);setNotice("");const updated=commands.accept(event.target.value);if(updated===undefined)return;draft.current=indexed&&indexed===baseline.current&&updated===savedText?indexed.source:updated;setText(draft.current);changed();}} onSelect={()=>{if(input.current?.selectionStart===input.current?.selectionEnd)showTools(undefined);if(draft.current!==indexed?.source)return;const position=index?.at(commands.full(input.current?.selectionStart??0));if(position?.nodeId)onFocus(position.paragraphId,position.nodeId);}}/></div>
  </div>;
}
