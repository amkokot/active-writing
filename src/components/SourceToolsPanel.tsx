import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {ArrowLeft,Search,X} from "lucide-react";
import {type Context, type Tool,type ToolProps,insertText} from "../SourceToolsHost";
import {type Hit,type SourcePage,type Spot,type Query,sourcePatch,tokenAt} from "../sourceTools";
import {mathParts} from "../mathText";
import {ScientificText} from "./ScientificText";
import {LazyDisclosure} from "../lazyDisclosure";
import "./SourceToolsPanel.css";
import {readingCommands,type StudyTool} from "../manuscriptStudy";
import {StudyTools} from "./StudyTools";

const actions=[
  ["pin","Pin to math shelf","Ctrl+Shift+Y"],
  ...readingCommands,
  ["line","Go to line","Ctrl+G"],["select","Select line","Ctrl+L"],["pair","Rename matching environment","Ctrl+Shift+E"],["complete","Complete argument","Ctrl+Space"],
  ["definition","Go to definition","F12"],["references","Find references and preview","Shift+F12"],
  ["rename","Rename label or macro","F2"],["find","Find and replace","Ctrl+Shift+H"],
  ["match","Jump to matching delimiter","Ctrl+Shift+\\"],["issues","Check labels and references",""],
  ["symbols","Browse labels and macros",""],
  ["multiple","Add next occurrence","Ctrl+D"],["allMatches","Select all occurrences","Ctrl+Shift+D"],
  ["fold","Fold or expand passage","Ctrl+Shift+["],["expand","Expand all folds","Ctrl+Shift+]"],
  ["changes","Review file changes","F7"],
  ["math","Equation preview and scratchpad","Ctrl+Shift+M"],["snippets","Insert LaTeX snippet",""],
] as const;
const groups=[
  ["Quick access",["notation","find","files","line","definition","pin","places","pdf"]],
  ["Read",["pin","places","read","pdf","notation","links"]],
  ["Review",["coverage","handoff","history","audit","issues","changes"]],
  ["Navigate",["files","line","definition","references","symbols","match"]],
  ["Write",["find","math","rename","snippets","complete","pair"]],
  ["Select & fold",["select","multiple","allMatches","fold","expand"]]
] as const;
const snippets=[
  ["Fraction","\\frac{•}{}"],["Square root","\\sqrt{•}"],["Sum","\\sum_{i=1}^{n} •"],
  ["Matrix","\\begin{pmatrix}\n• & 0 \\\\\n0 & 1\n\\end{pmatrix}"],
  ["Display math","\\[\n•\n\\]"],["Aligned equations","\\begin{align*}\n• &= \\\\\n  &= \n\\end{align*}"],
  ...["equation","theorem","lemma","proof","itemize","enumerate"].map(env=>[env,"\\begin{"+env+"}\n"+(["itemize","enumerate"].includes(env)?"\\item ":"")+"•\n\\end{"+env+"}"]),
  ["Emphasis","\\emph{•}"],["Bold","\\textbf{•}"],["Section","\\section{•}"]
];
function equation(c:Context){
  if(c.selection)return c.selection;
  const start=c.text.lastIndexOf("\n\n",Math.max(0,c.offset-1))+2;
  const from=Math.max(start===1?0:start,c.offset-6000);
  const local=c.text.slice(from,c.offset+6000);
  const found=mathParts(local).find(p=>p.math&&p.start<=c.offset-from&&p.end>=c.offset-from);
  return found?local.slice(found.start,found.end):"";
}
function nearby(page:SourcePage,at:number){
  const pos=page.positions.find(p=>p.start<=at&&at<=p.end);
  const prev=page.source.lastIndexOf("\n\n",at);
  const a=pos?.start??Math.max(prev===-1?0:prev+2,at-300);
  const b=pos?.end??page.source.indexOf("\n\n",at);
  return page.source.slice(Math.max(a,at-400),Math.min(b<0?page.source.length:b,at+1300)).trim();
}
export default function SourceToolsPanel({tool,context,macros,findNotation,prepare,saved,locked,close,jump,remember,notice,read}:ToolProps&{
  tool:Tool;context:Context;close:()=>void;remember:(from?:Spot)=>void
}){
  const ref=useRef<HTMLDialogElement>(null),controller=useRef<AbortController|undefined>(undefined);
  const worker=useRef<Worker|undefined>(undefined);
  const data=useRef<{pages:SourcePage[];origin?:Spot;projectId:string}|undefined>(undefined);
  const [mode,setMode]=useState(tool), [filter,setFilter]=useState(""), [formula,edit]=useState(()=>tool==="math"?equation(context):"");
  const [q,setQ]=useState<Query>({mode:"find",term:context.selection.trim().slice(0,512)||tokenAt(context.text,context.offset),replacement:"",whole:false,regex:false,sensitive:true});
  const [busy,status]=useState(""),[error,warn]=useState(""),[results,result]=useState<Hit[]>(),[skip,exclude]=useState(new Set<number>());
  const hits=mode==="symbols"&&filter?results?.filter(h=>h.text.toLowerCase().includes(filter.toLowerCase())):results;
  const [confirm,review]=useState(false),[page,paginate]=useState(0);
  const chosen=hits?.filter((h,i)=>!skip.has(i)&&h.replacement!==h.text)??[];
  const writable=!locked&&(mode==="rename"||mode==="find");
  const saving=busy==="Saving…";
  function change(patch:Partial<Query>){
    setQ(old=>({...old,...patch}));result(undefined);exclude(new Set());review(false);paginate(0);warn("");
  }
  async function load(signal:AbortSignal){
    if(data.current)return data.current;
    status("Checking saved source…");
    const doc=await prepare();
    signal.throwIfAborted();
    if(doc.structureIssue)throw Error("Aw cannot identify the included files. Check the main file in the source editor before searching across files.");
    const projectId=doc.project.id;
    const files=[...new Set([doc.project.mainFile,...(doc.sourceFiles??doc.paragraphs.map(p=>p.file)).filter((x):x is string=>!!x&&x.endsWith(".tex"))])];
    const pages:SourcePage[]=[];
    if(files.length>1){
      const res=await fetch("/api/paperfocus/document?"+new URLSearchParams({projectId,sourceTools:"1"}),{signal});
      const body=await res.json();
      if(!res.ok)throw Error(body.error||"Could not read the manuscript.");
      if(Array.isArray(body.pages)){
        for(const file of files){
          const item=body.pages.find((p:SourcePage)=>p.file===file);
          if(item?.revision!==doc.revision||item.mainFile!==doc.project.mainFile)throw Error("Files changed. Reopen source tools.");
          pages.push(item);
        }
      }
    }
    // Older running servers still support revision-checked reads by file.
    if(!pages.length)for(const file of files){
      status("Opening file "+(pages.length+1)+" of "+files.length+"…");
      const res=await fetch("/api/paperfocus/document?"+new URLSearchParams({projectId,sourceFile:file}),{signal});
      const p=await res.json();
      if(!res.ok||p.file!==file||p.mainFile!==doc.project.mainFile||p.revision!==doc.revision)throw Error(p.error||"The manuscript changed. Reopen source tools.");
      pages.push(p);
    }
    let origin:Spot|undefined;
    for(const p of pages){
      if(context.file===p.file){
        let start=context.offset;
        // Textareas collapse CRLF pairs, while guarded edits use exact source offsets.
        for(let i=p.source.indexOf("\r\n");i>=0&&i<start;i=p.source.indexOf("\r\n",i+2))start++;
        origin={file:p.file,start};break
      }
      const span=p.positions.find(x=>x.paragraphId===context.paragraph);
      if(span){origin={file:p.file,start:Math.min(span.end,span.start+context.offset)};break}
    }
    return data.current={pages,projectId,origin};
  }
  async function go(hit:Spot){
    status("Opening…");
    try{
      const paper=await prepare();
      if(paper.revision!==data.current?.pages[0]?.revision)throw Error("The manuscript changed. Reopen source tools.");
      const caret=(spot:Spot)=>{
        const source=data.current!.pages.find(p=>p.file===spot.file)!.source;
        return {file:spot.file,start:source.slice(0,spot.start).replace(/\r\n/g,"\n").length};
      };
      if(await jump(caret(hit))){remember(data.current.origin&&caret(data.current.origin));close()}
    }catch(e){warn((e as Error).message)}finally{status("")}
  }
  async function run(which:Tool){
    if(which==="math"||which==="snippets"||which==="palette"||which==="coverage"||which==="notation")return;
    if(!q.term&&which!=="issues"&&which!=="match"&&which!=="symbols")return;
    const request=new AbortController();controller.current=request;
    change({});let timer=0;
    try{
      const {pages,origin}=await load(request.signal);
      request.signal.throwIfAborted();
      status("Searching…");
      const w=worker.current=new Worker(new URL("../sourceSearch.worker.ts",import.meta.url),{type:"module"});
      const list=await new Promise<Hit[]>((resolve,reject)=>{
        timer=window.setTimeout(()=>reject(Error("Search took too long. Narrow the expression.")),4000);
        w.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data.hits);
        w.onerror=()=>reject(Error("Could not search this manuscript."));
        w.postMessage({pages,query:{...q,term:which==="symbols"?"":q.term,mode:which,here:origin}});
      });
      if(request.signal.aborted)return;
      if((which==="definition"||which==="match")&&list.length===1){await go(list[0]);return}
      result(list);
    }catch(e){if(!request.signal.aborted)warn((e as Error).message)}
    finally{clearTimeout(timer);worker.current?.terminate();status("")}
  }
  const [study,setStudy]=useState<StudyTool|undefined>(tool==="coverage"||tool==="notation"?tool:undefined);
  const [group,showGroup]=useState("Quick access");
  function choose(which:Tool|typeof actions[number][0]){
    if(which==="pin"){
      window.dispatchEvent(new CustomEvent("aw-pin",{detail:{context}}));close();return;
    }
    if(which==="notation"&&findNotation){close();findNotation(context);return}
    if(isStudy(which)){setStudy(which);return}
    if(which==="multiple"||which==="allMatches"||which==="fold"||which==="expand"||which==="changes"||which==="line"||which==="pair"||which==="select"||which==="complete"){
      if(!context.raw){warn("Show all sections with Alt+X and click in the source first.");return}
      ref.current?.close();close();
      context.raw.dispatchEvent(new CustomEvent("aw-command",{detail:which}));return;
    }
    if(context.raw?.dataset.folded&&which!=="palette"&&which!=="math"){warn("Expand folds before using this command.");return}
    setMode(which);setFilter("");change({});
    if(which==="math")edit(equation(context));
    else if(which!=="find")void run(which);
  }
  useEffect(()=>{
    const dialog=ref.current!;dialog.showModal();
    const id=setTimeout(()=>{if(tool!=="find")void run(tool)},0);
    return ()=>{clearTimeout(id);controller.current?.abort();worker.current?.terminate();dialog.close()};
  },[]);
  useEffect(()=>{
    // A reused filter field can lose focus when the previous command button disappears.
    if(busy||!ref.current?.open)return;
    const target=mode==="rename"&&q.term?"input[aria-label=Replacement]":"input:not([type=checkbox]),textarea,.st-choice:enabled";
    ref.current.querySelector<HTMLElement>(target)?.focus({preventScroll:true});
  },[mode,busy]);
  async function apply(){
    if(!writable||!chosen.length||!data.current||saving)return;
    const {pages,projectId}=data.current;
    status("Saving…");
    try{
      const paper=await prepare();
      if(paper.project.id!==projectId||paper.revision!==pages[0].revision||paper.project.mainFile!==pages[0].mainFile)throw Error("The manuscript changed. Reopen source tools before saving.");
      const patch=sourcePatch(pages,chosen);
      const response=await fetch("/api/paperfocus/document",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({projectId,mainFile:paper.project.mainFile,revision:paper.revision,...patch})});
      const reply=await response.json();
      if(!response.ok||!reply.document)throw Error(reply.error||"Could not save. Check the current files before retrying.");
      saved(reply.document);notice("Saved "+patch.sourceRanges.length+" changes. Compile to update the PDF.");close();
    }catch(e){warn((e as Error).message);review(false)}finally{status("")}
  }
  const options=actions.filter(a=>filter.toLowerCase().trim().split(/\s+/).every(word=>(a.join(" ")+(a[0]==="handoff"?" agent ai codex claude context prompt brief":"")).toLowerCase().includes(word)));
  function insert(template:string){
    const el=context.raw;
    if(!el||el.value!==context.text||locked||el.readOnly){warn("Open the source editor and place the cursor where you want the snippet.");return}
    const text=template.replace("•",()=>context.selection);
    ref.current?.close();close();
    if(!insertText(el,context.offset,context.offset+context.selection.length,text,context.offset+template.indexOf("•")+context.selection.length))notice("Could not insert here.");
  }
  const searchable=mode==="find"||mode==="references"||mode==="definition"||mode==="rename";
  const canApply=writable&&chosen.length>0&&(mode!=="rename"||!!q.replacement)&&!busy;
  if(study)return createPortal(<dialog className="source-tools" ref={ref} aria-label="Source tools" onCancel={e=>{e.preventDefault();close()}} onKeyDown={e=>e.stopPropagation()}>
    <header><button aria-label="All source tools" onClick={()=>{setStudy(undefined);setMode("palette");setFilter("")}}><ArrowLeft size={16}/></button>
    <strong>{actions.find(a=>a[0]===study)?.[1]}</strong><button aria-label="Close source tools" onClick={close}><X size={16}/></button></header>
    <StudyTools which={study} read={read} context={context} close={close} jump={jump} notice={notice} load={load}/>
  </dialog>,document.querySelector(".app-shell")??document.body);
  return createPortal(<dialog className="source-tools" ref={ref} aria-label="Source tools" onCancel={e=>{e.preventDefault();if(!saving)close()}} onKeyDown={e=>{
    e.stopPropagation();
    if(!["palette","snippets","symbols"].includes(mode)||!["ArrowDown","ArrowUp"].includes(e.key))return;
    const choices=Array.from(e.currentTarget.querySelectorAll<HTMLElement>("input,.st-choice:enabled,.st-result button:enabled"));
    if(!choices.length)return;
    const at=choices.indexOf(e.target as HTMLElement);
    e.preventDefault();choices[(at+(e.key==="ArrowDown"?1:-1)+choices.length)%choices.length].focus();
  }}>
    <header>{mode!=="palette"&&<button aria-label="All source tools" disabled={!!busy} onClick={()=>choose("palette")}><ArrowLeft size={16}/></button>}
      <strong>{actions.find(a=>a[0]===mode)?.[1]??"Source tools"}</strong>
      <button aria-label="Close source tools" disabled={saving} onClick={close}><X size={16}/></button></header>
    {mode==="palette"?<>
      <input autoFocus aria-label="Filter commands" placeholder="Find a tool or shortcut…" value={filter} onChange={e=>{setFilter(e.target.value);showGroup("")}} onKeyDown={e=>{if(e.key==="Enter")ref.current?.querySelector<HTMLButtonElement>(".st-choice")?.click()}}/>
      {!filter&&<nav aria-label="Tool groups">{groups.map(([name])=><button key={name} aria-pressed={name===(group||"Quick access")} onClick={()=>showGroup(name)}>{name}</button>)}</nav>}
      <div key={group+filter} className="aw-command-list">{(filter?[["",options.map(a=>a[0])] as const]:groups).map(([name,ids])=>!filter&&(group||"Quick access")!==name?null:<div key={name}>
        {ids.map(id=>{
          const entry=options.find(a=>a[0]===id);if(!entry)return null;
          return <button className="st-choice" key={id} onClick={()=>choose(id)}>{entry[1]}<kbd>{entry[2]}</kbd></button>
        })}
      </div>)}</div>
      {!options.length&&<p>No matching commands</p>}
    </>:mode==="math"?<>
      <textarea rows={4} autoFocus aria-label="Equation scratchpad" placeholder="Enter LaTeX here" maxLength={6000} value={formula} onChange={e=>edit(e.target.value)}/>
      <div className="st-math"><ScientificText macros={macros} text={/^\s*(\$|\\(?:begin|\[|\())/.test(formula)?formula:"\\["+formula+"\\]"}/></div>
      <button onClick={()=>{window.dispatchEvent(new CustomEvent("aw-pin",{detail:{scratch:formula}}));close()}}>Work beside the paper</button>
      <small>Scratch preview. Custom macros may require compilation. Edits here stay separate from the manuscript.</small>
    </>:mode==="snippets"?<>
      {!context.raw&&<p>Show all sections with Alt+X to insert at the caret or wrap selected text.</p>}
      {snippets.map(([name,value])=><button key={name} disabled={!context.raw||locked} className="st-choice" onClick={()=>insert(value)}>{name}<code>{value.split("\n")[0]}</code></button>)}
    </>:<>
      {mode==="symbols"&&<input autoFocus aria-label="Filter symbols" placeholder="Filter labels and macros…" value={filter} onChange={e=>{setFilter(e.target.value);paginate(0)}} onKeyDown={e=>{if(e.key==="Enter"&&hits?.length&&!busy)void go(hits[page*50])}}/>}
      {searchable&&<form onSubmit={e=>{e.preventDefault();if(!busy)void run(mode)}}>
        <div className="st-fields"><input autoFocus disabled={!!busy} aria-label="Find" value={q.term} placeholder={mode==="find"?"Find in manuscript":"Label or macro name"} onChange={e=>change({term:e.target.value})}/>
        {writable&&<input disabled={!!busy} aria-label="Replacement" value={q.replacement} placeholder={mode==="rename"?"New name":"Replace with…"} onChange={e=>change({replacement:e.target.value})}/>}
        <button disabled={!!busy||!q.term} type="submit"><Search size={15}/> Search</button></div>
        {mode==="find"&&<div className="st-options">{(["sensitive","whole","regex"] as const).map((key,i)=><label key={key}><input disabled={!!busy} type="checkbox" checked={q[key]} onChange={e=>change({[key]:e.target.checked})}/>{["Match case","Whole words","Regex"][i]}</label>)}</div>}
      </form>}
      {mode==="rename"&&<small>Only direct uses in this manuscript. Check the preview for indirect macros and name conflicts.</small>}
      {mode==="issues"&&<small>Direct LaTeX references only. Custom commands can produce false alarms.</small>}
      {busy&&<p role="status">{busy}</p>}
      {hits&&<><div className="st-options">
        <span>{hits.length} {hits.length===1?"match":"matches"}</span>
        {mode==="find"&&hits.length>0&&writable&&<button disabled={!!busy} onClick={()=>{exclude(skip.size?new Set():new Set(hits.map((_,i)=>i)));review(false)}}>{skip.size?"Select all":"Clear selection"}</button>}
        {hits.length>50&&<><button disabled={!page} onClick={()=>paginate(page-1)}>Previous</button><span>{page+1} / {Math.ceil(hits.length/50)}</span><button disabled={(page+1)*50>=hits.length} onClick={()=>paginate(page+1)}>Next</button></>}
        {canApply&&<button className="st-apply" onClick={()=>confirm?void apply():review(true)}>{confirm?"Confirm and save":"Review "+chosen.length+" changes"}</button>}
      </div>
      {confirm&&<p>Save {chosen.length} changes across {new Set(chosen.map(h=>h.file)).size} files? {q.replacement===""?"Selected matches will be deleted.":""} <button onClick={()=>review(false)}>Cancel</button></p>}
      <div className="st-results" key={page}>
        {hits.slice(page*50,page*50+50).map((hit,k)=>{
          const index=page*50+k;
          return <div key={index} className="st-result">
            {mode==="find"&&writable&&<input type="checkbox" aria-label={"Replace match "+(index+1)} checked={!skip.has(index)} disabled={!!busy} onChange={()=>{const s=new Set(skip);if(s.has(index))s.delete(index);else s.add(index);exclude(s);review(false)}}/>}
            <div><button disabled={!!busy} title="Show in source" onClick={()=>void go(hit)}><small>{hit.file} · line {hit.line} · {hit.kind}</small>
              <code>{hit.before}<mark>{hit.text}</mark>{writable&&!skip.has(index)&&q.replacement&&<ins> → {hit.replacement}</ins>}{hit.after}</code></button>
              {(hit.kind==="Label"||hit.kind==="Macro"||hit.kind==="Reference")&&<LazyDisclosure summary="Preview passage"><ScientificText text={nearby(data.current!.pages.find(p=>p.file===hit.file)!,hit.start)}/></LazyDisclosure>}
            </div></div>
        })}
      </div></>}
    </>}
    {error&&<p role="alert">{error}</p>}
  </dialog>,document.querySelector(".app-shell")??document.body)
}
function isStudy(value:string):value is StudyTool{return readingCommands.some(([id])=>id===value)}
