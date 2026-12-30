import type {Paragraph,ProjectDocument} from "./types.ts";
import {referenceTokens} from "./references.ts";
export const readingCommands=[
  ["files","Open TeX file"],["notation","Find notation"],["links","Trace result references"],
  ["audit","Check manuscript consistency"],["read","Changes since reading"],["history","Passage history and locks"],
  ["places","Bookmarks and saved workspaces"],["pdf","PDF tools"],["coverage","Revision coverage"],["handoff","Copy handoff for another chat"]
] as const;
export type StudyTool=typeof readingCommands[number][0];
export type StudyRow={title:string;body:string;id?:string;note?:string;file?:string;line?:number};
export type Snapshot=Pick<Paragraph,"id"|"text"|"file"|"nodeId">;
export function snapshots(doc:ProjectDocument):Snapshot[]{
  return doc.paragraphs.map(({id,text,file,nodeId})=>({id,text,file,nodeId}));
}
export function since(saved:Snapshot[],doc:ProjectDocument){
  const old=new Map(saved.map(p=>[p.id,p]));
  const rows:{before?:Snapshot;now?:Paragraph}[]=[];
  const used=new Set<Snapshot>();
  const byText=new Map<string,Snapshot[]>();
  for(const p of saved){const key=p.file+"\0"+p.text;const existing=byText.get(key);if(existing)existing.push(p);else byText.set(key,[p])}
  const matched=new Set<Paragraph>();
  for(const p of doc.paragraphs){
    const same=old.get(p.id);
    const exact=same?.text===p.text&&p.file===same.file&&!used.has(same)?same:byText.get(p.file+"\0"+p.text)?.find(x=>!used.has(x));
    if(exact){used.add(exact);matched.add(p)}
  }
  for(const p of doc.paragraphs)if(!matched.has(p)){
    const s=old.get(p.id),before=s&&s.file===p.file&&!used.has(s)?s:undefined;
    if(before)used.add(before);
    rows.push({before,now:p});
  }
  for(const before of saved)if(!used.has(before))rows.push({before});
  return rows;
}
export function trace(doc:ProjectDocument,id:string){
  const selected=doc.paragraphs.find(p=>p.id===id);
  if(!selected)return [];
  const group=new Set([selected.nodeId]);
  for(const n of doc.nodes)if(n.id===selected.nodeId)for(const key of n.proofFor??[])group.add(key);
  for(const n of doc.nodes)if(n.proofFor?.some(key=>group.has(key)))group.add(n.id);
  const defs=new Map(doc.labels?.map(l=>[l.key,l]));
  const titles=new Map(doc.nodes.map(n=>[n.id,n.title]));
  const rows:StudyRow[]=[];
  const seen=new Set<string>();
  for(const p of doc.paragraphs){
    const inside=group.has(p.nodeId);
    for(const token of referenceTokens(p.text))if(token.kind==="label")for(const key of token.keys){
      const label=defs.get(key);
      if(!label||inside===group.has(label.nodeId))continue;
      const target=inside?label.paragraphId??doc.paragraphs.find(x=>x.nodeId===label.nodeId)?.id:p.id;
      const stamp=key+"\0"+target;
      if(seen.has(stamp))continue;
      seen.add(stamp);
      rows.push({title:(inside?"References ":"Referenced by ")+(titles.get(inside?label.nodeId:p.nodeId)??key),id:target,
        body:inside?doc.paragraphs.find(x=>x.id===target)?.text??key:p.text,note:key});
    }
  }
  return rows;
}
export function inspectTex(files:{file:string;source:string}[],doc:ProjectDocument){
  const rows:StudyRow[]=[];
  const cites=new Set(doc.citations?.map(c=>c.key));
  const names=new Set<string>(),refs=new Set<string>();
  const styles=new Map<string,Map<string,StudyRow>>();
  const floats:StudyRow[]=[];
  for(const {file,source} of files){
    const clean=source.replace(/\\begin\{(verbatim\*?|lstlisting|minted|comment)\}[\s\S]*?\\end\{\1\}|\\verb\*?([^a-zA-Z\s])[^\r\n]*?\2|\\[%\\]|%[^\r\n]*/g,t=>t.replace(/[^\n]/g," "));
    const row=(title:string,index:number,body:string)=>({title,body,file,line:clean.slice(0,index).split("\n").length});
    for(const t of referenceTokens(clean)){
      if(t.kind==="label")for(const key of t.keys){
        refs.add(key);
        const command=t.raw.match(/^\\(eqref|ref)\b/)?.[1];
        if(command){
          const uses=styles.get(key)??new Map<string,StudyRow>();
          if(!uses.has(command))uses.set(command,row("Mixed reference styles",t.start,"\\ref and \\eqref both point to "+key));
          styles.set(key,uses);
        }
      }
      if(t.kind==="citation")for(const k of t.keys)if(!cites.has(k))rows.push(row("Citation absent from loaded bibliography",t.start,k));
    }
    for(const m of clean.matchAll(/\\(?:newcommand|DeclareMathOperator|DeclareRobustCommand|def)\*?\s*\{?\s*(\\[a-zA-Z@]+)/g)){
      if(names.has(m[1]))rows.push(row("Repeated macro definition",m.index,m[1]));
      names.add(m[1]);
    }
    for(const m of clean.matchAll(/\b(?:Theorem|Lemma|Proposition|Corollary|Assumption|Equation|Section|Figure|Table|Eq\.|Fig\.)[ ~]+[(]?\d+(?:\.\d+)*[)]?/g))
      rows.push(row("Check hardcoded number",m.index,m[0]));
    for(const m of clean.matchAll(/\\begin\{(figure|table|assumption)\*?\}([\s\S]*?)\\end\{\1\*?\}/g)){
      const key=m[2].match(/\\label\s*\{([^}]+)\}/)?.[1];
      floats.push(row("No direct reference to "+m[1],m.index,key??"No label"));
    }
  }
  rows.push(...floats.filter(r=>!refs.has(r.body)));
  for(const uses of styles.values())if(uses.size>1)rows.push(uses.get("ref")!);
  const linked=new Set(doc.nodes.flatMap(n=>n.proofFor??[]));
  doc.nodes.forEach((n,i)=>{
    if(["theorem","lemma","corollary"].includes(n.kind)&&!linked.has(n.id)&&doc.nodes[i+1]?.kind!=="proof")
      rows.push({title:"No linked proof found",body:n.title,id:n.paragraphIds[0]});
  });
  return rows;
}
export function notation(doc:ProjectDocument,term:string){
  const clean=term.trim().replace(/^\$+|\$+$/g,"").replace(/\s+/g,"");
  if(!clean)return [];
  const rows:StudyRow[]=[];
  const name=/^\\[A-Za-z]+$/.test(clean);
  for(const p of doc.paragraphs){
    const compact=p.text.replace(/\s+/g,"");
    let at=compact.indexOf(clean);
    while(at>=0&&name&&/[a-zA-Z]/.test(compact[at+clean.length]??""))at=compact.indexOf(clean,at+1);
    if(at<0)continue;
    const def=/\b(?:denote|define|write|let|denotes|defined|set)\b|:=|\\coloneqq/i.test(p.text);
    rows.push({id:p.id,file:p.file,line:p.sourceLine,body:p.text,title:def?"Possible introduction":"Occurrence"});
  }
  return rows.sort((a,b)=>a.title===b.title?0:a.title==="Occurrence"?1:-1);
}
