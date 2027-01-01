import { useMemo } from "react";
import {mathPreview} from "../mathPreview";
import "katex/dist/katex.min.css";
import { mathParts } from "../mathText";

export function ScientificText({ text,macros }: { text: string;macros?:Record<string,string> }) {
  const parts = useMemo(() => mathParts(text).map((part) => {
    if (!part.math) return part;
    const html=mathPreview(part.text,!!part.display,macros);
    return html?{...part,html}:{text:text.slice(part.start,part.end)};
  }), [text,macros]);
  return <div className="study-prose">{parts.map((part, index) => "html" in part
    ? <span key={index} className={part.display ? "study-math-display" : "study-math"} data-latex={`${part.display ? "$$" : "$"}${part.text}${part.display ? "$$" : "$"}`} dangerouslySetInnerHTML={{ __html: part.html! }} />
    : <span key={index}>{part.text}</span>)}</div>;
}
