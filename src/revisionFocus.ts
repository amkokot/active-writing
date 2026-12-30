import type {AttentionTask,ProjectDocument,Paragraph} from "./types.ts";
import type {lineDiff} from "./lineDiff.ts";
import type {Snapshot} from "./manuscriptStudy.ts";

export const filters={all:"All changes",math:"Mathematics",statement:"Statements & assumptions",proof:"Proofs",rewrite:"Substantial rewrites",comment:"Near open comments",approved:"Reviewed wording",unread:"Since reading checkpoint"};
export type Focus=keyof typeof filters;
type Diff=ReturnType<typeof lineDiff>;

export function coverage(doc:ProjectDocument,tasks:AttentionTask[],edits:Record<string,string>){
  const byId=new Map(doc.paragraphs.map(p=>[p.id,p]));
  const byText=new Map<string,Paragraph|null>();
  for(const p of doc.paragraphs){
    const key=(p.file??doc.project.mainFile)+"\0"+(edits[p.id]??p.text);
    byText.set(key,byText.has(key)?null:p);
  }
  return tasks.flatMap(task=>{
    const c=task.review,s=task.sourceSnapshot;
    if(c?.kind!=="comment"||c.replyTo||task.status==="reviewed"||s&&(s.projectId!==doc.project.id||s.rootFile!==doc.project.mainFile))return [];
    const old=s?.paragraphs.find(p=>p.id===s.focusParagraphId)??s?.paragraphs[0];
    const file=old?.file??doc.project.mainFile;
    const exact=old&&byText.get(file+"\0"+old.text);
    const p=exact||byId.get(s?.returnAnchor?.paragraphId??old?.id??"");
    const now=p&&(p.file??doc.project.mainFile)===file?edits[p.id]??p.text:undefined;
    const before=old?.text;
    let state="Check location";
    if(before&&now!==undefined&&!old.command&&!old.locationUnverified&&!s?.locationUnverified&&!old.duplicateAtCapture&&!s?.pdfSelection?.approximate){
      const quote=c.quote.trim();
      if(before===now)state="Unchanged";
      else if(quote&&before.includes(quote)&&now.includes(quote))state="Nearby edit";
      else if(p?.nodeId===old.nodeId&&quote&&before.includes(quote)){
        const words=new Set(before.split(/\s+/).filter(w=>w.length>2));
        if(s?.returnAnchor?.paragraphId===p.id||p.explicitId||now.split(/\s+/).some(w=>words.has(w)))state="Passage edited";
      }
    }
    return [{task,state,before,now,body:c.body,quote:c.quote,section:s?.nodeTitle}];
  });
}

function contexts(lines:string[]){
  const stack:string[]=[];
  let display=false;
  return lines.map(line=>{
    const code=line.replace(/(?<!\\)%.*/,"");
    const has=(re:RegExp)=>stack.some(name=>re.test(name));
    const statement=/^(?:theorem|thm|lemma|lem|corollary|cor|proposition|prop|definition|defn|assumption|ass|hypothesis|conjecture|claim)\*?$/i;
    const proof=/^proof/i;
    const math=/^(?:align|aligned|equation|multline|gather|displaymath|math|eqnarray|flalign|alignat)\*?$/;
    let st=has(statement)||/\b(?:assum(?:e|ing|ption)|suppose|provided that)\b/i.test(code);
    let pr=has(proof),formula=display||has(math);
    for(const m of code.matchAll(/\\(begin|end)\s*\{([^}]+)\}|\\(\[|\])|(?<!\\)\$\$/g)){
      if(m[1]==="begin")stack.push(m[2]);
      else if(m[1]==="end"){const i=stack.lastIndexOf(m[2]);if(i>=0)stack.splice(i,1)}
      else {display=m[3]?m[3]==="[":!display;formula=true}
      st||=has(statement);pr||=has(proof);formula||=has(math);
    }
    const inline=Array.from(code.matchAll(/(?<!\\)\$(?:\\.|[^$])+\$|\\\(.*?\\\)|\\(?:frac|sqrt|sum|int|prod|leq|geq)\b/g),m=>m[0]).join(" ");
    return {st,pr,math:formula?code:inline};
  });
}
function anchors(lines:string[],texts:Set<string>,radius:number){
  const marked=new Set<number>(),source=lines.join("\n");
  const starts:number[]=[];let offset=0;
  for(const line of lines){starts.push(offset);offset+=line.length+1}
  for(const value of texts){
    const snippet=value.replace(/\r\n?/g,"\n").trim();
    if(!snippet)continue;
    const at=source.indexOf(snippet);
    if(at<0||source.indexOf(snippet,at+1)>=0)continue;
    let lo=0,hi=starts.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(starts[mid]<=at)lo=mid+1;else hi=mid}
    for(let i=lo-1-radius;i<lo-1+snippet.split("\n").length+radius;i++)marked.add(i);
  }
  return marked;
}

export function focusedRows(diff:Diff,rows:number[],focus:Focus,tasks:AttentionTask[],file:string,baseline?:Snapshot[],paragraphs:Paragraph[]=[]){
  if(focus==="all")return rows;
  const lines=[diff.a,diff.b];
  if(focus==="comment"||focus==="approved"||focus==="unread"){
    const texts=new Set<string>();
    const latest=new Map(paragraphs.map(p=>[p.id,p]));
    if(focus==="unread"){
      const saved=new Set((baseline??[]).filter(p=>(p.file??file)===file).map(p=>p.text));
      const current=new Set(paragraphs.filter(p=>(p.file??file)===file).map(p=>p.text));
      for(const p of current)if(!saved.has(p))texts.add(p);
      for(const p of saved)if(!current.has(p))texts.add(p);
    }else for(const t of tasks){
      const s=t.sourceSnapshot;
      if(s?.rootFile!==file)continue;
      if(focus==="comment"&&t.review?.kind==="comment"&&!t.review.replyTo&&t.status!=="reviewed"){
        const p=s.paragraphs.find(p=>p.id===s.focusParagraphId)??s.paragraphs[0];
        if(!p||(p.file??file)!==file)continue;
        texts.add(p.text);texts.add(t.review.quote);
        const now=latest.get(s.returnAnchor?.paragraphId??p.id);
        if(now&&(now.file??file)===file)texts.add(now.text);
      }
      if(focus==="approved"&&t.writing?.kind==="paragraph"&&!t.writing.unlockedAt){
        if(t.writing.curatedText&&t.writing.decision==="accepted")texts.add(t.writing.curatedText);
        else if(t.writing.roundId.startsWith("manual-")&&t.writing.placement)texts.add(t.writing.placement.text);
      }
    }
    const sets=lines.map(l=>anchors(l,texts,focus==="comment"?2:0));
    return rows.filter(r=>diff.rows[r].some((i,k)=>i!==null&&sets[k].has(i)));
  }
  if(focus==="rewrite")return rows.filter(r=>{
    const [a,b]=diff.rows[r];if(a===null||b===null)return false;
    const left=diff.a[a].trim().split(/\s+/),right=diff.b[b].trim().split(/\s+/);
    const words=new Set(left);
    return Math.max(left.length,right.length)>=8&&right.filter(w=>words.has(w)).length<.7*Math.max(left.length,right.length);
  });
  const ctx=lines.map(contexts);
  return rows.filter(r=>{
    const [a,b]=diff.rows[r],x=a===null?undefined:ctx[0][a],y=b===null?undefined:ctx[1][b];
    if(focus==="statement")return x?.st||y?.st;
    if(focus==="proof")return x?.pr||y?.pr;
    return (x?.math??"").trim()!==(y?.math??"").trim();
  });
}
