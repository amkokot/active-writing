import {lazy,memo,Suspense,useEffect,useRef,useState} from "react";
import type {ProjectDocument} from "./types";
import type {Mode,Spot} from "./sourceTools";
import {useStableEvent} from "./useStableEvent";
import type {ReadingData} from "./readingContext";
import {travel} from "./pdfReadingTools";
import {pickPdfSelection} from "./components/PdfCommentAction";
import "./studyTools.css";
import {readingKey,flagKey,recordFor} from "./readingRecord";
const Panel=lazy(()=>import("./components/SourceToolsPanel"));
const Shelf=lazy(()=>import("./components/MathShelf"));
export type Tool=Mode|"coverage"|"palette"|"math"|"snippets";
export type Context={offset:number;text:string;selection:string;paragraph?:string;file?:string;raw?:HTMLTextAreaElement;pdf?:ReturnType<typeof pickPdfSelection>};
export type ToolProps={
  read:()=>ReadingData;
  revision?:string;rootKey?:string;
  prepare:()=>Promise<ProjectDocument>;saved:(doc:ProjectDocument)=>void;
  jump:(spot:Spot)=>Promise<boolean>;notice:(message:string)=>void;
  active?:string;file?:string;locked:boolean;
};
function capture(file?:string,active?:string):Context {
  const el=document.activeElement;
  const pdf=pickPdfSelection(document.body);
  if(pdf)return {text:pdf.quote.text,selection:pdf.quote.text,offset:0,pdf};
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
  const pendingPins=useRef<import("./components/MathShelf").ShelfAction[]>([]);
  const [shelf,tick]=useState(()=>{
    try{return sessionStorage.getItem("aw-shelf/"+props.rootKey)?1:0}catch{return 0}
  });
  const pin=useStableEvent((action:import("./components/MathShelf").ShelfAction)=>{
    pendingPins.current.push(action);tick(i=>i+1);
  });
  const add=useStableEvent((context?:Context)=>{
    if(context?.pdf){props.read().copyTex(true,context.pdf);return}
    const sel=getSelection();
    if(sel&&!sel.isCollapsed&&sel.anchorNode?.parentElement?.closest(".pdf-text-layer")){
      props.read().copyTex(true);return;
    }
    if(sel&&!sel.isCollapsed&&sel.anchorNode?.parentElement?.closest(".preview-dock")){
      const el=sel.anchorNode.parentElement.closest<HTMLElement>("[data-preview-paragraph]");
      pin({pin:{text:sel.toString(),title:"Rendered selection",id:el?.dataset.previewParagraph}});return;
    }
    pin({context:context??capture(props.file,props.active)});
  });
  useEffect(()=>{
    const handle=(e:Event)=>{
      const d=(e as CustomEvent<import("./components/MathShelf").ShelfAction>).detail;
      if(d?.pin)pin(d);else add(d?.context);
    };
    window.addEventListener("aw-pin",handle);
    return ()=>window.removeEventListener("aw-pin",handle);
  },[add,pin]);
  const [request,open]=useState<{tool:Tool;context:Context}>();
  const history=useRef<{back:Spot[];forward:Spot[]}>({back:[],forward:[]});
  useEffect(()=>{
    if(!props.revision)return;
    const key=props.rootKey??(()=>{const {doc}=props.read();return readingKey(doc.project.id,doc.project.mainFile)})();
    const style=document.createElement("style");
    let timer=0,sequence=0;
    const refresh=()=>{
      clearTimeout(timer);
      const current=++sequence;
      style.remove();
      try{if(!localStorage.getItem(flagKey(key)))return}catch{return}
      timer=window.setTimeout(async()=>{
        try{
          const [{baseline},{since}]=await Promise.all([recordFor(key),import("./manuscriptStudy")]);
          if(current!==sequence||!baseline)return;
          const {doc}=props.read();
          const ids=since(baseline,doc).flatMap(c=>c.now?[CSS.escape(c.now.id)]:[]);
          if(!ids.length)return;
          style.textContent=ids.map(id=>'p.source-chunks[data-paragraph-id="'+id+'"],[data-preview-paragraph="'+id+'"]').join(",")+"{box-shadow:inset 2px 0 color-mix(in srgb,var(--accent) 68%,transparent)}";
          document.head.append(style);
        }catch{/* Optional reading marks must not block editing. */}
      },1250);
    };
    const change=(e:Event)=>{if((e as CustomEvent).detail===key||(e as StorageEvent).key===flagKey(key))refresh()};
    refresh();
    window.addEventListener("aw-checkpoint",change);window.addEventListener("storage",change);
    return()=>{sequence++;clearTimeout(timer);style.remove();window.removeEventListener("aw-checkpoint",change);window.removeEventListener("storage",change)};
  },[props.revision,props.read,props.rootKey]);
  const show=useStableEvent((tool:Tool)=>{
    if(!request)open({tool,context:capture(props.file,props.active)});
  });
  const key=useStableEvent((event:KeyboardEvent)=>{
    if(!event.ctrlKey&&!event.metaKey&&!event.altKey&&event.key!=="F2"&&event.key!=="F12")return;
    if(event.defaultPrevented||event.isComposing||event.repeat||request)return;
    const target=event.target;
    if(target instanceof Element&&target.closest('dialog,.review-panel,select,input,textarea:not([aria-label="Plain LaTeX source"])'))return;
    const ctrl=event.ctrlKey||event.metaKey,k=event.key.toLowerCase();
    if(ctrl&&event.shiftKey&&!event.altKey&&k==="y"){event.preventDefault();event.stopPropagation();add();return}
    if(ctrl&&event.altKey&&k==="c"&&window.getSelection()?.anchorNode?.parentElement?.closest(".pdf-text-layer")){
      event.preventDefault();event.stopPropagation();props.read().copyTex();return;
    }
    if(event.altKey&&!ctrl&&target instanceof Element&&target.closest(".pdf-continuous-scroll"))return;
    if(event.altKey&&!ctrl&&["arrowleft","arrowright"].includes(k)&&!(target instanceof Element&&target.closest("textarea,[contenteditable=true]"))&&travel(k==="arrowright")){
      event.preventDefault();event.stopPropagation();return
    }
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
    const menu=(event:Event)=>show((event as CustomEvent).detail==="coverage"?"coverage":"palette");
    window.addEventListener("keydown",key,true);window.addEventListener("aw-source-tools",menu);
    return ()=>{window.removeEventListener("keydown",key,true);window.removeEventListener("aw-source-tools",menu)};
  },[key,show]);
  useEffect(()=>{
    let timer=0,seq=0,clear:(()=>void)|undefined;
    const hide=()=>{seq++;clearTimeout(timer);timer=0;clear?.();clear=undefined};
    const move=(e:PointerEvent)=>{
      if(!(e.ctrlKey||e.metaKey)){if(timer||clear)hide();return}
      const el=e.target as Element;
      if(el.closest(".aw-peek"))return;
      hide();
      const source=el.closest<HTMLElement>('textarea[aria-label="Plain LaTeX source"],p[data-paragraph-id]');
      if(!source||e.buttons||request)return;
      const n=seq;
      timer=window.setTimeout(async()=>{
        timer=0;
        const {peek}=await import("./referencePeek");
        if(seq!==n||!source.isConnected)return;
        clear=peek(source,e.clientX,e.clientY,props.read(),hide);
      },260);
    };
    const release=(e:KeyboardEvent)=>{if(["Control","Meta","Escape"].includes(e.key))hide()};
    window.addEventListener("pointermove",move,{passive:true});window.addEventListener("keyup",release);
    const click=(e:PointerEvent)=>{if(clear&&!(e.target as Element)?.closest(".aw-peek"))hide()};
    window.addEventListener("blur",hide);window.addEventListener("pointerdown",click);
    return()=>{hide();window.removeEventListener("pointermove",move);window.removeEventListener("keyup",release);window.removeEventListener("blur",hide);window.removeEventListener("pointerdown",click)};
  },[props.read,request]);
  if(!request&&!shelf)return null;
  return <>{shelf>0&&<Suspense fallback={null}><Shelf read={props.read} notice={props.notice} rootKey={props.rootKey} jump={props.jump} sequence={shelf} pending={pendingPins}/></Suspense>}
  {request&&<Suspense fallback={null}><Panel {...props} {...request} close={()=>{
    open(undefined);
    const field=request.context.raw;
    if(field)requestAnimationFrame(()=>{
      if(field.isConnected&&document.activeElement===document.body&&!document.querySelector("dialog[open]"))field.focus({preventScroll:true});
    });
  }} remember={spot=>{
    if(spot){history.current.back.push(spot);if(history.current.back.length>60)history.current.back.shift()}
    history.current.forward=[];
  }}/></Suspense>}</>
});
