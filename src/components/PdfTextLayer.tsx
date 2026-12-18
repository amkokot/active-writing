import { memo,useEffect, useRef, useState } from "react";
import { TextLayer, type PDFDocumentProxy } from "pdfjs-dist";
import type {pdfWorkQueue} from '../pdfViewport';
import {usePdfComments} from './PreviewComments';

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
