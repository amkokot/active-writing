import {compactText} from "./previewComments.ts";
import {lineDiff} from "./lineDiff.ts";

export type ComparisonHit={page:string;point:number;fraction:number;source:string};

// Use the nearest PDF text run for clicks in the margins or between lines.
export function pdfHit(target:HTMLElement,x:number,y:number,source:string):ComparisonHit|undefined{
 const surface=target.closest(".pdf-page-surface"),scroll=surface?.closest(".pdf-continuous-scroll");
 if(!surface||!scroll)return;
 const fraction=(scroll.scrollTop+y-scroll.getBoundingClientRect().top)/Math.max(1,scroll.scrollHeight);
 let page="",point=0,distance=Infinity;
 const layer=surface.querySelector(".pdf-text-layer");
 if(layer){
   const walker=document.createTreeWalker(layer,NodeFilter.SHOW_TEXT);
   while(walker.nextNode()){
     const node=walker.currentNode as Text,r=node.parentElement!.getBoundingClientRect();
     const d=Math.hypot(Math.max(0,r.left-x,x-r.right),Math.max(0,r.top-y,y-r.bottom));
     if(d<distance){
       const caret=document.caretPositionFromPoint?.(x,y);
       point=page.length+(caret?.offsetNode===node?caret.offset:Math.round(node.length*Math.max(0,Math.min(1,(x-r.left)/Math.max(1,r.width)))));
       distance=d;
     }
     page+=node.data;
   }
 }
 return {page,point,fraction,source};
}

export function comparisonPosition(hit:ComparisonHit,current:string){
 const page=compactText(hit.page),point=compactText(hit.page.slice(0,hit.point)).length;
 function locate(source:string){
   const offsets:number[]=[],text=compactText(source,offsets);
   for(const width of [32,18,10]){
     if(page.length<width)continue;
     for(const delta of [0,-5,5,-12,12,-24,24,-48,48,-96,96,-180,180]){
       const start=Math.max(0,Math.min(page.length-width,point-width/2+delta));
       const token=page.slice(start,start+width),i=text.indexOf(token);
       if(i<0||text.indexOf(token,i+1)>=0)continue;
       return {offset:offsets[i+Math.max(0,Math.min(width-1,point-start))],exact:point>=start&&point<start+width};
     }
   }
 }
 const value=current.replace(/\r\n?/g,"\n");
 const now=locate(value);
 if(now?.exact||hit.source===value&&now)return now.offset;
 const old=locate(hit.source);
 if(!old)return now?.offset??Math.round(value.length*hit.fraction);
 const line=hit.source.slice(0,old.offset).split("\n").length-1;
 const {rows,b}=lineDiff(hit.source,value);
 const row=rows.findIndex(([l])=>l===line);
 const match=rows[row]?.[1]??rows.slice(row).find(([,r])=>r!==null)?.[1];
 if(match==null)return now?.offset??value.length;
 const column=old.offset-hit.source.lastIndexOf("\n",old.offset-1)-1;
 return b.slice(0,match).reduce((n,s)=>n+s.length+1,0)+Math.min(column,b[match].length);
}
