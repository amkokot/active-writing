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
  const layer=range.startContainer.parentElement?.closest<HTMLElement>(".pdf-text-layer");
  if(!layer||!root.contains(layer)||!layer.contains(range.endContainer))return;
  const surface=layer.closest<HTMLElement>("[data-pdf-page]");
  const text=selection.toString().trim();
  if(!surface||!text)return;
  const rects=Array.from(range.getClientRects()).filter(r=>r.width&&r.height);
  if(!rects.length)return;
  const first=rects[0],box=surface.getBoundingClientRect();
  const scale=parseFloat(layer.style.getPropertyValue("--total-scale-factor"))||1;
  const context=document.createRange();
  context.selectNodeContents(layer);context.setEnd(range.startContainer,range.startOffset);
  const prefix=context.toString(),before=prefix.slice(-110);
  const raw=range.toString(),start=prefix.length+raw.length-raw.trimStart().length;
  const anchor={key:pageKey(layer.textContent??""),start,end:start+raw.trim().length};
  context.selectNodeContents(layer);context.setStart(range.endContainer,range.endOffset);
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
