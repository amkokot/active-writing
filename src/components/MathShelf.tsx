import {memo,useEffect,useState} from "react";
import {createPortal} from "react-dom";
import {ArrowUpRight,ArrowLeftRight,ChevronDown,Pin,X} from "lucide-react";
import {ScientificText} from "./ScientificText";
import type {ToolProps,Context} from "../SourceToolsHost";
import {mathParts} from "../mathText";
import {referenceTokens} from "../references";
import "./mathShelf.css";

type PinData={text:string;title:string;id?:string;file?:string;offset?:number};
export type ShelfAction={context?:Context;pin?:PinData};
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
const Card=memo(function Card({item}:{item:PinData}){
  return <ScientificText text={typeset(item.text)}/>;
});
export default function MathShelf({pending,sequence,read,jump,notice,rootKey}:{pending:{current:ShelfAction[]};sequence:number}&Pick<ToolProps,"read"|"jump"|"notice"|"rootKey">){
  const key="aw-shelf/"+rootKey;
  const [items,set]=useState<PinData[]>(()=>{
    try{return JSON.parse(sessionStorage.getItem(key)||"[]")}catch{return []}
  });
  const [expanded,expand]=useState(true),[left,swap]=useState(false);
  useEffect(()=>{
    if(!pending.current.length)return;
    let next=items;
    for(const action of pending.current.splice(0)){
      const item=action.pin??(action.context&&fromSource(action.context,read));
      if(!item?.text?.trim()){
        if(!next.length)notice("Select a passage or place the cursor in an equation to pin it.");
        continue;
      }
      if(item.text.length>6000){notice("Select a shorter passage to pin (up to 6,000 characters).");continue}
      const rest=next.filter(i=>i.text!==item.text||i.id!==item.id||i.file!==item.file);
      if(rest.length>=12){notice("Remove a pin before adding another.");continue}
      next=[item,...rest];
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
  if(!items.length)return null;
  return createPortal(<aside aria-label="Math shelf" className={"aw-shelf"+(left?" left":"")+(expanded?"":" mini")}>
    <header><button aria-expanded={expanded} onClick={()=>expand(!expanded)} title={expanded?"Minimize shelf":"Expand shelf"}><Pin size={14}/>Shelf · {items.length}<ChevronDown size={14}/></button>
    {expanded&&<button title="Switch sides" aria-label="Switch shelf side" onClick={()=>swap(!left)}><ArrowLeftRight size={14}/></button>}</header>
    {expanded&&<div>{items.map((item,i)=><article key={items.length-i}>
      <header>{item.id||item.file?<button onClick={()=>void visit(item)} title="Go to source"><span>{item.title}</span><ArrowUpRight size={14}/></button>:<span>{item.title}</span>}
        <button title="Remove pin" aria-label="Remove pin" onClick={()=>set(items.filter(x=>x!==item))}><X size={14}/></button></header>
      <Card item={item}/>
    </article>)}</div>}
  </aside>,document.querySelector(".app-shell")??document.body);
}
