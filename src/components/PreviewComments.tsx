import { createContext, useContext, useEffect, type RefObject } from "react";
import { commentMatch, compactText, pdfRanges, type PreviewComment } from "../previewComments";
import type { PreviewLocation } from "../types";

export const PreviewComments = createContext<{
  marks: PreviewComment[]; jump?: PreviewLocation; open?: (id: string) => void;
}>({marks: []});

// Each mounted page owns just its own ranges. Rendering, zooming and unloading
// one page never clears another page's highlights or the user's selection.
function markText(host: HTMLElement, marks: PreviewComment[], reading: boolean, open?: (id:string)=>void,
  jump?: { id: string; y: number; scale: number }, page=0) {
  const owned: Array<{name: string; range: Range; mark: PreviewComment}> = [];
  let activeFound = false, missed = false;
  if (typeof Highlight !== "undefined" && CSS.highlights) {
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const runs: Array<{node: Text; start: number}> = [];
    let text = "";
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (reading && node.parentElement?.closest(".katex-mathml,script,style")) continue;
      runs.push({node, start:text.length});
      text += node.data;
    }
    const offsets: number[] = [];
    const folded = compactText(text, offsets);
    const point = (at: number) => {
      let a = 0, b = runs.length;
      while (a+1 < b) {
        const mid = (a+b) >>> 1;
        if (runs[mid].start <= at) a = mid; else b = mid;
      }
      return runs[a];
    };
    const copy=host.closest(".revision-pane")?"earlier":host.closest(".compare-pane")&&!host.closest(".current-preview")?"comparison":"current";
    const locate=reading?undefined:pdfRanges(text,page,copy,folded,offsets);
    for (const mark of marks) {
      const exact=locate?.(mark);
      const standard = exact ? undefined : commentMatch(folded, mark, reading);
      // For a short selection without enough surrounding words, a deliberate
      // SyncTeX jump supplies a second check. Never guess between duplicates.
      const nearby = !exact && !standard && jump && mark.active && mark.id === jump.id &&
        mark.quote.length >= 3 && folded.indexOf(mark.quote) === folded.lastIndexOf(mark.quote);
      const match = standard ?? (nearby ? commentMatch(folded, mark, true) : undefined);
      let start:number,end:number;
      if(exact) ({start,end}=exact);
      else if(match){
        start=offsets[match.start];
        const last=offsets[match.end-1];
        end=last+(text.codePointAt(last)!>0xffff?2:1);
        if(mark.punctuation && (mark.typeset || match.end-match.start >= mark.quote.length) &&
            text.startsWith(mark.punctuation,end)) end+=mark.punctuation.length;
        if(!reading){
          const expected=mark.pdf?.copy===copy?mark.pdf.text:mark.printed;
          // Compact matching erases operators. Don't mark x-y for x+y.
          const ops=(s:string)=>s.replace(/−/g,"-").match(/[+<>=≤≥≠±×∈∑-]/g)?.join("");
          if(expected&&ops(expected)&&ops(text.slice(start,end))!==ops(expected))continue;
        }
      } else { missed=true; continue; }
      const firstRun = point(start), lastRun = point(end-1);
      const range = document.createRange();
      range.setStart(firstRun.node, start-firstRun.start);
      range.setEnd(lastRun.node, end-lastRun.start);
      if (nearby && jump) {
        const top = range.getBoundingClientRect().top-host.getBoundingClientRect().top;
        if (Math.abs(top/jump.scale-jump.y)>32) { missed=true; continue; }
      }
      const name = mark.active ? "aw-preview-active" : "aw-preview-comment";
      let group = CSS.highlights.get(name);
      if (!group) {
        group = new Highlight();
        group.priority = mark.active ? 3 : 1;
        CSS.highlights.set(name,group);
      }
      group.add(range);
      owned.push({name,range,mark});
      if (mark.active) activeFound = true;
    }
  } else missed = true;
  if (reading && missed) host.dataset.commentNearby = marks.some(m=>m.active) && !activeFound ? "active" : "open";
  let timer: ReturnType<typeof setTimeout>;
  function click(event: MouseEvent) {
    clearTimeout(timer);
    if ((reading && !event.altKey) || event.detail !== 1 || event.button !== 0 || event.shiftKey || event.defaultPrevented || event.ctrlKey || event.metaKey ||
      (event.target as Element).closest("a,button") || !window.getSelection()?.isCollapsed) return;
    // Hit testing only on deliberate clicks, never during panning or typing.
    const hit = owned.find(({range}) => Array.from(range.getClientRects()).some(r =>
      event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom));
    if (!hit) return;
    // A comment can overlap a comparison change. Leave the preference untouched.
    if (!reading) event.preventDefault();
    timer = setTimeout(()=>open?.(hit.mark.id), 350);
  }
  const cancel=()=>clearTimeout(timer);
  if (open && owned.length) {
    host.addEventListener("click", click, true);
    host.addEventListener("dblclick", cancel);
  }
  return { activeFound, clear() {
    clearTimeout(timer);
    host.removeEventListener("click", click, true);
    host.removeEventListener("dblclick", cancel);
    delete host.dataset.commentNearby;
    for (const {name,range} of owned) {
      const group = CSS.highlights.get(name);
      group?.delete(range);
      if (group?.size === 0) CSS.highlights.delete(name);
    }
  }};
}

export function ReadingComments({pane,layout}: {pane:RefObject<HTMLElement|null>; layout:unknown}) {
  const {marks,open} = useContext(PreviewComments);
  useEffect(()=>{
    const parent = pane.current;
    if (!parent || !marks.length) return;
    const groups = new Map<HTMLElement,PreviewComment[]>();
    for (const mark of marks) {
      const selector = mark.heading ? '[data-preview-heading="'+CSS.escape(mark.heading)+'"]'
        : '[data-preview-paragraph="'+CSS.escape(mark.paragraphId)+'"]';
      const host = parent.querySelector<HTMLElement>(selector);
      if (host) groups.set(host,[...(groups.get(host) ?? []),mark]);
    }
    const cleanup = [...groups].map(([host,items])=>{
      let highlight = markText(host,items,true,open), frame = 0;
      const observer = new MutationObserver(()=>{
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(()=>{ highlight.clear(); highlight = markText(host,items,true,open); });
      });
      observer.observe(host,{childList:true,characterData:true,subtree:true});
      return ()=>{ observer.disconnect(); cancelAnimationFrame(frame); highlight.clear(); };
    });
    return ()=>cleanup.forEach(fn=>fn());
  },[pane,marks,layout,open]);
  return null;
}

export function usePdfComments(container:RefObject<HTMLDivElement|null>, page:number, scale:number, ready:boolean) {
  const {marks,jump,open} = useContext(PreviewComments);
  useEffect(()=>{
    const host = container.current;
    if (!host || !ready || !marks.length) return;
    const highlight = markText(host,marks,false,open,
      jump?.page === page && jump.commentId && jump.y !== undefined ? {id:jump.commentId,y:jump.y,scale} : undefined,page);
    // A changed passage or an equation may have no text equivalent in this
    // build. Show its SyncTeX position in the margin only on an explicit jump.
    if (!highlight.activeFound && jump?.page === page && jump.y !== undefined &&
      marks.some(m=>m.active && m.id === jump.commentId)) {
      host.dataset.commentNearby = "active";
      host.style.setProperty("--comment-y",jump.y*scale+"px");
    }
    return ()=>{ highlight.clear(); host.style.removeProperty("--comment-y"); };
  },[container,marks,open,page,scale,ready,jump]);
}
