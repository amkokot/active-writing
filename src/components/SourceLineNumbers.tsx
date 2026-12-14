import { useEffect, useRef, useState, type RefObject } from "react";
import { settledLayoutSchedule } from "../editorGeometry";
import { editableRangesAt } from "../editableText";
import { sourceLineStarts } from "../sourceLines";
import { textareaLineTops } from "../textareaViewport";

/** Outside contenteditable: numbers never become manuscript text or clipboard content. */
export function SourceLineNumbers({ target, text, start }: { target: RefObject<HTMLParagraphElement | HTMLTextAreaElement | null>; text: string; start?: number }) {
  const [rows, setRows] = useState<Array<{number: number; top: number}>>([]);
  const [scroll, setScroll] = useState(0);
  const latestText = useRef(text); latestText.current = text;
  const schedule = useRef<(() => void) | undefined>(undefined);
  useEffect(() => { schedule.current?.(); }, [text]);
  useEffect(() => {
    const root = target.current;
    if (!root || start === undefined) { setRows([]); return; }
    let frame = 0, visible = false;
    const pending = settledLayoutSchedule(() => {
      if (!visible) return;
      frame = requestAnimationFrame(() => {
        if (!visible) return;
        const text = latestText.current;
        const bounds = root.getBoundingClientRect(), scale = root.offsetWidth ? bounds.width / root.offsetWidth : 1;
        if (root instanceof HTMLTextAreaElement) {
          setRows(textareaLineTops(root).map((top, index) => ({ number: start + index, top }))); return;
        }
        const starts=sourceLineStarts(text),ranges=editableRangesAt(root,starts.map(offset=>Math.min(offset,Math.max(0,text.length-1))));
        const fallbackLine=parseFloat(getComputedStyle(root).lineHeight)||24,top=root.offsetTop;
        setRows(starts.map((_offset, index) => {
          const rect = ranges[index].getClientRects()[0];
          return {number: start + index, top: top + (rect ? (rect.top - bounds.top) / (scale || 1) : index * fallbackLine)};
        }));
      });
    });
    const measure = () => { if (visible) pending.request(); };
    schedule.current = measure;
    const observer = new ResizeObserver(measure), mutations = new MutationObserver(measure);
    const scrolled = () => setScroll(root instanceof HTMLTextAreaElement ? root.scrollTop : 0);
    root.addEventListener("scroll", scrolled); scrolled();
    const visibility = new IntersectionObserver(entries => {
      visible = entries.at(-1)?.isIntersecting ?? false;
      if (visible) measure();
      else { pending.cancel(); cancelAnimationFrame(frame); }
    });
    visibility.observe(root);
    // Caret/chunk data attributes change on every key; they don't alter line geometry.
    observer.observe(root); mutations.observe(root, {childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["class", "style"]}); measure();
    return () => { schedule.current = undefined; pending.cancel(); visibility.disconnect(); observer.disconnect(); mutations.disconnect(); root.removeEventListener("scroll", scrolled); cancelAnimationFrame(frame); };
  }, [target, start]);
  return <div className="source-line-numbers" aria-hidden="true">{rows.map(row => <span key={row.number} style={{top: row.top - scroll}}>{row.number}</span>)}</div>;
}
