export type SourcePage = {file:string;source:string;revision:string;mainFile:string;positions:{paragraphId:string;nodeId?:string;start:number;end:number}[]};
export type Spot = {file:string;start:number};
export type Hit = Spot & {text:string;line:number;before:string;after:string;kind:string;replacement?:string};
export type Mode = "find"|"rename"|"references"|"issues"|"definition"|"match"|"symbols";
export type Query = {mode:Mode;term:string;replacement:string;regex:boolean;whole:boolean;sensitive:boolean;here?:Spot};
type Token = Spot & {text:string;kind:"Label"|"Reference"|"Macro"|"Use"};
export function tokenAt(text:string,offset:number) {
  if(text[offset]==="\\")return text.slice(offset,offset+160).match(/^\\[a-zA-Z@]+/)?.[0]??"";
  const part=text.slice(Math.max(0,offset-160),offset).match(/\\?[\w.:/@+-]+$/)?.[0]??"";
  return part+(text.slice(offset,offset+160).match(/^[\w.:/@+-]+/)?.[0]??"");
}
// Preserve UTF-16 offsets while skipping comments and literal examples.
function mask(source:string) {
  return source.replace(/\\begin\{(verbatim\*?|lstlisting|minted|comment)\}[\s\S]*?\\end\{\1\}|\\verb\*?([^a-zA-Z\s])[^\r\n]*?\2|\\[%\\]|%[^\r\n]*/g,s=>s.replace(/[^\r\n]/g," "));
}
function tokens(file:string,source:string) {
  const text=mask(source),out:Token[]=[];
  const names=new Set<number>();
  for(const m of text.matchAll(/\\(?:newcommand|renewcommand|providecommand|DeclareMathOperator|DeclareRobustCommand|def)\*?\s*\{?\s*(\\[a-zA-Z@]+)/g))
    names.add(m.index+m[0].length-m[1].length);
  for(const m of text.matchAll(/\\(label|ref|eqref|[cC]ref|[cC]pageref|pageref|[aA]utoref|nameref|vref|Vref|subref|[cC]refrange|[cC]pagerefrange|hyperref)\*?\s*([\[{])([^{}\[\]\\%]+)[\]}]/g)){
    if((m[1]==="hyperref")!==(m[2]==="["))continue;
    if(m[0].at(-1)!==(m[2]==="["?"]":"}"))continue;
    const add=(keys:string,at:number)=>{
      if(!/^[^\s,]+(?:\s*,\s*[^\s,]+)*$/.test(keys.trim()))return;
      if(keys.includes(",")&&!/^[cC](page)?ref$/.test(m[1]))return;
      for(const key of keys.matchAll(/[^\s,]+/g)){
        const start=at+key.index;
        if(source.slice(start,start+key[0].length)===key[0])out.push({file,start,text:key[0],kind:m[1]==="label"?"Label":"Reference"});
      }
    };
    add(m[3],m.index+m[0].length-1-m[3].length);
    if(m[1].endsWith("range")){
      const end=m.index+m[0].length,r=/^\s*\{([^{}\\]+)\}/.exec(text.slice(end,end+512));
      if(r)add(r[1],end+r[0].length-1-r[1].length);
    }
  }
  for(const m of text.matchAll(/\\[a-zA-Z@]+/g))out.push({file,start:m.index,text:m[0],kind:names.has(m.index)?"Macro":"Use"});
  return out.sort((a,b)=>a.start-b.start);
}
export function matching(source:string,offset:number){
  // Interval notation such as (0,1] must not hide a surrounding brace or environment.
  const stacks=new Map<string,{at:number;text:string}[]>();
  let best:{start:number;text:string}|undefined;
  for(const m of mask(source).matchAll(/\\(begin|end)\s*\{([^{}]+)\}|\\[{}()[\]]|[{}()[\]]/g)){
    const c=m[0],at=m.index;
    if(c==="\\{"||c==="\\}")continue;
    const close=m[1]?m[1]==="end":")]}" .includes(c.at(-1)!);
    const key=m[2]?"env:"+m[2]:c.replace(/[)}\]]/,v=>"({["[")}]".indexOf(v)]);
    const stack=stacks.get(key)??[];
    if(!close){stack.push({at,text:c});stacks.set(key,stack);continue}
    const left=stack.pop();
    if(!left)continue;
    if(left.at<=offset&&offset<=at+c.length){
      const target=offset>=at?{start:left.at,text:left.text}:{start:at,text:c};
      if(offset>=at||offset<left.at+left.text.length)return target;
      best??=target;
    }
  }
  return best;
}
export function searchSources(pages:SourcePage[],q:Query) {
  const hits:Hit[]=[],byFile=new Map(pages.map(p=>[p.file,p.source]));
  const lines=new Map<string,number[]>();
  function add(file:string,start:number,text:string,kind:string,replacement?:string){
    if(hits.length>=2000)throw Error("More than 2,000 matches. Narrow the search.");
    const source=byFile.get(file)!;
    let offsets=lines.get(file);
    if(!offsets){offsets=[0];for(let i=source.indexOf("\n");i>=0;i=source.indexOf("\n",i+1))offsets.push(i+1);lines.set(file,offsets)}
    let lo=0,hi=offsets.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(offsets[mid]<=start)lo=mid+1;else hi=mid}
    hits.push({file,start,text,kind,line:lo,before:source.slice(Math.max(0,start-66),start),after:source.slice(start+text.length,start+text.length+95),replacement});
  }
  if(q.mode==="match"){
    const p=q.here&&byFile.get(q.here.file),other=p&&q.here&&matching(p,q.here.start);
    if(other&&q.here)add(q.here.file,other.start,other.text,"Matching delimiter");
  }else if(q.mode==="find"){
    if(!q.term)return [];
    const expr=q.regex?q.term:q.term.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
    const pattern=new RegExp(q.whole?"(?<![\\p{L}\\p{N}_])(?:"+expr+")(?![\\p{L}\\p{N}_])":expr,"gmu"+(q.sensitive?"":"i"));
    for(const {file,source} of pages)for(const m of source.matchAll(pattern)){
      if(!m[0])throw Error("Choose a search that matches at least one character.");
      add(file,m.index,m[0],"Match",q.regex?q.replacement.replace(/\$(\d{1,2}|\$|&)/g,(s,n)=>n==="$"?"$":n==="&"?m[0]:m[Number(n)]??s):q.replacement);
    }
  }else{
    const all=pages.flatMap(p=>tokens(p.file,p.source)),defs=new Map<string,number>(),uses=new Set<string>();
    const definition=(t:Token)=>t.kind==="Label"||t.kind==="Macro";
    for(const t of all)if(definition(t))defs.set(t.text,(defs.get(t.text)??0)+1);else uses.add(t.text);
    if(q.mode==="rename"){
      if(defs.get(q.term)!==1)throw Error("Choose a label or macro with exactly one definition.");
      if(q.replacement&&!(q.term.startsWith("\\")?/^\\[a-zA-Z@]+$/:/^[a-zA-Z0-9_:@./+-]+$/).test(q.replacement))throw Error("Enter a valid new name of the same kind.");
      if(q.replacement!==q.term&&(defs.has(q.replacement)||uses.has(q.replacement)))throw Error("The new name already occurs in this manuscript.");
    }
    for(const t of all){
      if(q.mode==="symbols"){
        if(definition(t)&&t.text.toLowerCase().includes(q.term.toLowerCase()))add(t.file,t.start,t.text,t.kind);
      }else if(q.mode==="issues"){
        const issue=t.kind==="Label"?(defs.get(t.text)!>1?"Duplicate label":!uses.has(t.text)?"No direct references":""):t.kind==="Reference"&&!defs.has(t.text)?"Missing label":"";
        if(issue)add(t.file,t.start,t.text,issue);
      }else if(t.text===q.term&&(q.mode!=="definition"||definition(t)))add(t.file,t.start,t.text,t.kind,q.mode==="rename"?q.replacement:undefined);
    }
  }
  return hits;
}
export function sourcePatch(pages:SourcePage[],hits:Hit[]) {
  const paragraphEdits:Record<string,string>={},sourceRanges:Array<Spot & {paragraphId:string;end:number;text:string}>=[];
  for(const hit of hits){
    if(hit.replacement===undefined||hit.replacement===hit.text)continue;
    if(!hit.text||pages.find(p=>p.file===hit.file)?.source.slice(hit.start,hit.start+hit.text.length)!==hit.text)throw Error("Refresh the search before applying changes.");
    const paragraphId="replace-"+sourceRanges.length;
    paragraphEdits[paragraphId]=hit.replacement;
    sourceRanges.push({paragraphId,file:hit.file,start:hit.start,end:hit.start+hit.text.length,text:hit.text});
  }
  return {paragraphEdits,sourceRanges};
}
