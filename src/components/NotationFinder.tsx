import {Suspense,useEffect,useMemo,useRef,useState} from "react";
import {ChevronUp,ChevronDown,History,X,List} from "lucide-react";
import {notation,notationVariants,type StudyRow} from "../manuscriptStudy";
import type {PdfOwner} from "../pdfReference";
import type {ProjectDocument,CompileResult,PreviewLocation} from "../types";
import {PdfViewer} from "./Preview";
import "./notationFinder.css";

type Props={
  doc:ProjectDocument;initial:string;owner?:PdfOwner;build?:CompileResult;dirty:boolean;dark:boolean;
  ready:(show:boolean)=>void;docked:boolean;close:()=>void;locate:(id:string)=>Promise<boolean>;
  promote:(page:number,x:number,y:number)=>void;
};

function excerpt(row:StudyRow){
  const [a,b]=row.match!;
  return <>{a>40?"…":""}{row.body.slice(Math.max(0,a-40),a)}<mark>{row.body.slice(a,b)}</mark>{row.body.slice(b,b+75)}{b+75<row.body.length?"…":""}</>;
}

export default function NotationFinder({doc,initial,owner,build,dirty,dark,ready,docked,close,locate,promote}:Props){
  const [input,type]=useState(initial),[term,search]=useState(initial);
  const [index,select]=useState(0),[expanded,expand]=useState(false);
  const key="aw-notation/"+JSON.stringify([doc.project.id,doc.project.mainFile]);
  const [recent,remember]=useState<string[]>(()=>{
    try{const a=JSON.parse(sessionStorage.getItem(key)||"[]");return Array.isArray(a)?a.filter(s=>typeof s==="string").slice(0,12):[]}catch{return []}
  });
  const [history,showHistory]=useState(false);
  const [variants,setVariants]=useState<[string,number][]>();
  function reuse(q:string){
    type(q);search(q);select(0);expand(false);showHistory(false);setVariants(undefined);
    field.current?.focus();field.current?.select();
  }
  const [error,warn]=useState(""),[target,jump]=useState<PreviewLocation>();
  const field=useRef<HTMLInputElement>(null),sequence=useRef(0);
  useEffect(()=>{field.current?.focus({preventScroll:true});field.current?.select()},[]);
  useEffect(()=>{
    if(input===term)return;
    const timer=setTimeout(()=>{search(input);select(0)},160);
    return ()=>clearTimeout(timer);
  },[input,term]);
  const hits=useMemo(()=>notation(doc,term),[doc,term]);
  const at=Math.min(index,Math.max(0,hits.length-1)),row=hits[at];
  const id=row?.id,projectId=doc.project.id;
  const viewing=!!owner&&!!build;
  const waiting=input!==term;
  useEffect(()=>{
    if(waiting||!hits.length||!term.trim()||recent[0]===term.trim())return;
    const timer=setTimeout(()=>{
      const next=[term.trim(),...recent.filter(q=>q!==term.trim())].slice(0,12);
      remember(next);try{sessionStorage.setItem(key,JSON.stringify(next))}catch{}
    },650);
    return ()=>clearTimeout(timer);
  },[term,waiting,hits.length,key,recent]);
  function choose(n:number){
    if(waiting){search(input);select(0)}
    else if(hits.length)select((n+hits.length)%hits.length);
    expand(false);showHistory(false);field.current?.focus({preventScroll:true});
  }
  useEffect(()=>{
    warn("");
    if(!viewing||!id||waiting){if(!id)jump(undefined);return}
    // Independent of the editor's jump sequence. Never move the original PDF while browsing.
    const controller=new AbortController(),seq=++sequence.current;
    const timer=setTimeout(async()=>{
      try{
        const response=await fetch("/api/paperfocus/source-sync",{method:"POST",
          signal:controller.signal,headers:{"Content-Type":"application/json"},
          body:JSON.stringify({projectId,displayedMap:true,revision:doc.revision,hasDrafts:dirty,
            compiledAt:build.compiledAt,mode:build.mode,artifactKey:build.artifactKey,direction:"forward",paragraphId:id})});
        const result=await response.json();
        if(controller.signal.aborted)return;
        if(!response.ok||!result.page)throw Error(result.error||"No PDF position for this passage.");
        jump({...result,sequence:seq});
      }catch(e){if(!controller.signal.aborted){jump(undefined);warn(e instanceof Error?e.message:"PDF lookup failed.")}}
    },85);
    return ()=>{clearTimeout(timer);controller.abort()};
  },[id,projectId,doc.revision,viewing,build?.compiledAt,build?.artifactKey,build?.mode,dirty,waiting]);
  useEffect(()=>ready(viewing&&!!target),[viewing,target,ready]);
  return <section className={docked?"pdf-reference-pane notation-view":"notation-view notation-floating"} aria-label="Notation finder">
    <div className="notation-bar" onKeyDown={e=>{
      if(e.nativeEvent.isComposing)return;
      if(e.key==="Escape"){e.preventDefault();e.stopPropagation();if(expanded||history){expand(false);showHistory(false)}else close()}
      if(e.target!==field.current)return;
      if(["Enter","ArrowDown","ArrowUp"].includes(e.key)){e.preventDefault();choose(at+(e.key==="ArrowUp"||e.shiftKey?-1:1))}
    }}>
      <button title="Recent searches and notation checks" aria-label="Recent searches and notation checks" aria-expanded={history} onClick={()=>{expand(false);showHistory(!history)}}><History size={15}/></button>
      <input ref={field} aria-label="Notation" placeholder="Find notation" maxLength={512} value={input}
        onChange={e=>{type(e.target.value);expand(false);showHistory(false);setVariants(undefined)}}/>
      <small aria-live="polite">{waiting?"…":hits.length?String(at+1)+" / "+hits.length:"0"}</small>
      <button aria-label="Previous passage" title="Previous · Shift+Enter" disabled={!row} onClick={()=>choose(at-1)}><ChevronUp size={15}/></button>
      <button aria-label="Next passage" title="Next · Enter" disabled={!row} onClick={()=>choose(at+1)}><ChevronDown size={15}/></button>
      <button aria-label="Show matches" title="Show matches" aria-expanded={expanded} disabled={!row} onClick={()=>{showHistory(false);expand(!expanded)}}><List size={15}/></button>
      <button aria-label="Close notation finder" title="Close · Esc" onClick={close}><X size={15}/></button>
    </div>
    {row&&!waiting?<button className="notation-hit" title="Go to source · Keep finder open" onClick={()=>{
      if(id)void locate(id).catch(e=>warn(String(e.message??e)));
    }}><small>{row.title}{row.line?" · "+row.line:""}</small> {excerpt(row)}</button>:
      <small>{waiting?"Searching…":input.trim()?"No matching passages":"Type a symbol or LaTeX expression"}</small>}
    {viewing&&!target&&row&&!error&&!waiting&&<small role="status">Locating passage…</small>}
    {error&&<small role="status">{error}</small>}
    {history&&<div className="notation-results">
      <button disabled={!input.trim()} onClick={()=>setVariants(notationVariants(doc,input))}>Check similar notation</button>
      {variants&&<small>{variants.length?"Related forms · passages in math":"No other forms found. Try a single symbol."}</small>}
      {variants?.map(([form,count])=><button key={form} onClick={()=>reuse(form)}>{form} · {count}</button>)}
      <small>Recent searches</small>
      {recent.map(q=><button key={q} onClick={()=>reuse(q)}>{q}</button>)}
      {!!recent.length&&<button onClick={()=>{remember([]);try{sessionStorage.removeItem(key)}catch{}}}>Clear history</button>}
    </div>}
    {expanded&&<div className="notation-results">{hits.slice(Math.max(0,at-20),at+41).map((hit,i)=>{
      const n=Math.max(0,at-20)+i;
      return <button key={hit.id} aria-current={n===at} onClick={()=>choose(n)}><small>{n+1} · {hit.file} {hit.line}</small>{excerpt(hit)}</button>
    })}</div>}
    {docked&&owner&&target&&<Suspense fallback={null}><PdfViewer key={owner.pdf.loadingTask?.docId??owner.url}
      continuous darkDisplay={dark} sharedPdf={owner.pdf} url={owner.url} readingIdentity="notation-pane"
      initialPage={target.page} jumpTarget={target} renderControls={()=>null}
      unavailableDestinations={build?.unavailablePdfDestinations} onSourcePosition={promote}/></Suspense>}
  </section>;
}
