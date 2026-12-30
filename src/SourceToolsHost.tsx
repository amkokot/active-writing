import {lazy,memo,Suspense,useEffect,useRef,useState} from "react";
import type {ProjectDocument} from "./types";
import type {Mode,Spot} from "./sourceTools";
import {useStableEvent} from "./useStableEvent";
const Panel=lazy(()=>import("./components/SourceToolsPanel"));
export type Tool=Mode|"palette"|"math"|"snippets";
export type Context={offset:number;text:string;selection:string;paragraph?:string;file?:string;raw?:HTMLTextAreaElement};
export type ToolProps={
  prepare:()=>Promise<ProjectDocument>;saved:(doc:ProjectDocument)=>void;
  jump:(spot:Spot)=>Promise<boolean>;notice:(message:string)=>void;
  active?:string;file?:string;locked:boolean;
};
function capture(file?:string,active?:string):Context {
  const el=document.activeElement;
  const raw=file?document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Plain LaTeX source"]'):undefined;
  if(raw)return {offset:raw.selectionStart,text:raw.value,selection:raw.value.slice(raw.selectionStart,raw.selectionEnd),file,raw};
  const p=el?.closest<HTMLElement>("p[data-paragraph-id]"),sel=getSelection();
  if(p&&sel?.rangeCount&&p.contains(sel.getRangeAt(0).startContainer)){
    const range=sel.getRangeAt(0).cloneRange();
    range.selectNodeContents(p);range.setEnd(sel.getRangeAt(0).startContainer,sel.getRangeAt(0).startOffset);
    return {text:p.innerText,offset:range.toString().length,selection:sel.toString(),paragraph:p.dataset.paragraphId};
  }
  return {text:"",offset:0,selection:"",paragraph:active};
}
export function insertText(el:HTMLTextAreaElement,from:number,to:number,text:string,caret=from+text.length){
  if(el.readOnly||!el.isConnected)return false;
  el.focus({preventScroll:true});el.setSelectionRange(from,to);
  if(!document.execCommand("insertText",false,text))return false;
  el.setSelectionRange(caret,caret);return true;
}
export const SourceTools=memo(function SourceTools(props:ToolProps){
  const [request,open]=useState<{tool:Tool;context:Context}>();
  const history=useRef<{back:Spot[];forward:Spot[]}>({back:[],forward:[]});
  const show=useStableEvent((tool:Tool)=>{
    if(!request)open({tool,context:capture(props.file,props.active)});
  });
  const key=useStableEvent((event:KeyboardEvent)=>{
    if(!event.ctrlKey&&!event.metaKey&&!event.altKey&&event.key!=="F2"&&event.key!=="F12")return;
    if(event.defaultPrevented||event.isComposing||event.repeat||request)return;
    const target=event.target;
    if(target instanceof Element&&target.closest('dialog,.review-panel,select,input,textarea:not([aria-label="Plain LaTeX source"])'))return;
    const ctrl=event.ctrlKey||event.metaKey,k=event.key.toLowerCase();
    let action:Tool|"back"|"forward"|"comment"|undefined;
    if(ctrl&&!event.altKey&&event.shiftKey)action=k==="p"?"palette":k==="h"?"find":k==="m"?"math":event.code==="Backslash"||k==="\\"||k==="|"?"match":undefined;
    else if(ctrl&&!event.altKey&&k==="/"&&target instanceof HTMLTextAreaElement)action="comment";
    else if(event.altKey&&!ctrl&&!event.shiftKey)action=k==="arrowleft"?"back":k==="arrowright"?"forward":undefined;
    else if(!ctrl&&!event.altKey)action=k==="f2"?"rename":k==="f12"?event.shiftKey?"references":"definition":undefined;
    if(!action||document.querySelector("dialog[open]:not(.review-host)"))return;
    if(target instanceof HTMLTextAreaElement&&target.dataset.folded&&action!=="palette"&&action!=="math"){
      event.preventDefault();event.stopPropagation();props.notice("Expand folds first with Ctrl+Shift+].");return
    }
    if(action==="back"||action==="forward"){
      const from=history.current[action],to=history.current[action==="back"?"forward":"back"];
      const spot=from.at(-1);if(!spot)return;
      event.preventDefault();event.stopPropagation();
      const raw=document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Plain LaTeX source"]');
      const current=raw&&props.file?{file:props.file,start:raw.selectionStart}:undefined;
      void props.jump(spot).then(ok=>{if(ok){from.pop();if(current)to.push(current)}});return;
    }
    event.preventDefault();event.stopPropagation();
    if(action==="comment"){
      if(!(target instanceof HTMLTextAreaElement)||target.readOnly||props.locked)return;
      const s=target.value,a=target.selectionStart,b=target.selectionEnd;
      const start=s.lastIndexOf("\n",a-1)+1,end=s.indexOf("\n",b>a?b-1:b);
      const lines=s.slice(start,end<0?s.length:end).split("\n");
      const uncomment=lines.every(l=>!l.trim()||/^\s*%/.test(l))&&lines.some(l=>l.trim());
      const text=lines.map(l=>uncomment?l.replace(/^(\s*)% ?/,"$1"):l.replace(/^(\s*)/,"$1% ")).join("\n");
      if(insertText(target,start,end<0?s.length:end,text)&&a!==b)target.setSelectionRange(start,start+text.length);
      return;
    }
    show(action);
  });
  useEffect(()=>{
    const menu=()=>show("palette");
    window.addEventListener("keydown",key,true);window.addEventListener("aw-source-tools",menu);
    return ()=>{window.removeEventListener("keydown",key,true);window.removeEventListener("aw-source-tools",menu)};
  },[key,show]);
  if(!request)return null;
  return <Suspense fallback={null}><Panel {...props} {...request} close={()=>open(undefined)} remember={spot=>{
    if(spot){history.current.back.push(spot);if(history.current.back.length>60)history.current.back.shift()}
    history.current.forward=[];
  }}/></Suspense>
});
