import { useContext,memo,useEffect, useRef, useState } from "react";
import { TextLayer, type PDFDocumentProxy } from "pdfjs-dist";
import type {pdfWorkQueue} from '../pdfViewport';
import {usePdfComments} from './PreviewComments';

import {PdfDifferences} from "../pdfDifferences";

/** Native, selectable text aligned with the same CSS-pixel viewport as the canvas. */
export const PdfTextLayer=memo(function PdfTextLayer({ document, pageNumber, scale, onSourcePosition, work }: {
  document: PDFDocumentProxy; pageNumber: number; scale: number;
  onSourcePosition?: (page: number, x: number, y: number) => void;
  work?: ReturnType<typeof pdfWorkQueue>;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  const [ready,setReady] = useState<{document:PDFDocumentProxy;pageNumber:number;scale:number}>();
  usePdfComments(containerRef,pageNumber,scale,ready?.document===document && ready.pageNumber===pageNumber && ready.scale===scale);
  const changes=useContext(PdfDifferences);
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
    const ranges:Range[]=[];
    let pos=0;
    for(const [a,b] of changes.match(text)){
      while(runs[pos+1]?.start<=a)pos++;
      const range=window.document.createRange();
      range.setStart(runs[pos].node,a-runs[pos].start);
      while(runs[pos+1]?.start<b)pos++;
      range.setEnd(runs[pos].node,b-runs[pos].start);
      group.add(range);ranges.push(range);
    }
    return ()=>{for(const r of ranges)group.delete(r);};
  },[changes,ready,document,pageNumber,scale]);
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
      if (rect) onSourcePosition?.(pageNumber, (event.clientX - rect.left) / scale, (event.clientY - rect.top) / scale);
    }} />
    {error && <small className="pdf-text-selection-error" role="status">Text selection unavailable on this page.</small>}
  </>;
});
