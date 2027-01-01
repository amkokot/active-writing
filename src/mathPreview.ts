import katex from "katex";

type Macros=Readonly<Record<string,string>>;
// Keep only recent documents and bound the combined HTML, including failed
// expressions. Never share KaTeX's mutable macro dictionary between equations.
const contexts=new Map<string,number>();
const ids=new WeakMap<Macros,number>();
const entries=new Map<string,string|null>();
let sequence=0,chars=0;
function contextId(macros?:Macros){
  if(!macros)return 0;
  const known=ids.get(macros);
  if(known!==undefined)return known;
  const signature=JSON.stringify(macros);
  const id=contexts.get(signature)??++sequence;
  contexts.set(signature,id);
  if(contexts.size>6)contexts.delete(contexts.keys().next().value!);
  ids.set(macros,id);
  return id;
}

export function mathPreview(latex:string,display:boolean,macros?:Macros){
  if(latex.length>4000)return null;
  const key=contextId(macros)+(display?"D":"I")+latex;
  const cached=entries.get(key);
  if(cached!==undefined){
    entries.delete(key);entries.set(key,cached);return cached;
  }
  let html:string|null=null;
  try{
    html=katex.renderToString(latex,{displayMode:display,trust:false,maxExpand:500,maxSize:10,
      throwOnError:true,strict:"ignore",macros:{...macros}});
  }catch{/* Leave incomplete or unsupported expressions as source. */}
  const cost=key.length+(html?.length??0);
  if(cost<=100000){
    while(entries.size>=768||chars+cost>2000000){
      const oldest=entries.keys().next().value!;
      chars-=oldest.length+(entries.get(oldest)?.length??0);
      entries.delete(oldest);
    }
    entries.set(key,html);chars+=cost;
  }
  return html;
}
