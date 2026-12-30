import {compactText,type GlyphAnchor} from "./previewComments.ts";
import {makeReviewComment} from "./review.ts";
import type {ProjectDocument,TaskSourceSnapshot} from "./types.ts";

type Origin=NonNullable<TaskSourceSnapshot["pdfSelection"]>;
export type PdfQuote=Omit<Origin,"approximate">&{anchor?:GlyphAnchor;before:string;after:string;x:number;y:number};
export type PdfHint={paragraphId:string;paragraphOffset?:number;approximate?:boolean};

// Keep offsets into the original TeX. Never use PDF character offsets as
// source offsets, even for apparently identical text (ligatures, wrapping).
export function pdfComment(doc:ProjectDocument,edits:Record<string,string>,q:PdfQuote,hint?:PdfHint){
  if(!q.text.trim()||q.text.length>12000)throw Error("Select a shorter passage within one paragraph.");
  const needle=compactText(q.text),before=compactText(q.before).slice(-40),after=compactText(q.after).slice(0,40);
  type Match={p:ProjectDocument["paragraphs"][number];start:number;end:number;score:number;approximate:boolean};
  let best:Match|undefined,tied=false;
  function offer(m:Match){
    if(!best||m.score>best.score){best=m;tied=false}
    else if(m.score===best.score)tied=true;
  }
  for(const p of doc.paragraphs){
    const raw=edits[p.id]??p.text;
    if(!raw.trim())continue;
    const hinted=hint?.paragraphId===p.id;
    const offsets:number[]=[];
    const text=compactText(raw.replace(/\\(?:label|index|begin|end)\s*\{[^{}]*\}|\\[a-zA-Z@]+\*?/g,m=>" ".repeat(m.length)),offsets);
    if(needle)for(let i=text.indexOf(needle);i>=0;i=text.indexOf(needle,i+1)){
      let left=0,right=0;
      while(left<before.length&&before.at(-1-left)===text[i-1-left])left++;
      while(right<after.length&&after[right]===text[i+needle.length+right])right++;
      let start=offsets[i],last=offsets[i+needle.length-1];
      let end=last+(raw.codePointAt(last)!>65535?2:1);
      const prefix=q.text.search(/[\p{L}\p{N}]/u);
      if(prefix>=0&&start>=prefix&&raw.startsWith(q.text,start-prefix)){
        start-=prefix;
        end=start+q.text.length;
      }
      const context=left+right;
      if(needle.length<5&&context<4&&!hinted)continue;
      const exact=raw.slice(start,end)===q.text;
      offer({p,start,end,score:100+context+(hinted?8:0)+(exact?2:0),approximate:!exact||!!hint?.approximate||q.copy==="comparison"});
    }
    // Changed wording, formulas and generated references may not survive
    // typesetting. Require two surrounding fragments in the same paragraph.
    if(before.length>=8&&after.length>=8){
      const a=before.slice(-20),b=after.slice(0,12);
      for(let i=text.indexOf(a);i>=0;i=text.indexOf(a,i+1)){
        const from=i+a.length,j=text.indexOf(b,from);
        if(j<from||j-from>needle.length+120||text.slice(from,j)===needle)continue;
        const next=text.indexOf(a,from);
        if(next>=0&&next<j)continue;
        let start=offsets[from-1]+1,end=offsets[j];
        while(start<end&&/\s/.test(raw[start]))start++;
        while(end>start&&/\s/.test(raw[end-1]))end--;
        if(start<end)offer({p,start,end,score:110+(hinted?5:0),approximate:true});
      }
    }
  }
  if(tied)throw Error("Several passages match. Select a few more words.");
  if(!best&&hint&&!hint.approximate&&q.copy==="current"){
    const p=doc.paragraphs.find(p=>p.id===hint.paragraphId);
    if(p){
      const raw=edits[p.id]??p.text,at=hint.paragraphOffset??0;
      const start=raw.lastIndexOf("\n",Math.max(0,at-1))+1,end=raw.indexOf("\n",at);
      if(raw.slice(start,end<0?undefined:end).trim())best={p,start,end:end<0?raw.length:end,score:0,approximate:true};
    }
  }
  if(!best)throw Error("No reliable LaTeX match. Include nearby words or comment in the source.");
  const {p,start,end,approximate}=best;
  const task=makeReviewComment(doc,edits,{paragraphId:p.id,nodeId:p.nodeId,start,end,text:(edits[p.id]??p.text).slice(start,end)});
  task.sourceSnapshot!.pdfSelection={page:q.page,text:q.text,copy:q.copy,approximate};
  return task;
}
