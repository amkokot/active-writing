import {PhoneProjects} from "./PhoneProjects";
import { useEffect, useState } from "react";
export type PhoneView = "reading" | "pdf" | "source";
/** No polling, project copies or separate comment store. */
export function MobileWorkspaceBar({ view, notebook, disabled, onView, onNotebook, onComment, onReview, onMore, context, onContext, contextSize, onContextSize, onCompile, compiling, zoom, onZoom }: {
 view: PhoneView; notebook: boolean; disabled: boolean; onView:(view:PhoneView)=>void;
 context:boolean; onContext:()=>void; contextSize:number; onContextSize:(size:number)=>void;
 onCompile:()=>void; compiling:boolean; zoom:number; onZoom:(value:number)=>void;
 onNotebook:()=>void; onComment:()=>void; onReview:()=>void; onMore:()=>void;
}) {
 const [online,setOnline]=useState(()=>typeof navigator==='undefined'||navigator.onLine);
 useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[]);
 return <>
  <div className="phone-review-actions" aria-label="Review tools">
   {typeof location!=="undefined"&&new URLSearchParams(location.search).has("phoneWorkspace")&&<PhoneProjects/>}
   <button disabled={disabled} onClick={onComment}>Comment</button><button disabled={disabled} onClick={onReview}>Review</button><button onClick={onMore}>Tools</button>
   {!notebook&&view==="pdf"&&<button disabled={disabled||compiling} onClick={onCompile}>{compiling ? "Compiling…" : "Compile"}</button>}
   {!notebook&&view==="pdf"&&<span className="phone-preview-zoom"><button aria-label="Reduce PDF zoom" onClick={()=>onZoom(zoom/1.25)}>−</button><button aria-label="Fit PDF width" onClick={()=>onZoom(1)}>{Math.round(zoom*100)}%</button><button aria-label="Enlarge PDF zoom" onClick={()=>onZoom(zoom*1.25)}>+</button></span>}
   {!notebook&&view==="source"&&<button aria-pressed={context} onClick={onContext}>Context</button>}
   {context&&!notebook&&view==="source"&&<input className="phone-context-size" type="range" aria-label="Preview context height" min="20" max="55" value={contextSize} onChange={event=>onContextSize(Number(event.target.value))}/>}
   {!online&&<span role="status">Offline · server saves unavailable</span>}
  </div>
  <nav className="phone-workspace-tabs" aria-label="Phone workspace">
   {([["reading","Read"],["pdf","PDF"],["source","Source"]] as const).map(([value,label])=><button key={value} disabled={disabled} aria-pressed={!notebook&&view===value} onClick={()=>onView(value)}>{label}</button>)}
   <button disabled={disabled} aria-pressed={notebook} onClick={onNotebook}>Notebook</button>
  </nav>
 </>;
}
