import type {PDFDocumentProxy} from "pdfjs-dist";

type Destination={page:number;y:number;x:number};
type Locate=(row:number)=>Promise<undefined|(()=>void)>;
export const changeReaders=new WeakMap<HTMLElement,Locate>();

// Only extract text on demand. Retain coordinates, never page canvases or text.
export function registerChanges(pane:HTMLElement,doc:PDFDocumentProxy,match:(text:string,withRows:boolean)=>number[][],jump:(dest:Destination)=>void){
 const hits=new Map<number,Destination>();
 let next=1,active=true;
 async function locate(row:number){
   while(active&&!hits.has(row)&&next<=doc.numPages){
     const page=await doc.getPage(next);
     const content=await page.getTextContent();
     if(!active)return;
     const viewport=page.getViewport({scale:1});
     let text="",pos=0;
     const runs=[];
     for(const item of content.items)if("str" in item&&item.str){
       runs.push({start:text.length,item});
       text+=item.str;
     }
     for(const [a,,id] of match(text,true)){
       if(hits.has(id))continue;
       while(runs[pos+1]?.start<=a)pos++;
       const {start,item}=runs[pos];
       const [x,y]=viewport.convertToViewportPoint(item.transform[4]+item.width*(a-start)/item.str.length,item.transform[5]);
       hits.set(id,{page:next,x,y});
     }
     next++;
   }
   const hit=hits.get(row);
   if(hit&&active)return ()=>{if(active)jump(hit)};
 }
 changeReaders.set(pane,locate);
 return ()=>{active=false;changeReaders.delete(pane)};
}
