import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {capture,restore,previewSelector,type Place} from "../panePosition";
import {ChevronDown,ChevronUp,Settings2} from "lucide-react";
import {markedLine} from "./MarkedLine";
import {HighlightToggle,useComparisonHighlights} from "./ComparisonHighlights";
import {lineDiff} from "../lineDiff";
import {filters,focusedRows,type Focus} from "../revisionFocus";
import {recordFor,readingKey} from "../readingRecord";
import type {Snapshot} from "../manuscriptStudy";
import {preferenceMarks} from "../comparisonPreference";
import {differenceIndex,PdfDifferences} from "../pdfDifferences";
import {changeReaders} from "../pdfChangeNavigation";
import {ComparisonPdf,useComparisonCache,useComparisonScroll} from "./ComparisonPages";

import {revisionChoices,type History} from "../revisionChoice";
import type {AttentionTask} from "../types";
type Version=History["passes"][number];
type Copy={source:string;digest:string};
type Props={
  onRenderedJump:(id:string)=>void;
  paragraphs:import("../types").Paragraph[];
  bookmark?:{key:string;sequence:number};
  darkPdf:boolean;
  projectId:string;file:string;revision:string;active:boolean;pdf:boolean;
  tasks:AttentionTask[];digest?:string;advanced:boolean;
  locked:boolean;split:boolean;positions:Map<string,Place>;previewKey:string;
  onChanges:(changes:React.ContextType<typeof PdfDifferences>)=>void;
  onEdit:()=>void;onAdvanced:()=>void;
};
const date=(v:Version)=>new Date(v.at).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
const endpoint="/api/paperfocus/compare";

export function RevisionPane({onRenderedJump,paragraphs,bookmark,darkPdf,projectId,file,revision,active,pdf,onChanges,onEdit,onAdvanced,tasks,digest,advanced,locked,split,positions,previewKey}:Props){
  const root=useRef<HTMLDivElement>(null),cache=useComparisonCache();
  const storageKey="aw-compare-base/"+projectId+"/"+file;
  const [history,setHistory]=useState<History>(),[key,setKey]=useState("");
  const [pair,setPair]=useState<{before:Copy;current:Copy;key:string;revision:string}>();
  const [error,setError]=useState(""),[retry,setRetry]=useState(0);
  const [pdfTools,setPdfTools]=useState<HTMLDivElement|null>(null);
  const [source,setSource]=useState<boolean>();
  const [marking,setMarking]=useState(false),[saving,setSaving]=useState(false);
  const [index,setIndex]=useState(-1),[finding,setFinding]=useState(false),[notice,setNotice]=useState("");
  const showPdf=source===undefined?pdf:!source;
  const positionKey="earlier/"+key+(showPdf?"/pdf":"/tex");
  const selection=useRef(0);
  const resumedPlace=useRef<string|undefined>(undefined);
  const usedBookmark=useRef<number|undefined>(undefined);
  const choices=useMemo(()=>history&&revisionChoices(history,file,projectId,digest,tasks),[history,file,projectId,digest,tasks]);
  function choose(value:string){
    resumedPlace.current="";
    setKey(value);setError("");setNotice("");
    try{localStorage.setItem(storageKey,value)}catch{/* optional preference */}
  }
  async function get<T,>(key:string,signal:AbortSignal):Promise<T>{
    const r=await fetch(endpoint+"?"+new URLSearchParams({projectId,file,key}),{signal,cache:"no-store"});
    if(!r.ok)throw Error("Couldn’t load that revision.");
    return r.json();
  }
  useEffect(()=>{
    // A quick trip to the editor should not destroy the parsed PDF and canvases.
    // Revalidate the list and both digests on return, even on a warm switch.
    if(!active){
      if(!key&&!history)return;
      const release=setTimeout(()=>{
        setPair(undefined);setHistory(undefined);setKey("");
        for(const pdf of cache.values())void pdf.then(v=>URL.revokeObjectURL(v.url),()=>{});
        cache.clear();
      },90000);
      return ()=>clearTimeout(release);
    }
    if(advanced){setPair(undefined);setKey("");return;}
    if(bookmark&&bookmark.sequence!==usedBookmark.current){
      usedBookmark.current=bookmark.sequence;resumedPlace.current=bookmark.key;
    }
    const ctrl=new AbortController(),signal=ctrl.signal;
    setError("");setNotice("");
    async function load(){
      const read=()=>get<History>("list",signal);
      function install(h:History){
        if(signal.aborted)return;
        const {groups,base}=revisionChoices(h,file,projectId,digest,tasks);
        const all=groups.flatMap(g=>g.items);
        let preference="";
        try{preference=localStorage.getItem(storageKey)??""}catch{/* optional */}
        const resumed=resumedPlace.current??=Array.from(positions.keys()).find(k=>k.startsWith("earlier/"))??"";
        const saved=all.find(v=>resumed==="earlier/"+v.key+"/pdf"||resumed==="earlier/"+v.key+"/tex");
        if(saved){
          setSource(resumed.endsWith("/tex"));
        }
        setHistory(h);setKey(saved?.key??all.find(v=>v.key===preference)?.key??base?.key??"");
      }
      const h=await read();
      install(h);
      if(signal.aborted)return;
      // Show local history first. A failed Git check leaves it usable offline.
      try{
        const r=await fetch(endpoint,{method:"POST",signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({projectId,file})});
        const id=r.ok?(await r.json()).key:null;
        if(id&&![...h.incoming,...h.github??[]].some(v=>v.key==="saved-"+id))install(await read());
      }catch{/* saved versions remain available */}
    }
    void load().catch(e=>{if(!signal.aborted)setError(e.message)});
    return ()=>ctrl.abort();
  },[active,projectId,file,retry,advanced,bookmark]);
  useEffect(()=>{
    if(!active||!key||advanced)return;
    const ctrl=new AbortController(),signal=ctrl.signal;
    void Promise.all([get<Copy>(key,signal),get<Copy>("current",signal)]).then(([before,current])=>{
      if(!signal.aborted)setPair(old=>old?.key===key&&old.revision===revision&&
        old.before.digest===before.digest&&old.current.digest===current.digest?old:{before,current,key,revision});
    }).catch(e=>{if(!signal.aborted)setError(e.message)});
    return ()=>ctrl.abort();
  },[active,projectId,file,key,revision,retry,advanced]);
  const ready=pair?.key===key&&pair.revision===revision?pair:undefined;
  const changes=useMemo(()=>{
    if(!ready)return;
    const diff=lineDiff(ready.before.source,ready.current.source);
    const [left,right]=differenceIndex(diff);
    const rows=[...new Set([...left.rows,...right.rows])].sort((a,b)=>a-b);
    return {diff,rows,old:{name:"aw-removed",match:left,diff,file},now:{name:"aw-added",match:right,diff,file}};
  },[ready,file]);
  useEffect(()=>{
    if(!active)return;
    onChanges(changes?.now??null);setIndex(-1);setFinding(false);
    return ()=>{selection.current++;onChanges(null)};
  },[active,changes,onChanges]);
  const [focus,filter]=useState<Focus>("all");
  const [baseline,setBaseline]=useState<Snapshot[]|null>();
  useEffect(()=>{
    if(!active||focus!=="unread")return;
    let serial=0;
    const refresh=()=>{
      const request=++serial;
      void recordFor(readingKey(projectId,file)).then(r=>{if(serial===request)setBaseline(r.baseline??null)},()=>{if(serial===request)setBaseline(null)});
    };
    refresh();
    window.addEventListener("aw-checkpoint",refresh);
    return ()=>{serial++;window.removeEventListener("aw-checkpoint",refresh)};
  },[active,focus,projectId,file]);
  const stops=useMemo(()=>!active||!changes||focus==="unread"&&!baseline?[]:
    focusedRows(changes.diff,changes.rows,focus,tasks,file,baseline??undefined,paragraphs),
    [changes,active,focus,file,baseline,tasks,paragraphs]);
  useEffect(()=>{selection.current++;setFinding(false);setIndex(-1);setNotice("")},[stops,focus]);
  const highlight=useComparisonHighlights();
  const marks=useMemo(()=>highlight&&changes&&!showPdf?preferenceMarks(changes.diff)[0]:undefined,[changes,showPdf,highlight]);
  useComparisonScroll(root,active&&!!changes&&locked&&split,true);
  useLayoutEffect(()=>{
    const pane=root.current,stage=pane?.parentElement;
    if(!active||!pane||!stage||!changes)return;
    const saved=positions.get(positionKey);
    function align(){
      const a=pane!.querySelector<HTMLElement>(".pdf-continuous-scroll,.aw-diff");
      const b=stage!.querySelector<HTMLElement>(previewSelector);
      if(!a||!a.clientHeight||a.dataset.pageCount&&!a.querySelector("canvas"))return;
      const start=saved??(b?.clientHeight?capture(b):positions.get(previewKey));
      if(start)restore(a,start,!saved);
      stage!.dispatchEvent(new Event("compare-align"));
      observer.disconnect();
    }
    const observer=new MutationObserver(align);
    observer.observe(stage,{childList:true,subtree:true});align();
    return ()=>observer.disconnect();
  },[active,changes,showPdf,key,positions,previewKey]);
  async function mark(name:string){
    if(!name.trim()||saving)return;
    setSaving(true);
    try{
      const current=await get<Copy>("current",new AbortController().signal);
      const r=await fetch(endpoint+"/pass",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({projectId,file,key:"current",name:name.trim(),digest:current.digest})});
      if(!r.ok)throw Error("Couldn’t save the starting point. Check the current file.");
      const saved:Version=await r.json();
      setHistory(h=>h&&({...h,passes:[saved,...h.passes??[]]}));choose(saved.key);setMarking(false);
      setNotice("Starting point saved");
    }catch(e){setNotice((e as Error).message)}finally{setSaving(false)}
  }
  async function move(direction:number){
    const stage=root.current?.parentElement;
    if(!changes||!stage||finding)return;
    const panes=[root.current?.querySelector<HTMLElement>(".pdf-continuous-scroll,.aw-diff"),stage.querySelector<HTMLElement>(".preview-dock .pdf-continuous-scroll")];
    const token=++selection.current;
    setFinding(true);setNotice("");
    try{
      const n=stops.length;
      let i=index<0&&direction<0?0:index;
      for(let j=0;j<n;j++){
        i=(i+n+direction)%n;
        const row=stops[i];
        const targets=await Promise.all(panes.map((p,k)=>{
          if(!p&&k===1&&!pdf&&split){
            const current=changes.diff.rows[row][1];
            if(current===null)return;
            const text=changes.diff.b[current].trim();
            const candidates=paragraphs.filter(p=>(p.file??file)===file&&text&&p.text.includes(text));
            const paragraph=candidates.length===1?candidates[0]:paragraphs.find(p=>(p.file??file)===file&&p.sourceLine&&p.sourceLine<=current+1&&p.sourceLine+p.text.split("\n").length>current+1);
            if(paragraph)return ()=>onRenderedJump(paragraph.id);
          }
          if(!p)return;
          if(p.classList.contains("aw-diff")){
            const line=p.querySelector<HTMLElement>('[data-row="'+row+'"]');
            if(line)return ()=>{
              p.scrollTop+=line.getBoundingClientRect().top-p.getBoundingClientRect().top-p.clientHeight*.3;
              p.querySelector("[aria-current]")?.removeAttribute("aria-current");
              line.setAttribute("aria-current","true");
            };
          }
          if((k?changes.now:changes.old).match.rows.has(row))return changeReaders.get(p)?.(row);
        }));
        if(token!==selection.current)return;
        if(!targets.some(Boolean))continue;
        targets.forEach(jump=>jump?.());
        if(targets.every(Boolean))stage.dispatchEvent(new Event("compare-align"));
        setIndex(i);return;
      }
      setNotice("No matching PDF text. Try source.");
    }catch{setNotice("Couldn’t locate change.")}finally{if(token===selection.current)setFinding(false)}
  }
  if(!active&&(!showPdf||!ready||!changes))return null;
  return <div ref={root} inert={!active} style={active?undefined:{display:"none"}} className="revision-pane" role="region" aria-label="Previous version" data-place={positionKey}
    onScrollCapture={event=>{
      const el=event.target as HTMLElement;
      if(el.matches(".pdf-continuous-scroll,.aw-diff")&&el.clientHeight&&el.scrollHeight>el.clientHeight)positions.set(positionKey,capture(el));
    }}>
    <div id="revision-controls" popover="auto" aria-label="Comparison controls" className="revision-menu">
    <div className="revision-tools">
      <select aria-label="Previous version" value={key} onChange={e=>{
        if(e.target.value==="auto"){choose("");setKey(choices?.base?.key??"");}
        else choose(e.target.value);
      }}>
        {!key&&<option value="">{history?"No earlier copy":"Loading versions…"}</option>}
        {key&&<option value="auto">Auto · last review or earlier copy</option>}
        {choices?.groups.map(g=>!!g.items.length&&<optgroup key={g.name} label={g.name}>{g.items.map(v=>
          <option key={v.key} value={v.key}>{v.pass?(v.key.endsWith("before")?"Before ":"After ")+v.pass:v.commit?(g.name==="GitHub · fetched"?"GitHub":"Git")+" · "+v.author+" · "+(v.origin==="human"?"Manual":v.origin==="agent"?"Automated":v.origin??"unmarked")+" · "+v.commit.slice(0,7):v.author||g.name} · {date(v)}
          {v.edits!==undefined?` · ${v.edits} saves, ${v.comments} comments, ${v.replies} replies`:choices.counts.has(v.key)?` · near ${choices.counts.get(v.key)} comments (estimate)`:""}</option>)}</optgroup>)}
      </select>
      <button title="Save the current manuscript before a writing pass" aria-expanded={marking} onClick={()=>setMarking(!marking)}>Mark start</button>
      <button onClick={()=>{if(resumedPlace.current)resumedPlace.current="earlier/"+key+(showPdf?"/tex":"/pdf");setSource(showPdf)}} title="Switch the earlier copy between PDF and LaTeX">{showPdf?"TeX":"PDF"}</button>

      <button aria-label="Previous change" disabled={!stops.length||finding} onClick={()=>void move(-1)} title="Previous change"><ChevronUp size={14}/></button>
      <button aria-label="Next change" disabled={!stops.length||finding} onClick={()=>void move(1)} title="Next change"><ChevronDown size={14}/></button>
      <button aria-label="More comparison options" title="Compare other files, import an original or manage writing passes" onClick={e=>{e.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();onAdvanced()}}><Settings2 size={14}/></button>
    </div>
    <HighlightToggle/>
    {changes&&<div className="revision-focus">
      <label>Jump to <select aria-label="Filter change navigation" value={focus} onChange={e=>filter(e.target.value as Focus)}>
        {Object.entries(filters).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select></label>
      <span aria-live="polite">{index>=0?(index+1)+" / ":""}{stops.length}</span>
      {focus!=="all"&&<button onClick={()=>filter("all")}>Clear</button>}
      {focus==="unread"&&!baseline?<small>{baseline===null?"Set a reading checkpoint in Source tools first.":"Loading checkpoint…"}</small>:
       focus!=="all"&&<small>Arrows visit matching lines.</small>}
    </div>}
    <div ref={setPdfTools}/>
    {marking&&<form className="revision-tools" onSubmit={e=>{e.preventDefault();void mark(String(new FormData(e.currentTarget).get("pass")))}}>
      <input name="pass" autoFocus aria-label="Writing pass name" required maxLength={80} placeholder="Name this writing pass"/><button disabled={saving}>Save start</button>
    </form>}
    </div>
    {notice&&<small role="status">{notice}</small>}
    {error?<p role="alert">{error} <button onClick={()=>setRetry(r=>r+1)}>Retry</button></p>:!history||key&&!ready?<p>Loading revision…</p>:
      !key?<p>Mark a starting point before the next edit, or <button onClick={onAdvanced}>import an original</button>.</p>:
      ready&&changes&&<div className="revision-copy" onDoubleClick={e=>{if(!(e.target as Element).closest("button,input,select"))onEdit()}}>
        {showPdf?<PdfDifferences.Provider value={changes.old}><ComparisonPdf active={active} darkPdf={darkPdf} controlsTarget={pdfTools} key={key} title="Earlier version" cache={cache} request={{projectId,file,key,digest:ready.before.digest}}/></PdfDifferences.Provider>:
          <div className="aw-diff" tabIndex={0}>{changes.diff.rows.map(([a,b],row)=><div key={row} data-row={row} className={highlight&&(a===null||b===null||changes.diff.a[a]!==changes.diff.b[b])?"changed":""}>
            <div className={a===null?"absent":""}><small>{a===null?"+":a+1}</small><span>{a===null?"":markedLine(changes.diff.a[a],marks?.get(row),changes.diff,0,file,row)}</span></div>
          </div>)}</div>}
      </div>}
  </div>
}
