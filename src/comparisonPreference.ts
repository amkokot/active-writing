import {sourceMarks,type lineDiff} from "./lineDiff.ts";
import {makeReviewComment} from "./review.ts";
import type {ProjectDocument,AttentionTask} from "./types.ts";

type Diff=ReturnType<typeof lineDiff>;
export type Preference={key:string;side:number;line:string;start:number;end:number;file:string;row:number;diff:Diff};
const cache=new WeakMap<Diff,ReturnType<typeof makeIndex>>();
function makeIndex(diff:Diff){
  const marks=sourceMarks(diff);
  for(const [side,rows] of marks.entries())for(const [row,spans] of rows){
    const line=(side?diff.b:diff.a)[diff.rows[row][side]!];
    const groups:Array<[number,number]>=[];
    for(const span of spans){
      const last=groups.at(-1);
      if(last&&!line.slice(last[1],span[0]).trim())last[1]=span[1];
      else groups.push(span);
    }
    rows.set(row,groups);
  }
  const occurrences=[diff.a,diff.b].map(lines=>{
    const counts=new Map<string,number>();
    return lines.map(line=>{
      const count=counts.get(line)??0;
      counts.set(line,count+1);
      return count;
    });
  });
  return {marks,occurrences,choices:new Map<string,Preference>()};
}
export function preferenceMarks(diff:Diff){
  let lookup=cache.get(diff);
  if(!lookup){lookup=makeIndex(diff);cache.set(diff,lookup);}
  return lookup.marks;
}
function fingerprint(text:string){
  let a=2166136261,b=5381;
  for(let i=0;i<text.length;i++){
    a=Math.imul(a^text.charCodeAt(i),16777619);
    b=Math.imul(b,33)^text.charCodeAt(i);
  }
  return (a>>>0).toString(16).padStart(8,"0")+(b>>>0).toString(16).padStart(8,"0");
}

// Use TeX offsets for both displays. A phrase may span many PDF text runs.
export function preferenceAt(diff:Diff,side:number,file:string,row:number,column:number){
  const index=diff.rows[row]?.[side];
  if(index==null)return;
  const lines=side?diff.b:diff.a,line=lines[index];
  const spans=preferenceMarks(diff)[side].get(row);
  if(!spans)return;
  const lookup=cache.get(diff)!;
  let i=0,limit=spans.length;
  while(i<limit){const mid=(i+limit)>>>1;if(spans[mid][1]<=column)i=mid+1;else limit=mid;}
  if(!spans[i]||spans[i][0]>column)return;
  const [start,end]=spans[i];
  const code=side+":"+row+":"+start+":"+file;
  const cached=lookup.choices.get(code);
  if(cached)return cached;
  const key="preference-"+fingerprint(JSON.stringify([file,lookup.occurrences[side][index],line,start,end]));
  const choice={key,side,line,start,end,file,row,diff};
  lookup.choices.set(code,choice);
  return choice;
}

export function preferenceId(task:AttentionTask){
  const r=task.review;
  if(r?.kind==="comment" && r.author==="human" && !r.replyTo && r.batchId?.startsWith("preference-"))return r.batchId;
}

export function preferenceComment(doc:ProjectDocument,edits:Record<string,string>,p:Preference){
  const {diff,row,line,start,end,side}=p;
  const preferred=line.slice(start,end);
  if(!preferred.trim())throw Error("Select the passage to leave a comment.");
  // Only attach to unambiguous current source. Removed wording may have
  // disappeared entirely, in which case retain its context in the instruction.
  function locate(raw:string,range?:[number,number]){
    const text=raw.trim();
    if(!text)return;
    const hits=[];
    for(const para of doc.paragraphs){
      const source=edits[para.id]??para.text;
      const at=source.indexOf(text);
      if(at<0)continue;
      if(source.indexOf(text,at+1)>=0||hits.length)return;
      const offset=range?range[0]-(raw.length-raw.trimStart().length):0;
      const quote=range?raw.slice(...range):text.slice(0,500);
      if(offset<0||source.slice(at+offset,at+offset+quote.length)!==quote)return;
      hits.push({paragraphId:para.id,nodeId:para.nodeId,start:at+offset,end:at+offset+quote.length,text:quote});
    }
    return hits[0];
  }
  const other=diff.rows[row][1-side];
  const spans=preferenceMarks(diff),opposite=spans[1-side].get(row);
  const counterpart=opposite?.length===1&&spans[side].get(row)?.length===1?opposite[0]:undefined;
  let selection=locate(line,[start,end])??(other==null?undefined:locate((side?diff.a:diff.b)[other],counterpart));
  const nearby=!selection;
  if(!selection)for(let distance=1;distance<=4&&!selection;distance++){
    for(const n of [row-distance,row+distance]){
      const pair=diff.rows[n];
      if(!pair||pair[0]===null||pair[1]===null||diff.a[pair[0]]!==diff.b[pair[1]])continue;
      selection=locate(diff.b[pair[1]]);
      if(selection)break;
    }
  }
  if(!selection)throw Error("Couldn’t locate this change in the current manuscript. Select a passage to comment instead.");
  const context=line.slice(Math.max(0,start-85),end+85).trim();
  const body=`On revision, stay close to “${preferred}”.`+
    (context!==preferred?"\n“"+context+"”":"")+(nearby?"\nAnchored to nearby unchanged text.":"");
  const task=makeReviewComment(doc,edits,selection,body);
  if(task.review?.kind==="comment")task.review.batchId=p.key;
  return task;
}
