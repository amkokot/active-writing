import {memo,useEffect,useState} from "react";
import {createPortal} from "react-dom";
import {ArrowUpRight,ArrowLeftRight,ChevronDown,Pin,X} from "lucide-react";
import {ScientificText} from "./ScientificText";
import type {ToolProps,Context} from "../SourceToolsHost";
import {mathParts} from "../mathText";
import {referenceTokens} from "../references";
import "./mathShelf.css";

type PinData={text:string;title:string;id?:string;file?:string;offset?:number;baseline?:string};
export type ShelfAction={context?:Context;pin?:PinData;scratch?:string};
function change(before:string,after:string){
  let a=0,b=0;
  while(a<before.length&&before[a]===after[a])a++;
  while(b<Math.min(before.length,after.length)-a&&before.at(-b-1)===after.at(-b-1))b++;
  return <>{before.slice(Math.max(0,a-32),a)}<del>{before.slice(a,before.length-b)}</del>{" "}<ins>{after.slice(a,after.length-b)}</ins>{after.slice(after.length-b,after.length-b+32)}</>;
}
function fromSource(c:Context,read:ToolProps["read"]):PinData|undefined{
  const {doc,edits}=read();
  const fold=c.raw?.dataset.folded;
  const raw=c.text;
  let text=c.selection;
  let offset=c.offset;
  if(!text&&raw){
    const ref=referenceTokens(raw.slice(Math.max(0,offset-500),offset+500)).find(r=>r.kind==="label"&&r.start<=Math.min(offset,500)&&r.end>=Math.min(offset,500));
    const label=ref&&doc.labels?.find(l=>l.key===ref.keys[0]);
    if(label){
      const p=doc.paragraphs.find(p=>p.id===label.paragraphId)??doc.paragraphs.find(p=>p.nodeId===label.nodeId);
      if(p)return {text:edits[p.id]??p.text,title:label.key,id:p.id,file:p.file};
    }
    const a=raw.lastIndexOf("\n\n",offset),b=raw.indexOf("\n\n",offset);
    const start=Math.max(a<0?0:a+2,offset-6000);
    const chunk=raw.slice(start,b<0?offset+6000:Math.min(b,offset+6000));
    const eq=mathParts(chunk).find(part=>part.math&&part.start<=offset-start&&part.end>=offset-start);
    text=eq?chunk.slice(eq.start,eq.end):chunk;
    offset=start+(eq?.start??0);
  }
  const p=doc.paragraphs.find(p=>p.id===c.paragraph);
  if(!text&&p)text=edits[p.id]??p.text;
  if(!text.trim())return;
  const label=text.match(/\\label\{([^}]+)\}/)?.[1];
  const title=label||doc.nodes.find(n=>n.id===p?.nodeId)?.title||(c.file?c.file.split("/").at(-1)+" · line "+raw.slice(0,offset).split("\n").length:"Selection");
  return {text,title,id:p?.id,file:c.file??p?.file,offset:c.raw&&!fold?offset:undefined};
}
function typeset(text:string){
  return text.replace(/\\label\{[^}]*\}/g,"").replace(/\\(?:begin|end)\{(?:lemma|definition|theorem|proposition|assumption|proof|corollary)\*?\}/gi,"").trim()||text;
}
const Card=memo(function Card({item,macros}:{item:PinData;macros?:Record<string,string>}){
  return <ScientificText macros={macros} text={typeset(item.text)}/>;
});
export default function MathShelf({pending,sequence,read,jump,notice,rootKey,revision,macros}:{pending:{current:ShelfAction[]};sequence:number}&Pick<ToolProps,"read"|"jump"|"notice"|"rootKey"|"revision"|"macros">){
  const key="aw-shelf/"+rootKey;
  const [items,set]=useState<PinData[]>(()=>{
    try{return JSON.parse(sessionStorage.getItem(key)||"[]")}catch{return []}
  });
  const [expanded,expand]=useState(true),[left,swap]=useState(false);
  const [scratch,write]=useState<string>();
  const [changes,update]=useState(new Map<string,string>());
  useEffect(()=>{
    if(!expanded||!items.length)return;
    const timer=setTimeout(()=>{
      const {doc}=read(),now=new Map(doc.paragraphs.map(p=>[p.id,p]));
      const next=new Map<string,string>();
      for(const item of items){
        if(!item.id||!item.baseline)continue;
        const p=now.get(item.id);
        if(!p||p.file!==item.file)next.set(item.id,"");
        else if(p.text!==item.baseline)next.set(item.id,p.text);
      }
      update(next);
    },350);
    return ()=>clearTimeout(timer);
  },[items,expanded,revision,read]);
  useEffect(()=>{
    if(!pending.current.length)return;
    let next=items;
    for(const action of pending.current.splice(0)){
      if(action.scratch!==undefined){
        write(old=>old&&action.scratch&&old!==action.scratch?old+"\n"+action.scratch:action.scratch||old||"");
        continue;
      }
      const item=action.pin??(action.context&&fromSource(action.context,read));
      if(!item?.text?.trim()){
        if(!next.length)notice("Select a passage or place the cursor in an equation to pin it.");
        continue;
      }
      if(item.text.length>6000){notice("Select a shorter passage to pin (up to 6,000 characters).");continue}
      const rest=next.filter(i=>i.text!==item.text||i.id!==item.id||i.file!==item.file);
      if(rest.length>=12){notice("Remove a pin before adding another.");continue}
      const {doc}=read();
      const candidates=doc.paragraphs.filter(p=>(!item.file||(p.file??doc.project.mainFile)===item.file)&&p.text.includes(item.text));
      const original=candidates.find(p=>p.id===item.id)??(candidates.length===1?candidates[0]:undefined);
      next=[original&&original.text.length<=16000?{...item,id:original.id,file:original.file,baseline:original.text}:item,...rest];
    }
    set(next);expand(true);
  },[pending,sequence,read,items,notice]);
  useEffect(()=>{
    try{if(items.length)sessionStorage.setItem(key,JSON.stringify(items));else sessionStorage.removeItem(key)}catch{/* In memory only. */}
  },[items,key]);
  async function visit(item:PinData){
    const {doc,edits,locate}=read();
    try{
      const matches=doc.paragraphs.filter(p=>(!item.file||p.file===item.file)&&(edits[p.id]??p.text).includes(item.text));
      const match=matches.find(p=>p.id===item.id)??(matches.length===1?matches[0]:undefined);
      if(match)await locate(match.id);
      else if(item.file&&item.offset!==undefined){
        const el=document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Plain LaTeX source"]');
        if(!el||read().place.file!==item.file||el.value.slice(item.offset,item.offset+item.text.length)!==item.text)throw Error("The passage moved. Use Find to check the pinned wording.");
        await jump({file:item.file,start:item.offset});
      }else throw Error("The passage moved or has multiple matches. Use Find to check it.");
    }catch(e){notice((e as Error).message)}
  }
  if(!items.length&&scratch===undefined)return null;
  return createPortal(<aside aria-label="Math shelf" className={"aw-shelf"+(left?" left":"")+(expanded?"":" mini")}>
    <header><button aria-expanded={expanded} onClick={()=>expand(!expanded)} title={expanded?"Minimize shelf":"Expand shelf"}><Pin size={14}/>Shelf · {items.length}<ChevronDown size={14}/></button>
    {expanded&&scratch===undefined&&<button onClick={()=>write("")}>Scratchpad</button>}
    {expanded&&<button title="Switch sides" aria-label="Switch shelf side" onClick={()=>swap(!left)}><ArrowLeftRight size={14}/></button>}</header>
    {expanded&&<div>{scratch!==undefined&&<article>
      <header>Scratchpad<button aria-label="Discard calculation" title="Discard calculation" onClick={()=>write(undefined)}><X size={14}/></button></header>
      <textarea aria-label="Scratch calculation" placeholder="Type LaTeX" rows={3} value={scratch} onChange={e=>write(e.target.value)}/>
      {scratch&&<ScientificText macros={macros} text={/^\s*(\$|\\(?:begin|\[|\())/.test(scratch)?scratch:"\\["+scratch+"\\]"}/>}
    </article>}{items.map((item,i)=><article key={items.length-i}>
      <header>{item.id||item.file?<button onClick={()=>void visit(item)} title="Go to source"><span>{item.title}</span><ArrowUpRight size={14}/></button>:<span>{item.title}</span>}
        <button title="Remove pin" aria-label="Remove pin" onClick={()=>set(items.filter(x=>x!==item))}><X size={14}/></button></header>
      <Card item={item} macros={macros}/>
        {item.id&&item.baseline&&changes.has(item.id)&&<details>
          <summary>{changes.get(item.id)?"Source paragraph changed":"Check source location"}</summary>
          {changes.get(item.id)?<code>{change(item.baseline,changes.get(item.id)!)}</code>:"The original paragraph may have moved."}
          <button onClick={()=>void read().locate(item.id!).catch(e=>notice(e.message))}>Check current passage</button>
        </details>}
    </article>)}</div>}
  </aside>,document.querySelector(".app-shell")??document.body);
}
