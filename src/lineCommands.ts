import type {Span} from "./plainOperations.ts";

/** Leave Tab navigation alone when there is no selection. */
export function indentLines(source:string,{start,end}:Span,outdent:boolean){
  if(start>=end)return;
  const from=start?source.lastIndexOf("\n",start-1)+1:0;
  const stop=source.indexOf("\n",end-1);
  const to=stop<0?source.length:stop;
  const text=source.slice(from,to);
  const value=outdent?text.replace(/^(?: {1,2}|\t)/gm,""):text.replace(/^(?=.)/gm,"  ");
  return {from,to,value};
}
export type LineAction="up"|"down"|"copyUp"|"copyDown"|"remove"|"select";
export function lineCommand(s:string,{start,end}:Span,action:LineAction){
  const a=start?s.lastIndexOf("\n",start-1)+1:0;
  const nl=s.indexOf("\n",end>start?end-1:end);
  const b=nl<0?s.length:nl,body=s.slice(a,b);
  const change=(from:number,to:number,value:string,delta:number)=>({from,to,value,start:start+delta,end:end+delta});
  if(action==="select")return {from:a,to:b,start:a,end:b+Number(nl>=0)};
  if(action==="remove"){
    const from=nl<0&&a?a-1:a;
    return {from,to:b+Number(nl>=0),value:"",start:from,end:from};
  }
  if(action==="copyUp"||action==="copyDown")return change(a,b,body+"\n"+body,action==="copyUp"?0:body.length+1);
  if(action==="up"&&a){
    const from=a===1?0:s.lastIndexOf("\n",a-2)+1;
    return change(from,b,body+"\n"+s.slice(from,a-1),from-a);
  }
  if(action==="down"&&nl>=0){
    const next=s.indexOf("\n",b+1),to=next<0?s.length:next;
    return change(a,to,s.slice(b+1,to)+"\n"+body,to-b);
  }
}

export function pairedNames(s:string,at:number){
  const stack:{start:number;end:number;name:string}[]=[];
  const literal=s.replace(/\\begin\{(verbatim\*?|lstlisting|minted|comment)\}[\s\S]*?\\end\{\1\}|\\verb\*?([^a-zA-Z\s])[^\r\n]*?\2|\\[%\\]|%[^\r\n]*/g,m=>" ".repeat(m.length));
  for(const m of literal.matchAll(/\\(begin|end)\s*\{([a-zA-Z@*]+)\}/g)){
    const end=m.index+m[0].length-1,span={start:end-m[2].length,end,name:m[2]};
    if(m[1]==="begin")stack.push(span);
    else{
      const first=stack.pop();
      if(!first||first.name!==m[2])return;
      if(first.start<=at&&at<=first.end)return [span,first];
      if(span.start<=at&&at<=span.end)return [first,span];
    }
  }
}
