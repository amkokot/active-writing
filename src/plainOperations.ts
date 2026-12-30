export type Span={start:number;end:number};
export type Fold=Span&{token:string;hidden:string};
export type Edit={start:number;remove:number;insert:string;next:Span[]};

export function occurrence(text:string,ranges:Span[]):Span|undefined{
  const {start,end}=ranges.at(-1)!;
  if(start===end){
    let a=start,b=start;
    while(a&&/[\p{L}\p{N}_:@]/u.test(text[a-1]))a--;
    while(b<text.length&&/[\p{L}\p{N}_:@]/u.test(text[b]))b++;
    return b>a?{start:a,end:b}:undefined;
  }
  const needle=text.slice(start,end);
  for(const [a,b] of [[end,text.length],[0,start]]){
    for(let i=text.indexOf(needle,a);i>=0&&i+needle.length<=b;i=text.indexOf(needle,i+1)){
      if(!ranges.some(r=>r.start<i+needle.length&&r.end>i))return {start:i,end:i+needle.length};
    }
  }
}

export function multipleEdit(text:string,ranges:Span[],insert:string,direction=0):Edit|undefined{
  const spans=ranges.map(({start,end},index)=>{
    if(start===end&&direction<0&&start>0)start-=start>1&&text.codePointAt(start-2)!>65535?2:1;
    else if(start===end&&direction>0&&end<text.length)end+=text.codePointAt(end)!>65535?2:1;
    return {start,end,index};
  }).sort((a,b)=>a.start-b.start);
  const start=spans[0].start,next:Span[]=[];
  let pos=start,value="";
  for(const s of spans){
    if(s.start<pos||s.end<s.start||s.end>text.length)return;
    value+=text.slice(pos,s.start)+insert;pos=s.end;
    next[s.index]={start:start+value.length,end:start+value.length};
  }
  return {start,remove:pos-start,insert:value,next};
}

// Headers keep their title visible. Environment boundaries stay in view.
export function foldRange(text:string,selection:Span):Span|undefined{
  if(selection.start!==selection.end)return selection;
  const stack:{name:string;at:number;start:number}[]=[],sections:{at:number;level:number;start:number}[]=[];
  const candidates:Span[]=[];
  const offer=(at:number,start:number,end:number)=>{
    if(at<=selection.start&&selection.start<=end&&end>start)candidates.push({start,end});
  };
  const mask=text.replace(/\\begin\{(verbatim\*?|lstlisting|minted|comment)\}[\s\S]*?\\end\{\1\}|\\verb\*?([^a-zA-Z\s])[^\r\n]*?\2|\\[%\\]|%[^\r\n]*/g,s=>s.replace(/[^\r\n]/g," "));
  for(const m of mask.matchAll(/\\(begin|end)\s*\{([^{}\n]+)\}|\\(part|chapter|section|subsection|subsubsection|paragraph)\*?\s*[\[{]/g)){
    if(m[3]){
      const level=["part","chapter","section","subsection","subsubsection","paragraph"].indexOf(m[3]);
      while(sections.length&&sections.at(-1)!.level>=level){
        const s=sections.pop()!;offer(s.at,s.start,m.index);
      }
      const nl=text.indexOf("\n",m.index);
      sections.push({at:m.index,level,start:nl<0?text.length:nl+1});
    }else if(m[2]!=="document"){
      if(m[1]==="begin")stack.push({name:m[2],at:m.index,start:m.index+m[0].length});
      else if(stack.at(-1)?.name===m[2]){
        const s=stack.pop()!;offer(s.at,s.start,m.index);
      }
    }else if(m[1]==="end")break;
  }
  const end=mask.lastIndexOf("\\end{document}");
  for(const s of sections)offer(s.at,s.start,end<0?text.length:end);
  return candidates.sort((a,b)=>b.start-a.start)[0];
}

export function foldView(source:string,folds:Fold[]){
  let from=0,value="";
  for(const f of folds){
    if(source.slice(f.start,f.end)!==f.hidden)return source;
    value+=source.slice(from,f.start)+f.token;from=f.end;
  }
  return value+source.slice(from);
}

export function expandView(view:string,folds:Fold[]){
  let from=0,source="";
  const next:Fold[]=[];
  for(const f of folds){
    const i=view.indexOf(f.token,from);
    if(i<0||view.indexOf(f.token)!==i||view.indexOf(f.token,i+1)!==-1)return;
    source+=view.slice(from,i);
    next.push({...f,start:source.length,end:source.length+f.hidden.length});
    source+=f.hidden;from=i+f.token.length;
  }
  return {source:source+view.slice(from),folds:next};
}

export function mapOffset(folds:Fold[],offset:number,toFull=true){
  let shift=0;
  for(const f of folds){
    const start=toFull?f.start-shift:f.start;
    const size=toFull?f.token.length:f.hidden.length;
    if(offset<=start)break;
    if(offset<start+size)return toFull?f.start:f.start+shift;
    shift+=toFull?f.hidden.length-size:f.token.length-f.hidden.length;
  }
  return offset+shift;
}
