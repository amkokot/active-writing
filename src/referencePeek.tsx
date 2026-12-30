import {createRoot} from "react-dom/client";
import {referenceTokens,safeLink} from "./references";
import {ScientificText} from "./components/ScientificText";
import {tokenAt} from "./sourceTools";
import type {ReadingData} from "./readingContext";
const mainSources=new WeakMap<object,string>();
export function peek(source:HTMLElement,x:number,y:number,{doc,edits}:ReadingData,hide:()=>void){
  const pos=document.caretPositionFromPoint?.(x,y);
  if(!pos||!source.contains(pos.offsetNode))return;
  let at=pos.offset,raw:string;
  if(source instanceof HTMLTextAreaElement)raw=source.value;
  else{
    const r=document.createRange();r.selectNodeContents(source);r.setEnd(pos.offsetNode,pos.offset);
    at=r.toString().length;raw=source.textContent??"";
  }
  const start=Math.max(0,at-700),slice=raw.slice(start,at+700);
  const ref=referenceTokens(slice).find(r=>r.start<=at-start&&at-start<=r.end);
  const name=tokenAt(raw,at);
  const key=ref?.keys.find(k=>k===name)??ref?.keys[0];
  const render=(title:string,body:string,url?:string,math=false,id?:string)=>{
    if(!body&&!title)return;
    const div=document.createElement("aside");div.className="aw-peek";div.setAttribute("role","tooltip");
    div.style.left=Math.max(8,Math.min(x-20,innerWidth-432))+"px";
    if(innerHeight-y<285)div.style.bottom=(innerHeight-y)+"px";else div.style.top=y+"px";
    (document.querySelector(".app-shell")??document.body).append(div);const root=createRoot(div);
    root.render(<><strong>{title}</strong>{math?<ScientificText text={body.slice(0,1600)}/>:<div>{body}</div>}
      {math&&body&&<button onClick={()=>{window.dispatchEvent(new CustomEvent("aw-pin",{detail:{pin:{text:body,title,id}}}));queueMicrotask(hide)}}>Pin to shelf</button>}
      {url&&<a href={url} target="_blank" rel="noopener noreferrer">Open paper ↗</a>}</>);
    div.onmouseleave=hide;
    return ()=>{root.unmount();div.remove()};
  };
  if(ref?.kind==="citation"){
    const c=doc.citations?.find(c=>c.key===key);if(!c)return;
    return render(c.title||c.key,[c.author,c.year,c.abstract].filter(Boolean).join(" · "),safeLink(c.url)??(c.doi?"https://doi.org/"+encodeURI(c.doi):c.arxivId?"https://arxiv.org/abs/"+encodeURIComponent(c.arxivId):undefined));
  }
  if(ref?.kind==="label"){
    const l=doc.labels?.find(l=>l.key===key);if(!l)return;
    const n=doc.nodes.find(n=>n.id===l.nodeId);
    const p=doc.paragraphs.find(p=>p.id===l.paragraphId)??doc.paragraphs.find(p=>p.nodeId===l.nodeId);
    return render([n?.title,key].filter(Boolean).join(" · "),p?edits[p.id]??p.text:"",undefined,true,p?.id);
  }
  if(!/^\\[a-zA-Z@]+$/.test(name))return;
  const definition=(s:string)=>s.split("\n").find(line=>/^\s*\\(?:newcommand|renewcommand|providecommand|DeclareMathOperator|def|DeclareRobustCommand)\*?\s*\{?\s*\\[a-zA-Z@]+/.exec(line)?.[0].endsWith(name));
  const local=definition(raw);
  if(local)return render(name,local);
  const cached=mainSources.get(doc);
  if(cached!==undefined){const line=definition(cached);return line?render(name,line):undefined}
  const ctrl=new AbortController();let close:(()=>void)|undefined;
  const q=new URLSearchParams({projectId:doc.project.id,sourceFile:doc.project.mainFile});
  void fetch("/api/paperfocus/document?"+q,{signal:ctrl.signal}).then(r=>r.ok?r.json():undefined).then(d=>{
    if(!ctrl.signal.aborted&&d?.revision===doc.revision){
      mainSources.set(doc,d.source);
      const line=definition(d.source);if(line)close=render(name,line);
    }
  }).catch(()=>{});
  return ()=>{ctrl.abort();close?.()};
}
