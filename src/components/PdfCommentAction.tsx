import {useEffect,type RefObject} from "react";
import {isNewCommentShortcut} from "../commentKeyboard";
import {useStableEvent} from "../useStableEvent";
import {pageKey} from "../previewComments";
import type {PdfQuote} from "../pdfComment";

type Picked={quote:PdfQuote;surface:HTMLElement};
export function pickPdfSelection(root:HTMLElement):Picked|undefined{
  const selection=window.getSelection();
  if(!selection||selection.isCollapsed||!selection.rangeCount)return;
  const range=selection.getRangeAt(0);
  const layerOf=(n:Node)=>(n instanceof Element?n:n.parentElement)?.closest<HTMLElement>(".pdf-text-layer");
  const layer=layerOf(range.startContainer),last=layerOf(range.endContainer);
  if(!layer||!last||!root.contains(layer)||!root.contains(last))return;
  const surface=layer.closest<HTMLElement>("[data-pdf-page]");
  const stack=layer.closest(".pdf-page-stack");
  if(layer!==last&&(!stack||last.closest(".pdf-page-stack")!==stack))return;
  const layers=layer===last?[layer]:Array.from(stack!.querySelectorAll<HTMLElement>(".pdf-text-layer")).filter(l=>range.intersectsNode(l));
  const parts=layers.map((l,i)=>{
    const piece=document.createRange();
    piece.selectNodeContents(l);
    if(l===layer)piece.setStart(range.startContainer,range.startOffset);
    if(l===last)piece.setEnd(range.endContainer,range.endOffset);
    const raw=piece.toString();
    const start=(i===0?(()=>{const r=document.createRange();r.selectNodeContents(l);r.setEnd(range.startContainer,range.startOffset);return r.toString().length})():0)+raw.length-raw.trimStart().length;
    return {page:Number(l.closest<HTMLElement>("[data-pdf-page]")?.dataset.pdfPage),key:pageKey(l.textContent??""),start,end:start+raw.trim().length,text:raw.trim()};
  });
  if(parts.some((p,i)=>!p.text||p.page!==parts[0].page+i))return;
  const text=layer===last?selection.toString().trim():parts.map(p=>p.text).join(" ");
  if(!surface||!text)return;
  const rects=Array.from(range.getClientRects()).filter(r=>r.width&&r.height);
  if(!rects.length)return;
  const first=rects[0],box=surface.getBoundingClientRect();
  const scale=parseFloat(layer.style.getPropertyValue("--total-scale-factor"))||1;
  const context=document.createRange();
  context.selectNodeContents(layer);context.setEnd(range.startContainer,range.startOffset);
  const prefix=context.toString(),before=prefix.slice(-110);
  const {key,start,end}=parts[0];
  const anchor={key,start,end,parts:parts.length>1?parts:undefined};
  context.selectNodeContents(last);context.setStart(range.endContainer,range.endOffset);
  const after=context.toString().slice(0,110);
  return {surface,
    quote:{anchor,text,before,after,page:Number(surface.dataset.pdfPage),
      copy:surface.closest(".revision-pane")?"earlier":surface.closest(".compare-pane")&&!surface.closest(".current-preview")?"comparison":"current",
      x:(first.left-box.left+Math.min(3,first.width/2))/scale,y:(first.top-box.top+first.height/2)/scale}};
}

export function PdfCommentAction({root,onComment}:{root:RefObject<HTMLElement|null>;onComment:(quote:PdfQuote,surface:HTMLElement)=>void}){
  const start=useStableEvent(onComment);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(!root.current||!isNewCommentShortcut(e)||e.defaultPrevented)return;
      if(e.target instanceof Element&&e.target.closest("input,textarea,[contenteditable=true]"))return;
      const selection=pickPdfSelection(root.current);
      if(!selection)return;
      e.preventDefault();
      e.stopPropagation();
      start(selection.quote,selection.surface);
    };
    window.addEventListener("keydown",key,true);
    return ()=>window.removeEventListener("keydown",key,true);
  },[root,start]);
  return null;
}
