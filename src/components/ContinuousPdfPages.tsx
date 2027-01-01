import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { safeLink } from "../references";
import { windowStateCache } from "../windowCache";
import type { parseReadingPosition, ReadingPosition } from "../readingPosition";
import { PdfNightFilter } from "./PdfNightFilter";
import { PdfTextLayer } from "./PdfTextLayer";
import { readingPaneVisible } from "../editorGeometry";
import { pdfRasterSize } from "../paneZoom";
import {initialPdfSizes,pdfPageLayout,pdfPageIndex,nearbyPdfPages,visiblePdfPages,retainedPdfPages,pdfWorkQueue,bindPdfScrollWork} from '../pdfViewport';
import {useStableEvent} from '../useStableEvent';
import {useContext} from "react";
import {PdfDifferences} from "../pdfDifferences";
import {registerChanges} from "../pdfChangeNavigation";
import {rememberLink,travel} from "../pdfReadingTools";

export type PdfScrollTo = (page: number, y?: number, x?: number) => void;
export const pdfPaintDocuments = new WeakMap<PDFDocumentProxy, Document>();
interface Props {
  retainBitmaps?:boolean;
  darkDisplay:boolean;
  document: PDFDocumentProxy; pages: number[]; scale: number; active: boolean;
  scrollRef: RefObject<HTMLDivElement | null>;
  navigator: RefObject<PdfScrollTo | undefined>;
  initialPage: number; recoveryKey: string; url: string;
  resume?: ReturnType<typeof parseReadingPosition>;
  onPage: (page: number) => void;
  onPosition?: (position: ReadingPosition) => void;
  pageIdentity?: (page: number) => Pick<ReadingPosition, "sectionId" | "sectionPage">;
  onDestination: (destination: string | unknown[]) => void;
  onSourcePosition?: (page: number, x: number, y: number, run?:import("../pdfProseJump").PdfRun) => void;
}

/** Stable page slots make every page scrollable; only nearby slots own canvases. */
export function ContinuousPdfPages(props: Props) {
  const { document, pages, scale, active, scrollRef, navigator } = props;
  const [sizes, setSizes] = useState<{ page: number; width: number; height: number }[]>([]);
  const [retained, setRetained] = useState<number[]>([]);
  const [readingPages,setReadingPages]=useState<Set<number>>(new Set());
  const [firstPaint,setFirstPaint]=useState(false);
  const visibleRef=useRef(new Set<number>());
  const painted=useStableEvent(()=>setFirstPaint(true));
  const work=useMemo(()=>pdfWorkQueue(),[document]);
  // Restoring the saved position produces scroll events before any pixels
  // exist. Only actual gestures should defer the first visible page.
  useEffect(()=>bindPdfScrollWork(window.document,event=>{
    if(firstPaint||event.type!=="scroll")work.pause();
  }),[work,firstPaint]);
  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set());
  const [error, setError] = useState("");
  const stackRef=useRef<HTMLDivElement>(null);
  const layout=useMemo(()=>pdfPageLayout(sizes,scale),[sizes,scale]);
  const live = useRef(props); live.current = props;
  const pending = useRef<{ page: number; y?: number; x?: number } | undefined>(undefined);
  const initialized = useRef(false);
  const anchor = useRef<{ page: number; y: number; x: number } | undefined>(undefined);
  const anchorScale=useRef(scale);
  const horizontal=useRef<{width:number;extent:number;left:number}|undefined>(undefined);
  const alignHorizontal=()=>{
    const pane=scrollRef.current;if(!pane||!active||!readingPaneVisible(pane))return;
    const width=pane.clientWidth,extent=pane.scrollWidth,old=horizontal.current;
    if(old&&(old.width!==width||old.extent!==extent)){
      const centered=Math.abs(old.left-(old.extent-old.width)/2)<3;
      const center=(old.left+old.width/2)/old.extent;
      pane.scrollLeft=Math.max(0,centered?(extent-width)/2:center*extent-width/2);
    }
    horizontal.current={width,extent,left:pane.scrollLeft};
  };
  useLayoutEffect(()=>{
    alignHorizontal();
    const pane=scrollRef.current;if(!pane)return;
    const observer=new ResizeObserver(alignHorizontal);observer.observe(pane);
    return()=>observer.disconnect();
  },[active,scale,sizes]);
  const position = () => {
    const pane = scrollRef.current; if (!active || !pane || !sizes.length || !readingPaneVisible(pane)) return;
    const origin=(stackRef.current?.getBoundingClientRect().top??0)-pane.getBoundingClientRect().top+pane.scrollTop;
    const offset=pane.scrollTop-origin,row=layout[pdfPageIndex(layout,offset+2)];
    return row?{page:row.page,index:pdfPageIndex(layout,offset+2),y:(offset-row.top)/scale,x:pane.scrollLeft/scale}:undefined;
  };
  // Capture before the old canvas is detached, including scrolls that
  // happened inside the normal 150 ms settling window.
  const captureBeforeReplace=useRef(()=>{});
  captureBeforeReplace.current=()=>{
    const at=position();
    if(at)props.onPosition?.({revision:props.url,page:at.page,top:at.y*scale,
      left:at.x*scale,scale,...props.pageIdentity?.(at.page)});
  };
  useLayoutEffect(()=>()=>captureBeforeReplace.current(),[]);
  const scrollTo: PdfScrollTo = (page, y = 0, x) => {
    const row=layout.find(p=>p.page===page),pane = scrollRef.current;
    if (!row || !stackRef.current || !pane || !active || !readingPaneVisible(pane)) { pending.current = { page, y, x }; return; }
    const offset = stackRef.current.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop+row.top;
    pane.scrollTop = Math.max(0, offset + y * scale);
    if (x !== undefined) pane.scrollLeft = Math.max(0, x * scale - pane.clientWidth / 2);
    live.current.onPage(page);
  };

  const captureSpot=useStableEvent((e:Event)=>{
    const here=position();if(here)(e as CustomEvent).detail.at={page:here.page,x:here.x,y:here.y};
  });
  const restoreSpot=useStableEvent((e:Event)=>{
    const {page,x,y}=(e as CustomEvent).detail;
    if(![page,x,y].every(Number.isFinite))return;
    scrollTo(page,y);
    if(scrollRef.current)scrollRef.current.scrollLeft=x*scale;
  });
  useEffect(()=>{
    const pane=scrollRef.current;if(!pane)return;
    const remember=(e:MouseEvent)=>{if((e.target as Element)?.closest(".pdf-link-layer button"))rememberLink(pane)};
    const move=(e:KeyboardEvent)=>{if(e.altKey&&["ArrowRight","ArrowLeft"].includes(e.key)&&travel(e.key==="ArrowRight",pane)){e.preventDefault();e.stopPropagation()}};
    pane.addEventListener("click",remember,true);pane.addEventListener("keydown",move);
    pane.addEventListener("aw-pdf-position",captureSpot);
    pane.addEventListener("aw-pdf-restore",restoreSpot);
    return()=>{pane.removeEventListener("click",remember,true);pane.removeEventListener("keydown",move);pane.removeEventListener("aw-pdf-position",captureSpot);pane.removeEventListener("aw-pdf-restore",restoreSpot)};
  },[scrollRef,captureSpot,restoreSpot]);
  const differences=useContext(PdfDifferences);
  const goToChange=useStableEvent(({page,x,y}:{page:number;x:number;y:number})=>{
    scrollTo(page,Math.max(0,y-(scrollRef.current?.clientHeight??0)*.25/scale),x);
  });
  useEffect(()=>{
    const pane=scrollRef.current;
    if(pane&&differences)return registerChanges(pane,document,differences.match,goToChange);
  },[document,differences,goToChange,scrollRef]);

  // Keep selected text mounted when its page scrolls outside the canvas overscan.
  useEffect(() => {
    if(!active)return;
    const update = () => {
      const selection = window.getSelection(), retained = new Set<number>();
      if (selection && !selection.isCollapsed) {
        for (const layer of scrollRef.current?.querySelectorAll<HTMLElement>(".pdf-text-layer") ?? []) {
          if (!layer.childNodes.length) continue;
          for (let i = 0; i < selection.rangeCount; i++) {
            if (selection.getRangeAt(i).intersectsNode(layer)) {
              retained.add(Number(layer.closest<HTMLElement>("[data-pdf-page]")?.dataset.pdfPage)); break;
            }
          }
        }
      }
      setSelectedPages(previous => previous.size === retained.size && [...previous].every(page => retained.has(page)) ? previous : retained);
    };
    setSelectedPages(new Set());
    window.document.addEventListener("selectionchange", update);
    return () => window.document.removeEventListener("selectionchange", update);
  }, [active, document, scrollRef]);

  useEffect(() => {
    let cancelled = false;
    setSizes([]); setError(""); initialized.current = false;setRetained([]);setFirstPaint(false);
    void (async () => {
      const result=await initialPdfSizes(pages,live.current.resume?.page??live.current.initialPage,async number=>(await document.getPage(number)).getViewport({scale:1}));
      if (!cancelled) setSizes(result);
    })().catch(reason => { if (!cancelled) setError(String(reason)); });
    return () => { cancelled = true; };
  }, [document, JSON.stringify(pages)]);

  useLayoutEffect(() => {
    navigator.current = scrollTo;
    if (!active || !sizes.length || !scrollRef.current || !readingPaneVisible(scrollRef.current)) return;
    if (!initialized.current) {
      initialized.current = true;
      const resume = live.current.resume;
      scrollTo(pending.current?.page ?? resume?.page ?? live.current.initialPage,
        pending.current?.y ?? (resume ? resume.top / (resume.scale ?? scale) : 0), pending.current?.x);
      if (resume && scrollRef.current) scrollRef.current.scrollLeft = resume.left * scale / (resume.scale ?? scale);
      pending.current = undefined;
    } else if (pending.current) {
      const target = pending.current; pending.current = undefined; scrollTo(target.page, target.y, target.x);
    } else if (anchor.current) {
      scrollTo(anchor.current.page, anchor.current.y);
      // Loading a page's natural size must not reset a live horizontal pan.
      // Only a zoom change needs conversion of the saved horizontal coordinate.
      alignHorizontal();
    }
    anchorScale.current=scale;
  }, [sizes, scale, active]);

  useEffect(() => {
    const pane = scrollRef.current; if (!active || !pane || !sizes.length) return;
    let frame=0,settled:ReturnType<typeof setTimeout>|undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = () => {
      clearTimeout(timer); const at = position() ?? anchor.current; if (!at || !active) return;
      try {
        const value = JSON.stringify({ revision: live.current.url, page: at.page, top: Math.max(0, at.y * scale), left: at.x * scale, scale, ...live.current.pageIdentity?.(at.page) });
        windowStateCache().writeSnapshot(live.current.recoveryKey, value, value);
      } catch { /* Reading position is optional, never an authority for drafts. */ }
    };
    let visibleKey='';
    const update = () => {
      const at = position(); if (!at) return;
      const row=layout[at.index];
      const next=nearbyPdfPages(layout,(row?.top??0)+at.y*scale,pane.clientHeight);
      const visible=visiblePdfPages(layout,(row?.top??0)+at.y*scale,pane.clientHeight);
      visibleRef.current=visible;
      visibleKey=[...visible].join(',');
      setReadingPages(previous=>previous.size===visible.size&&[...visible].every(p=>previous.has(p))?previous:visible);
      setRetained(previous=>{const value=retainedPdfPages(previous,next,layout,scale,window.devicePixelRatio||1);return value.length===previous.length&&value.every((p,i)=>p===previous[i])?previous:value;});
      anchor.current = at;
      if (anchor.current) {
        live.current.onPage(anchor.current.page);
        live.current.onPosition?.({ revision: live.current.url, page: anchor.current.page,
          top: anchor.current.y * scale, left: anchor.current.x * scale, scale, ...live.current.pageIdentity?.(anchor.current.page) });
      }
      clearTimeout(timer); timer = setTimeout(save, 300);
    };
    const scrolled = () => {
      const h=horizontal.current;
      // Resize-induced scroll events must not replace the old reading center.
      if(h&&h.width===pane.clientWidth&&h.extent===pane.scrollWidth)h.left=pane.scrollLeft;
      // Keep visible slots populated while moving. Waiting for total wheel
      // silence leaves a fling showing an empty stack for several seconds.
      clearTimeout(settled);settled=setTimeout(update,150);
      if(anchor.current)anchor.current.x=pane.scrollLeft/scale;
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;const at=position();if(at){anchor.current=at;const row=layout[at.index],next=visiblePdfPages(layout,(row?.top??0)+at.y*scale,pane.clientHeight);if([...next].join(',')!==visibleKey)update();}});
    };
    const visibility = () => { if (window.document.visibilityState === "hidden") save(); };
    pane.addEventListener("scroll", scrolled, { passive: true }); window.addEventListener("pagehide", save); window.document.addEventListener("visibilitychange", visibility);
    update();
    pane.closest(".editor-stage")?.dispatchEvent(new Event("compare-align"));
    return () => { save();cancelAnimationFrame(frame);clearTimeout(settled); pane.removeEventListener("scroll", scrolled); window.removeEventListener("pagehide", save); window.document.removeEventListener("visibilitychange", visibility); clearTimeout(timer); };
  }, [sizes, scale, active]);

  const naturalSize=useStableEvent((page:number,width:number,height:number)=>setSizes(old=>{const current=old.find(s=>s.page===page);return !current||current.width===width&&current.height===height?old:old.map(s=>s.page===page?{page,width,height}:s);}));
  const destination=useStableEvent(props.onDestination),sourcePosition=useStableEvent((page:number,x:number,y:number,run?:import("../pdfProseJump").PdfRun)=>live.current.onSourcePosition?.(page,x,y,run));
  // The first visible bitmap must not wait for an offscreen page or text layer.
  const mounted=new Set([...(firstPaint?retained:readingPages),...selectedPages]);
  const priority=useStableEvent((page:number)=>visibleRef.current.has(page)?10:0);
  return <div className="pdf-canvas-scroll pdf-continuous-scroll" data-page-count={pages.length} ref={scrollRef} tabIndex={0} aria-label="PDF preview · continuous pages · Ctrl/⌘ scroll to zoom">
    {error ? <p role="alert">Unable to lay out PDF pages: {error}</p> : !sizes.length ? <p>Preparing PDF pages…</p> :
      <div className="pdf-page-stack pdf-virtual-stack" ref={stackRef} style={{height:layout.at(-1)?.bottom??0,width:Math.max(...sizes.map(s=>s.width*scale))}}>{layout.filter(size=>mounted.has(size.page)).map(size => <div key={size.page} data-pdf-page={size.page} className="pdf-page-surface pdf-page-slot"
        style={{ top:size.top,width: size.width * scale, height: size.height * scale }} aria-label={`PDF page ${size.page}`}>
        {(active||props.retainBitmaps) && <ContinuousPdfCanvas darkDisplay={props.darkDisplay} document={document} pageNumber={size.page} scale={scale} work={work} priority={priority} onPaint={painted} textEnabled={readingPages.has(size.page)||selectedPages.has(size.page)}
          onNaturalSize={naturalSize} onDestination={destination} onSourcePosition={sourcePosition} />}
      </div>)}</div>}
  </div>;
}

const ContinuousPdfCanvas=memo(function ContinuousPdfCanvas({ darkDisplay, document, pageNumber, scale, onDestination, onSourcePosition,work,onNaturalSize,textEnabled,priority,onPaint }: Pick<Props, "darkDisplay" | "document" | "scale" | "onDestination" | "onSourcePosition"> & { pageNumber: number;textEnabled:boolean;work:ReturnType<typeof pdfWorkQueue>;onNaturalSize:(page:number,width:number,height:number)=>void;priority:(page:number)=>number;onPaint:()=>void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [links, setLinks] = useState<{ id: string; url?: string; dest?: string | unknown[]; left: number; top: number; width: number; height: number }[]>([]);
  const [error, setError] = useState("");
  const render=useRef<RenderTask|undefined>(undefined);
  const paintedSize=useRef<{document:PDFDocumentProxy;page:number;width:number;height:number}|undefined>(undefined);
  const [textReady,setTextReady]=useState(false);
  useEffect(() => {
    let cancelled = false, task: RenderTask | undefined;
    let cancelText:(()=>void)|undefined;
    setLinks([]); setError(""); setTextReady(false);
    // Briefly defer new work so a trackpad fling does not paint every page it
    // passes. Existing completed canvases keep scrolling immediately.
    const cancelStart=work.paint(async () => { try {
      const page = await document.getPage(pageNumber);
      if (cancelled || !canvasRef.current) return;
      const natural=page.getViewport({scale:1});onNaturalSize(pageNumber,natural.width,natural.height);
      await render.current?.promise.catch(()=>{});
      if(cancelled||!canvasRef.current)return;
      const viewport = page.getViewport({ scale }), surface = canvasRef.current;
      const canvas = pdfPaintDocuments.get(document)?.createElement("canvas") ?? surface;
      const context = canvas.getContext("2d");
      if (!context) return;
      const raster = pdfRasterSize(viewport.width, viewport.height, window.devicePixelRatio || 1), outputScale = raster.scale;
      const prior=paintedSize.current;
      // Reuse the sharper full-width pixels when the editor opens. Links
      // and selectable text still need coordinates at the new scale.
      if(!(prior?.document===document && prior.page===pageNumber && prior.width>=raster.width &&
          prior.height>=raster.height && surface.width===prior.width && surface.height===prior.height)){
      paintedSize.current=undefined;
      canvas.width = raster.width; canvas.height = raster.height;
      // The slot scales the existing bitmap immediately during a pinch.
      // Only replace the pixels when the new render has finished.
      task = page.render({ canvas, canvasContext: context, viewport, transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0] });
      // PDF.js yields canvas chunks via requestAnimationFrame. Throttle page
      // starts only. A second gesture delay on every chunk stalls the one
      // active page and blocks all newly visible pages behind it.
      render.current=task;
      await task.promise;
      if (cancelled) return;
      if (canvas !== surface) {
        surface.width = canvas.width; surface.height = canvas.height;
        surface.getContext("2d")?.drawImage(canvas, 0, 0);
        canvas.width = canvas.height = 0;
      }
      paintedSize.current={document,page:pageNumber,width:surface.width,height:surface.height};
      }
      onPaint();
      cancelText=work.schedule(()=>{if(!cancelled)setTextReady(true);});
      // Link lookup must not occupy the serial page-paint slot.
      void page.getAnnotations().then(annotations=>{
      if (cancelled) return;
      setLinks(annotations.filter(item => item.subtype === "Link" && (safeLink(item.url) || item.dest)).map(item => {
        const a = viewport.convertToViewportPoint(item.rect[0], item.rect[1]), b = viewport.convertToViewportPoint(item.rect[2], item.rect[3]);
        return { id: item.id, url: safeLink(item.url), dest: item.dest, left: Math.min(a[0], b[0]), top: Math.min(a[1], b[1]), width: Math.abs(b[0] - a[0]), height: Math.abs(b[1] - a[1]) };
      }));
      }).catch(()=>{/* The painted page and text remain usable without links. */});
    } catch(reason) { if (!cancelled && (reason as {name?:string})?.name !== "RenderingCancelledException") {setError(String(reason));onPaint();} } },()=>priority(pageNumber));
    return () => { cancelled = true;cancelStart();cancelText?.();task?.cancel(); };
  }, [document, pageNumber, scale,work,onNaturalSize,priority,onPaint]);
  useEffect(()=>{const canvas=canvasRef.current;return()=>{const task=render.current;task?.cancel();if(canvas){canvas.width=0;canvas.height=0;}void task?.promise.catch(()=>{}).then(()=>document.getPage(pageNumber)).then(page=>page.cleanup()).catch(()=>{});};},[document,pageNumber]);
  return <>
    {error && <p role="alert">Page {pageNumber}: {error}</p>}
    <canvas ref={canvasRef} style={{width:"100%",height:"100%"}} aria-label={`Rendered PDF page ${pageNumber}`}
      onDoubleClick={event => { const rect = event.currentTarget.getBoundingClientRect(); onSourcePosition?.(pageNumber, (event.clientX - rect.left) / scale, (event.clientY - rect.top) / scale); }} />
    <PdfNightFilter darkDisplay={darkDisplay} canvas={canvasRef} document={document} pageNumber={pageNumber} inspect={textReady&&textEnabled}/>
    {textReady&&textEnabled&&<PdfTextLayer document={document} pageNumber={pageNumber} scale={scale} onSourcePosition={onSourcePosition} work={work} />}
    <div className="pdf-link-layer">{links.map(link => link.url
      ? <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer" style={link} aria-label={`PDF external link on page ${pageNumber}: ${link.url}`} />
      : <button key={link.id} style={link} title="Jump to referenced location" aria-label={`PDF reference on page ${pageNumber}`} onClick={() => onDestination(link.dest!)} />)}</div>
  </>;
});
