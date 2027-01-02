import {compactText,type GlyphAnchor} from "./previewComments.ts";
import {makeReviewComment,passageComment} from "./review.ts";
import type {ProjectDocument,TaskSourceSnapshot} from "./types.ts";

type Origin=NonNullable<TaskSourceSnapshot["pdfSelection"]>;
export type PdfQuote=Omit<Origin,"approximate">&{anchor?:GlyphAnchor;before:string;after:string;x:number;y:number};
export type PdfHint={paragraphId:string;paragraphOffset?:number;approximate?:boolean};

// Keep offsets into the original TeX. Never use PDF character offsets as
// source offsets, even for apparently identical text (ligatures, wrapping).
export function pdfComment(doc:ProjectDocument,edits:Record<string,string>,q:PdfQuote,hint?:PdfHint):ReturnType<typeof makeReviewComment>{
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
  // A PDF range can include a folio and running title between the two
  // selected fragments. Only trim at that seam, against contiguous TeX.
  const parts=q.anchor?.parts;
  // Match a printed cross-reference at the end of a split quote by its
  // surrounding prose. Keep the actual source key and never infer its number.
  const ref=parts?.length===2&&/(\b(?:Corollary|Theorem|Lemma|Proposition|Section|Figure|Table))\s*(?:[A-Z]\.)?\d+(?:\.\d+)*\)?[.,;:]?$/i.exec(parts[1].text);
  if(!best&&parts&&ref&&ref.index>=12){
    const tail=parts[1].text.slice(0,ref.index)+ref[1];
    const trimmed={...parts[1],text:tail,end:parts[1].start+tail.length};
    const anchor={...q.anchor!,parts:[parts[0],trimmed]};
    try{
      const base=pdfComment(doc,edits,{...q,text:parts[0].text+" "+tail,anchor},undefined);
      const p=doc.paragraphs.find(p=>p.id===base.paragraphId),r=base.review;
      if(p&&r?.kind==="comment"&&!base.sourceSnapshot?.commentSpans){
        const raw=edits[p.id]??p.text;
        const key=/^[~\s]*\\(?:eqref|ref|cref)\*?\{[^{}]+\}\)?[.,;:]?/.exec(raw.slice(r.end));
        if(key){
          const end=r.end+key[0].length;
          const task=makeReviewComment(doc,edits,{paragraphId:p.id,nodeId:p.nodeId,start:r.start,end,text:raw.slice(r.start,end)});
          const second={...parts[1],start:anchor.parts[1].start,text:parts[1].text.slice(anchor.parts[1].start-parts[1].start)};
          q.anchor!.parts=[anchor.parts[0],second];
          task.sourceSnapshot!.pdfSelection={page:q.page,text:anchor.parts[0].text+" "+second.text,copy:q.copy,approximate:true};
          return task;
        }
      }
    }catch{ /* Try the ordinary seam match below. */ }
  }
  if(!best&&needle.length>=8){
    const rows=doc.paragraphs.map(p=>{
      const raw=edits[p.id]??p.text,offsets:number[]=[];
      const text=compactText(raw.replace(/\\(?:label|index|begin|end)\s*\{[^{}]*\}|\\[a-zA-Z@]+\*?/g,m=>" ".repeat(m.length)),offsets);
      return {p,raw,text,offsets};
    });
    const joined=rows.map(r=>r.text).join("");
    const at=joined.indexOf(needle);
    if(at>=0&&at===joined.lastIndexOf(needle)){
      let pos=0;
      const spans=[];
      for(const {p,raw,text,offsets} of rows){
        const from=Math.max(0,at-pos),to=Math.min(text.length,at+needle.length-pos);
        pos+=text.length;
        if(from>=to)continue;
        const start=from?offsets[from]:0,last=offsets[to-1];
        let end=to===text.length?raw.length:last+(raw.codePointAt(last)!>65535?2:1);
        const suffix=q.text.match(/[.,;:!?]+$/)?.[0];
        if(pos>=at+needle.length&&suffix&&raw.startsWith(suffix,end))end+=suffix.length;
        spans.push({paragraphId:p.id,nodeId:p.nodeId,start,end,text:raw.slice(start,end)});
      }
      if(spans.length>1){
        const task=passageComment(doc,edits,spans);
        task.sourceSnapshot!.pdfSelection={page:q.page,text:q.text,copy:q.copy,approximate:true};
        return task;
      }
    }
  }
  if(!best&&parts?.length===2){
    const a:number[]=[],b:number[]=[];
    const left=compactText(parts[0].text,a),right=compactText(parts[1].text,b);
    let winner:{l:number;r:number;score:number}|undefined,ambiguous=false;
    const first=left.slice(0,Math.min(8,left.replace(/\d+$/,"").length||left.length)),last=right.slice(-8);
    if(first&&last&&first.length+last.length>=10){
      const source=doc.paragraphs.map(p=>compactText((edits[p.id]??p.text).replace(/\\(?:label|index|begin|end)\s*\{[^{}]*\}|\\[a-zA-Z@]+\*?/g," "))).join("");
      for(let i=source.indexOf(first);i>=0;i=source.indexOf(first,i+1)){
        let l=first.length;
        while(l<left.length&&source[i+l]===left[l])l++;
        for(let n=l;n>=Math.max(first.length,left.length-10);n--){
          if(n<left.length&&!/^\d+$/.test(left.slice(n)))continue;
          const end=Math.min(source.length,i+n+right.length);
          for(let j=end;j>=Math.max(i+n+last.length,end-96);j--){
            const r=right.length-(j-i-n);
            if(r>96||!source.startsWith(last,j-last.length)||!source.startsWith(right.slice(r),i+n))continue;
            const score=n+right.length-r;
            if(!winner||score>winner.score){winner={l:n,r,score};ambiguous=false}
            else if(score===winner.score&&(winner.l!==n||winner.r!==r))ambiguous=true;
            break;
          }
        }
      }
    }
    if(winner&&!ambiguous){
      const one={...parts[0]},two={...parts[1]};
      one.text=one.text.slice(0,a[winner.l]??one.text.length).trimEnd();
      two.text=two.text.slice(winner.r?b[winner.r]:0);
      one.end=one.start+one.text.length;two.start=two.end-two.text.length;
      const task=pdfComment(doc,edits,{...q,anchor:undefined,text:one.text+" "+two.text},hint?{...hint,approximate:true}:undefined);
      q.anchor!.parts=[one,two];
      return task;
    }
  }
  if(!best&&!parts&&hint&&!hint.approximate&&q.copy==="current"){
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
