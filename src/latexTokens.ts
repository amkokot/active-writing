export type LatexTone = "command"|"math"|"comment"|"reference"|"structure";
export type LatexToken = {start:number;end:number;tone:LatexTone};
const display = /^(?:equation|align|alignat|flalign|gather|multline|eqnarray|displaymath|math)\*?$/;
const keys = /^\\(?:[cC]ref|[cC]refrange|ref|eqref|pageref|autoref|label|cite\w*|[pt]extcite|parencite|input|include|includegraphics|url|href)\*?$/;
const headings = /^\\(?:part|chapter|(?:sub){0,2}section|paragraph|title|documentclass|usepackage|newcommand|newtheorem)\*?$/;

// Lexical only. Offsets are UTF-16 indices, as used by DOM ranges and textareas.
export function latexTokens(text:string) {
  const tokens:LatexToken[]=[];
  let math="", from=0;
  function paint(start:number,end:number,tone:LatexTone){
    if(end<=start)return;
    const prev=tokens.at(-1);
    if(prev?.tone===tone && prev.end===start)prev.end=end;
    else tokens.push({start,end,tone});
  }
  const re=/\\(?:[a-zA-Z@]+\*?|[^\n])|%[^\n]*|\$\$?|\n[ \t]*\n/g;
  let m:RegExpExecArray|null;
  while((m=re.exec(text))){
    const x=m[0], start=m.index;
    if(math)paint(from,start,"math");
    if(x[0]==="%")paint(start,re.lastIndex,"comment");
    else if(x[0]==="\n"){if(!math.startsWith("env:"))math="";}
    else if(x==="\\verb"||x==="\\verb*"){
      const delimiter=text[re.lastIndex];
      paint(start,re.lastIndex,"command");
      if(delimiter&&!/\s/.test(delimiter)){
        const end=text.indexOf(delimiter,re.lastIndex+1), line=text.indexOf("\n",re.lastIndex);
        re.lastIndex=end>=0&&(line<0||end<line)?end+1:line<0?text.length:line;
      }
    }else if(x==="\\begin"||x==="\\end"){
      const env=/^[ \t]*\{([\w*:-]+)\}/.exec(text.slice(re.lastIndex,re.lastIndex+100));
      if(env){
        re.lastIndex+=env[0].length;
        if(display.test(env[1])){
          if(x==="\\begin"&&!math)math="env:"+env[1];
          else if(x==="\\end"&&math==="env:"+env[1])math="";
        }
        if(x==="\\begin"&&/^(verbatim\*?|lstlisting|minted|Verbatim)$/.test(env[1])){
          paint(start,re.lastIndex,"structure");
          const close=text.indexOf("\\end{"+env[1]+"}",re.lastIndex);
          from=re.lastIndex=close<0?text.length:close;continue;
        }
      }
      paint(start,re.lastIndex,"structure");
    }else if(x[0]==="$"||/^\\[\[\]()]/.test(x)){
      if(math===x)math="";
      else if(!math)math=x==="\\("? "\\)":x==="\\["?"\\]":x[0]==="$"?x:"";
      paint(start,re.lastIndex,"math");
    }else{
      const key=keys.test(x);
      paint(start,re.lastIndex,headings.test(x)?"structure":"command");
      if(key){
        const arg=/^[ \t]*(?:\[[^\]\n]*\][ \t]*){0,2}\{[^{}\n%]*\}/.exec(text.slice(re.lastIndex,re.lastIndex+2048));
        if(arg){paint(re.lastIndex,re.lastIndex+arg[0].length,"reference");re.lastIndex+=arg[0].length;}
      }
    }
    from=re.lastIndex;
  }
  if(math)paint(from,text.length,"math");
  return tokens;
}
