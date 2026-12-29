import {lazy,Suspense,useEffect,useMemo,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {pdfPageGap} from "../pdfViewport";
import {BuildWarning} from "./BuildWarning";
const Viewer=lazy(()=>import("./PdfViewer").then(m=>({default:m.PdfViewer})));
type Pdf={url:string;recovered:boolean;cached:boolean};
type Request={file:string;key:string;digest:string;projectId:string};
export function useComparisonCache(){
 const cache=useRef(new Map<string,Promise<Pdf>>());
 useEffect(()=>()=>{
   for(const p of cache.current.values())void p.then(v=>URL.revokeObjectURL(v.url),()=>{});
   cache.current.clear();
 },[]);
 return cache.current;
}
export async function fetchComparisonPdf(request:Request){
 const res=await fetch("/api/paperfocus/compare/pdf",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(request)});
 if(!res.ok)throw Error((await res.json()).error);
 return {url:URL.createObjectURL(await res.blob()),recovered:res.headers.get("X-Aw-Recovered")==="true",cached:res.headers.get("X-Aw-Cache")==="hit"};
}
export function ComparisonPdf({active:visible=true,darkPdf,controlsTarget,title,request,cache,version=0,initialPage=1}:{active?:boolean;darkPdf:boolean;controlsTarget?:HTMLElement|null;title:string;request:Request;cache:Map<string,Promise<Pdf>>;version?:number;initialPage?:number}){
 const body=JSON.stringify(request);
 const page=useRef(initialPage);
 const [pdf,setPdf]=useState<Pdf>(),[error,setError]=useState(""),[attempt,retry]=useState(0);
 useEffect(()=>{
   let active=true;
   setError("");
   let work=cache.get(body);
   if(!work){
     setPdf(undefined);
     work=fetchComparisonPdf(request);
     cache.set(body,work);
   }
   void work.then(v=>{if(active)setPdf(v)},e=>{cache.delete(body);if(active)setError(e.message)});
   return ()=>{active=false};
 },[body,cache,attempt,version]);
 // Seed a replacement PDF once. Replaying the live page on a toolbar
 // rerender would trigger navigate() and erase the intra-page offset.
 const startPage=useMemo(()=>page.current,[pdf?.url]);
 if(error)return <div className="comparison-failure" role="alert"><BuildWarning message={error}/> PDF unavailable <button onClick={()=>retry(attempt+1)}>Retry</button></div>;
 if(!pdf)return <p role="status">Compiling PDF…</p>;
 return <Suspense fallback={<p>Loading pages…</p>}><Viewer active={visible} darkDisplay={darkPdf} renderControls={controlsTarget?controls=>createPortal(controls,controlsTarget):undefined} comparisonWarning={pdf.recovered?<BuildWarning message="PDF compiled with LaTeX errors. Check the source before sharing."/>:undefined} comparisonTitle={title} key={pdf.url} initialPage={startPage} onPageChange={n=>{page.current=n}} continuous url={pdf.url}/></Suspense>;
}

// Mirror only movements from the driving pane. Keep fractional pixels across
// events and start a fresh baseline on handoff, zoom or explicit navigation.
export function ComparisonPages({locked,children}:{locked:boolean;children:React.ReactNode}){
 const root=useRef<HTMLDivElement>(null);
 useComparisonScroll(root,locked);
 return <div className="aw-comparison-pages" ref={root}>{children}</div>
}
export function useComparisonScroll(root:React.RefObject<HTMLDivElement|null>,locked:boolean,inline:boolean|"editor"=false){
 useEffect(()=>{
   const el=inline===true?root.current?.parentElement:root.current;
   if(!locked||!el)return;
   const editor=inline==="editor";
   const selector=editor?".editing-surface .manuscript-scroll,.editing-surface .plain-source-input textarea,.preview-dock .pdf-continuous-scroll,.preview-dock .preview-canvas":
     inline?".revision-pane .pdf-continuous-scroll,.revision-pane .aw-diff,.preview-dock .pdf-continuous-scroll,.preview-dock .preview-canvas":".pdf-continuous-scroll,.aw-diff";
   let panes:HTMLElement[]=[],tops:number[]=[],units:number[]=[],driver=-1,remainder=0;
   function measure(){
     const pdf=panes.every(p=>p.dataset.pageCount);
     return panes.map(p=>pdf?((p.querySelector<HTMLElement>(".pdf-page-stack")?.offsetHeight??0)+pdfPageGap)/Number(p.dataset.pageCount):Math.max(1,p.scrollHeight-p.clientHeight));
   }
   function reset(){
     panes=Array.from(el!.querySelectorAll<HTMLElement>(selector)).filter(p=>p.clientHeight>0);
     tops=panes.map(p=>p.scrollTop);
     units=measure();driver=-1;remainder=0;
   }
   function move(event:Event){
     const from=event.target as HTMLElement;
     if(!(from instanceof HTMLElement)||!from.matches(selector))return;
     if(panes.length!==2||!panes.includes(from)||!panes.every(p=>p.isConnected)){
       reset();
       if(panes.length!==2)return;
       if(inline)return;
       tops[panes.indexOf(from)]=0;
     }
     const i=panes.indexOf(from),j=1-i,to=panes[j];
     const delta=from.scrollTop-tops[i];
     if(!delta)return;
     const sizes=measure();
     if(sizes.some((s,k)=>s!==units[k])){reset();return;}
     if(editor&&(units[i]<=1||units[j]<=1)){reset();return;}
     if(driver!==i){driver=i;remainder=0;}
     tops[i]=from.scrollTop;
     const target=to.scrollTop+delta*units[j]/units[i]+remainder;
     to.scrollTop=target;
     tops[j]=to.scrollTop;
     remainder=Math.abs(target-tops[j])<1?target-tops[j]:0;
   }
   reset();
   // A compile can replace the scroller without firing a scroll event.
   // Rebase before the next gesture, never on every wheel tick.
   function prepare(){
     if(panes.length!==2||!panes.every(p=>p.isConnected))reset();
   }
   if(editor){
     el.addEventListener("wheel",prepare,{capture:true,passive:true});
     el.addEventListener("pointerdown",prepare,true);
     el.addEventListener("keydown",prepare,true);
   }
   el.addEventListener("scroll",move,true);
   el.addEventListener("compare-align",reset);
   return ()=>{
     el.removeEventListener("scroll",move,true);el.removeEventListener("compare-align",reset);
     el.removeEventListener("wheel",prepare,true);el.removeEventListener("pointerdown",prepare,true);el.removeEventListener("keydown",prepare,true);
   };
 },[locked,inline,root]);
}
