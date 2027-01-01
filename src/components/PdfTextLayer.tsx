import { useContext,memo,useEffect, useRef, useState } from "react";
import { TextLayer, type PDFDocumentProxy } from "pdfjs-dist";
import type {pdfWorkQueue} from '../pdfViewport';
import {usePdfComments} from './PreviewComments';

import {PdfDifferences} from "../pdfDifferences";
import {useComparisonHighlights} from "./ComparisonHighlights";
import {preferenceAt,type Preference} from "../comparisonPreference";
import {usePreferenceClick} from "./Preference";

/** Native, selectable text aligned with the same CSS-pixel viewport as the canvas. */
export const PdfTextLayer=memo(function PdfTextLayer({ document, pageNumber, scale, onSourcePosition, work }: {
  document: PDFDocumentProxy; pageNumber: number; scale: number;
  onSourcePosition?: (page: number, x: number, y: number, run?:import("../pdfProseJump").PdfRun) => void;
  work?: ReturnType<typeof pdfWorkQueue>;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  const [ready,setReady] = useState<{document:PDFDocumentProxy;pageNumber:number;scale:number}>();
  usePdfComments(containerRef,pageNumber,scale,ready?.document===document && ready.pageNumber===pageNumber && ready.scale===scale);
  const differences=useContext(PdfDifferences);
  const changes=useComparisonHighlights()?differences:null;
  const {context,click,cancel}=usePreferenceClick();
  useEffect(()=>{
    const host=containerRef.current;
    if(!changes||!host||ready?.document!==document||ready.pageNumber!==pageNumber||ready.scale!==scale||typeof Highlight==="undefined"||!CSS.highlights)return;
    const walker=window.document.createTreeWalker(host,NodeFilter.SHOW_TEXT);
    const runs:{node:Text;start:number}[]=[];
    let text="";
    while(walker.nextNode()){
      const node=walker.currentNode as Text;
      if(node.length){runs.push({node,start:text.length});text+=node.data;}
    }
    const group=CSS.highlights.get(changes.name)??new Highlight();
    // Keep edits visible inside saved comments, below the active comment.
    group.priority=2;
    CSS.highlights.set(changes.name,group);
    const strongName=changes.name+"-preferred";
    const strong=CSS.highlights.get(strongName)??new Highlight();
    strong.priority=4;
    CSS.highlights.set(strongName,strong);
    const ranges:{range:Range;choice?:Preference}[]=[];
    let pos=0;
    const interactive=!!(context&&changes.diff&&changes.file);
    for(const [a,b,row,column] of changes.match(text,true,interactive)){
      while(runs[pos+1]?.start<=a)pos++;
      const range=window.document.createRange();
      range.setStart(runs[pos].node,a-runs[pos].start);
      while(runs[pos+1]?.start<b)pos++;
      range.setEnd(runs[pos].node,b-runs[pos].start);
      const choice=interactive?preferenceAt(changes.diff!,changes.name==="aw-added"?1:0,changes.file!,row,column):undefined;
      (choice&&context?.selected.has(choice.key)?strong:group).add(range);
      ranges.push({range,choice});
    }
    function choose(event:MouseEvent){
      cancel();
      if(event.detail!==1||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.defaultPrevented||
        !window.getSelection()?.isCollapsed)return;
      const hit=ranges.find(({range,choice})=>choice&&Array.from(range.getClientRects()).some(r=>
        event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom));
      if(hit?.choice)click(hit.choice);
    }
    if(interactive&&ranges.length){
      host.addEventListener("click",choose);
      host.addEventListener("dblclick",cancel);
    }
    return ()=>{host.removeEventListener("click",choose);host.removeEventListener("dblclick",cancel);for(const {range} of ranges){group.delete(range);strong.delete(range);}};
  },[changes,ready,document,pageNumber,scale,context]);
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false, layer: TextLayer | undefined;
    container.replaceChildren(); setError(false);
    const build = async () => { try {
      const page = await document.getPage(pageNumber);
      if (cancelled) return;
      const viewport = page.getViewport({ scale });
      container.style.setProperty("--total-scale-factor", String(viewport.scale * viewport.userUnit));
      layer = new TextLayer({ container, viewport, textContentSource: page.streamTextContent() });
      await layer.render();
      if (!cancelled) setReady({document,pageNumber,scale});
    } catch(reason) { if (!cancelled && (reason as {name?:string})?.name !== "AbortException") setError(true); } };
    // Text construction can be as expensive as the bitmap. Share its queue
    // rather than mounting several text layers in parallel after each scroll.
    const cancelStart=work ? work.paint(build,()=>-10) : (void build(),()=>{});
    return () => { cancelled = true; cancelStart(); layer?.cancel(); container.replaceChildren(); };
  }, [document, pageNumber, scale,work]);
  return <>
    <div className="pdf-text-layer" ref={containerRef} onDoubleClick={event => {
      const rect = event.currentTarget.closest(".pdf-page-surface")?.getBoundingClientRect();
      if (!rect) return;
      const caret=event.currentTarget.ownerDocument.caretPositionFromPoint?.(event.clientX,event.clientY);
      const run=caret?.offsetNode.nodeType===3 && event.currentTarget.contains(caret.offsetNode)
        ? {text:caret.offsetNode.textContent??"",offset:caret.offset}:undefined;
      onSourcePosition?.(pageNumber, (event.clientX - rect.left) / scale, (event.clientY - rect.top) / scale,run);
    }} />
    {error && <small className="pdf-text-selection-error" role="status">Text selection unavailable on this page.</small>}
  </>;
});
