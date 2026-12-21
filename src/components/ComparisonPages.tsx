import {lazy,Suspense,useEffect,useRef,useState} from "react";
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
export function ComparisonPdf({title,request,cache,version=0,initialPage=1}:{title:string;request:Request;cache:Map<string,Promise<Pdf>>;version?:number;initialPage?:number}){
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
 if(error)return <div className="comparison-failure" role="alert"><BuildWarning message={error}/> PDF unavailable <button onClick={()=>retry(attempt+1)}>Retry</button></div>;
 if(!pdf)return <p role="status">Compiling PDF…</p>;
 return <Suspense fallback={<p>Loading pages…</p>}><Viewer comparisonWarning={pdf.recovered?<BuildWarning message="PDF compiled with LaTeX errors. Check the source before sharing."/>:undefined} comparisonTitle={title} key={pdf.url} initialPage={page.current} onPageChange={n=>{page.current=n}} continuous url={pdf.url}/></Suspense>;
}

// Store the relative offset at lock time, so realigning two editions survives
// the next gesture. Programmatic scroll events never drive a return scroll.
export function ComparisonPages({locked,children}:{locked:boolean;children:React.ReactNode}){
 const root=useRef<HTMLDivElement>(null);
 useEffect(()=>{
   const el=root.current;
   if(!locked||!el)return;
   let a:HTMLElement|undefined,b:HTMLElement|undefined,offset=0;
   const pending=new WeakMap<HTMLElement,number>();
   function bind(){
     const panes=el!.querySelectorAll<HTMLElement>(".pdf-continuous-scroll,.aw-diff");
     if(panes.length!==2||a===panes[0]&&b===panes[1])return;
     [a,b]=panes;
     offset=a.scrollTop/extent(a)-b.scrollTop/extent(b);
   }
   // PDFs travel together by page height even if one has extra pages.
   // A mixed LaTeX/PDF pair uses proportional document progress.
   const extent=(p:HTMLElement)=>{
     if(a?.classList.contains("pdf-continuous-scroll")&&b?.classList.contains("pdf-continuous-scroll")){
       const slot=p.querySelector<HTMLElement>(".pdf-page-slot");
       if(slot?.offsetHeight)return slot.offsetHeight+pdfPageGap;
     }
     return Math.max(1,p.scrollHeight-p.clientHeight);
   };
   function move(event:Event){
     const from=event.target as HTMLElement;
     if(!a||!b||from!==a&&from!==b)return;
     const prior=pending.get(from);pending.delete(from);
     if(prior!==undefined&&Math.abs(prior-from.scrollTop)<1)return;
     const to=from===a?b:a;
     const next=(from.scrollTop/extent(from)+(from===a?-offset:offset))*extent(to);
     if(Math.abs(to.scrollTop-next)<1)return;
     to.scrollTop=next;pending.set(to,to.scrollTop);
   }
   bind();
   const observer=new MutationObserver(bind);
   observer.observe(el,{childList:true,subtree:true});
   el.addEventListener("scroll",move,true);
   return ()=>{observer.disconnect();el.removeEventListener("scroll",move,true)};
 },[locked]);
 return <div className="aw-comparison-pages" ref={root}>{children}</div>
}
