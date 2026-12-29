import {passageWords,type lineDiff} from "./lineDiff.ts";
import {comparisonText} from "./comparisonMath.ts";
import {createContext} from "react";
export const PdfDifferences=createContext<{name:string;match:(page:string,withRows?:boolean,columns?:boolean)=>number[][];diff?:ReturnType<typeof lineDiff>;file?:string}|null>(null);

// Match unique surrounding prose across PDF spans, ligatures and line breaks.
// Common phrases get a longer context before any occurrence is highlighted.
export function differenceIndex(diff:ReturnType<typeof lineDiff>){
 const sides=[0,1].map(()=>({text:"",changed:[] as Array<{start:number;end:number;row:number;math:boolean;column:number}>}));
 const words=passageWords(diff,true);
 const stacked=[new Map<number,number>(),new Map<number,number>()];
 for(const [k,side] of sides.entries()){
   for(const [i,word] of words[k].entries()){
     const previous=words[k][i-1];
     if(previous?.script==="_"&&word.script==="^"&&previous.row===word.row&&
        comparisonText(previous.value).length===1&&comparisonText(word.value).length===1){
       stacked[k].set(side.text.length-1,side.text.length);
     }
     const start=side.text.length;
     side.text+=comparisonText(word.value);
     if(word.changed){
       const token={start,end:side.text.length,row:word.row,math:word.math,column:word.start};
       for(let p=start;p<token.end;p++)side.changed[p]=token;
     }
   }
 }
 return sides.map(({text,changed},k)=>{
   function index(width:number,mathOnly:boolean){
   const windows=new Map<string,number>();
   let last=-1;
   for(let p=0;p<changed.length;p++)if(changed[p]&&(!mathOnly||changed[p].math)){
     for(let q=Math.max(last+1,p-width+1);q<=p&&q+width<=text.length;q++){
       windows.set(text.slice(q,q+width),-2);
       last=q;
     }
   }
   if(!windows.size)return windows;
   for(let p=0;p+width<=text.length;p++){
     const key=text.slice(p,p+width);
     const prev=windows.get(key);
     if(prev!==undefined)windows.set(key,prev===-2?p:-1);
   }
   return windows;
   }
   // Short formula fragments often sit next to generated labels or stacked
   // fractions. Accept a shorter anchor only once in both source and page.
   const indices=[14,7,4,...(text.length===3?[3]:[])].map(width=>({width,windows:index(width,width<14)})).filter(v=>v.windows.size);
   // PDF.js often emits the superscript before the subscript. Keep an
   // alternate location for a simple pair, without changing the TeX diff.
   const alternatives=new Map<string,{at:number;position:number}|null>();
   for(const [sub,sup] of stacked[k]){
     if(!changed[sub]&&!changed[sup])continue;
     const start=Math.max(0,sub-2),end=Math.min(text.length,sup+3);
     const key=text.slice(start,sub)+text[sup]+text[sub]+text.slice(sup+1,end);
     if(key.length<4||alternatives.has(key)){alternatives.set(key,null);continue;}
     alternatives.set(key,{at:sub,position:sub-start});
   }
   const widths=new Set([...alternatives.keys()].map(key=>key.length));
   for(const width of widths)for(let i=0;i+width<=text.length;i++){
     const key=text.slice(i,i+width);
     if(alternatives.has(key))alternatives.delete(key);
   }
   const rows=new Set<number>();
   for(const token of changed)if(token)rows.add(token.row);
   return Object.assign((page:string,withRows=false,columns=false)=>{
     if(!indices.length&&!alternatives.size)return [];
     const offsets:number[]=[],flat=comparisonText(page,offsets),paint=new Uint32Array(flat.length);
     const located=new Set<number>();
     for(const {width,windows} of indices){
     const seen=new Map<number,number>();
     for(let p=0;p+width<=flat.length;p++){
       const start=windows.get(flat.slice(p,p+width));
       if(start!==undefined&&start>=0)seen.set(start,seen.has(start)?-1:p);
     }
     for(const [start,p] of seen){
       if(p<0)continue;

       for(let n=0;n<width;n++){
         const token=changed[start+n];
         if(!token||located.has(token.start)||paint[p+n]||width<14&&!token.math)continue;
         const from=p+token.start-start,to=p+token.end-start;
         if(from>=0&&to<=flat.length&&flat.slice(from,to)===text.slice(token.start,token.end)){
           paint.fill((columns?token.start:token.row)+1,from,to);
           located.add(token.start);
         }
       }
     }
     }
     const swapped=new Map<string,number>();
     for(const width of widths)for(let i=0;i+width<=flat.length;i++){
       const key=flat.slice(i,i+width);
       if(alternatives.get(key))swapped.set(key,swapped.has(key)?-1:i);
     }
     for(const [key,hit] of swapped){
       const pair=alternatives.get(key);
       if(!pair)continue;
       if(hit<0)continue;
       for(const j of [0,1]){
         const token=changed[pair.at+j];
         if(token&&!located.has(token.start))paint[hit+pair.position+1-j]=(columns?token.start:token.row)+1;
       }
     }
     const spans:number[][]=[];
     for(let i=0;i<paint.length;i++)if(paint[i]){
       const start=offsets[i];
       while(paint[i+1]===paint[i]&&offsets[i+1]-offsets[i]<5)i++;
       spans.push([start,offsets[i]+(page.codePointAt(offsets[i])!>65535?2:1)]);
       if(columns){
         const token=changed[paint[i]-1];
         spans.at(-1)!.push(token.row,token.column);
       }else if(withRows)spans.at(-1)!.push(paint[i]-1);
     }
     return spans;
   },{rows});
 });
}
