import {align,type lineDiff} from "./lineDiff.ts";
import {compactText} from "./previewComments.ts";
import {createContext} from "react";
export const PdfDifferences=createContext<{name:string;match:(page:string)=>number[][]}|null>(null);

// Match unique surrounding prose across PDF spans, ligatures and line breaks.
// Common phrases get a longer context before any occurrence is highlighted.
export function differenceIndex(diff:ReturnType<typeof lineDiff>){
 const sides=[0,1].map(()=>({text:"",changed:[] as Array<{start:number;end:number}>}));
 const tokens=(s:string)=>s.replace(/(?<!\\)%.*/g,"").replace(/\\(?:begin|end|label|ref|cite|documentclass|usepackage)(?:\[[^\]]*\])?\{[^}]*\}|\\[A-Za-z]+/g," ").match(/[\p{L}\p{N}\p{M}]+/gu)??[];
 for(const [i,j] of diff.rows){
   const l=i===null?"":diff.a[i],r=j===null?"":diff.b[j];
   if(l===r){
     const text=compactText(tokens(l).join(""));
     for(const side of sides)side.text+=text;
     continue;
   }
   const a=tokens(l),b=tokens(r);
   for(const [x,y] of align(a,b)){
     for(const k of [0,1]){
       const word=k===0?(x===null?"":a[x]):(y===null?"":b[y]);
       const side=sides[k],start=side.text.length;
       side.text+=compactText(word);
       if(x===null||y===null){
         const token={start,end:side.text.length};
         for(let p=start;p<token.end;p++)side.changed[p]=token;
       }
     }
   }
 }
 return sides.map(({text,changed})=>{
   const width=14,windows=new Map<string,number>();
   let last=-1;
   for(let p=0;p<changed.length;p++)if(changed[p]){
     for(let q=Math.max(last+1,p-width+1);q<=p&&q+width<=text.length;q++){
       windows.set(text.slice(q,q+width),-2);
       last=q;
     }
   }
   for(let p=0;p+width<=text.length;p++){
     const key=text.slice(p,p+width);
     const prev=windows.get(key);
     if(prev!==undefined)windows.set(key,prev===-2?p:-1);
   }
   return (page:string)=>{
     const offsets:number[]=[],flat=compactText(page,offsets),paint=new Uint8Array(flat.length);
     for(let p=0;p+width<=flat.length;p++){
       const start=windows.get(flat.slice(p,p+width));
       if(start===undefined||start<0)continue;
       for(let n=0;n<width;n++){
         const token=changed[start+n];
         if(!token||paint[p+n])continue;
         const from=p+token.start-start,to=p+token.end-start;
         if(from>=0&&to<=flat.length&&flat.slice(from,to)===text.slice(token.start,token.end))paint.fill(1,from,to);
       }
     }
     const spans:number[][]=[];
     for(let i=0;i<paint.length;i++)if(paint[i]){
       const start=offsets[i];
       while(paint[i+1]&&offsets[i+1]-offsets[i]<5)i++;
       spans.push([start,offsets[i]+(page.codePointAt(offsets[i])!>65535?2:1)]);
     }
     return spans;
   };
 });
}
