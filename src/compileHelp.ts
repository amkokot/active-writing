import type {CompileResult,LatexDiagnostic} from "./types.ts";

// TeX wraps even inside a filename or command at max_print_line.
export function joinLogLines(log:string){
  const lines=log.split(/\r?\n/),out:string[]=[];
  for(let i=0;i<lines.length;i++){
    let line=lines[i];
    while(i+1<lines.length&&[79,80].includes(lines[i].length)&&
      lines[i+1]&&!/^(?:!|l\.\d|.*?\.tex:\d+:|LaTeX Warning|Package \S+ Warning)/.test(lines[i+1])&&
      (/^(?:! |\.?[\\/]|[A-Za-z]:[\\/]|l\.\d|LaTeX Warning|Package )/.test(line)||/\.tex:\d+:/.test(line))){
      line+=lines[++i];
    }
    out.push(line);
  }
  return out.join("\n");
}

export function projectTex(file:string|undefined,files:string[]){
  if(!file)return;
  const path=file.replaceAll("\\","/").replace(/^\.\//,"");
  const matches=files.filter(f=>path===f.replaceAll("\\","/")||path.endsWith("/"+f.replaceAll("\\","/")));
  const exact=matches.find(f=>path===f.replaceAll("\\","/"));
  return exact??(matches.length===1?matches[0]:undefined);
}
export function linePosition(source:string,line:number){
  if(!Number.isSafeInteger(line)||line<1)return;
  let start=0;
  for(let i=1;i<line;i++){
    start=source.indexOf("\n",start)+1;
    if(!start)return;
  }
  return start;
}

export function explainIssue(item:LatexDiagnostic,log:string){
  const m=item.message,where=log.indexOf(m);
  const nearby=where<0?"":log.slice(where+m.length,where+m.length+550).split(/\n(?:! |.*?\.tex:\d+:)/)[0];
  const command=item.excerpt?.match(/(\\[a-zA-Z@]+)\s*$/)?.[1]??nearby.match(/(?:l\.\d+ |<[^>]+> ).*?(\\[a-zA-Z@]+)\s*$/m)?.[1];
  const missing=m.match(/File\s+[\x60'"]([^'"\x60]+)['"\x60].*not found/i)?.[1];
  if(missing)return [String.raw`Missing file · ${missing}`,/\.(sty|cls|bst)$/i.test(missing)
    ?"Check that the template file is in the project or the package is installed. If the paper builds elsewhere, check whether this file was synced."
    :"Check the folder, spelling and capitalization in the source. If the file exists on another computer, sync it before retrying."];
  if(/undefined control sequence/i.test(m))return [command?"Unknown command "+command:"Unknown command",
    "Check the spelling of the command. If it is intentional, check the preamble for its definition or the package that provides it."];
  if(/missing \$/i.test(m))return ["Check math delimiters",String.raw`Look for an unmatched $ on this line or just above it. Use \_ for a literal underscore in prose, or put a subscript such as $x_i$ in math mode.`];
  if(/ended by \\end|\\begin.*ended|environment .* undefined/i.test(m))return ["Check the environment name","Match each \\begin{…} with the corresponding \\end{…} in reverse order. For an unknown environment, check its definition."];
  if(/missing }|runaway argument|file ended while scanning|paragraph ended before|extra }/i.test(m))return ["Check the preceding braces","Start just before the reported line. Look for an unfinished command argument or a closing brace hidden by a % comment."];
  if(/misplaced alignment|extra alignment tab/i.test(m))return ["Check the ampersand","Use \\& in ordinary text. In a table or aligned equation, check the column count and the preceding row break."];
  if(/unicode character/i.test(m))return ["Unsupported character","Check the pasted character in the message. Replace it with its LaTeX equivalent or verify the document’s compiler settings."];
  if(/undefined|rerun/i.test(m)&&item.severity==="warning")return ["Check the reference","Compile the full paper to refresh numbering. If the warning remains, compare the key with the label or bibliography entry."];
  if(/ENOENT|not recognized|not installed|not found.*PATH/i.test(m))return ["Compiler unavailable","Check that the configured TeX engine and latexmk are installed and visible to Aw."];
  return [item.title,item.suggestions[0]??"Read the first error in the build log and check the preceding lines."];
}

export function buildGuide(result:CompileResult){
  const log=joinLogLines(result.log??"");
  // Cached builds from older servers may only contain the first wrapped line.
  const all=(result.diagnostics??[]).map(d=>{
    if(d.severity!=="error"||!d.file||!d.line)return d;
    const tag=d.file+":"+d.line+":";
    const pos=log.indexOf(tag);
    if(pos<0)return d;
    const message=log.slice(pos+tag.length).split("\n",1)[0].trim();
    return message.length>d.message.length&&message.startsWith(d.message)?{...d,message,title:message}:d;
  });
  const errors=all.filter(d=>d.severity==="error"&&!/^(?:==>|Fatal error|Emergency stop)/i.test(d.message));
  const warnings=all.filter(d=>d.severity==="warning");
  const blocked=!result.success||!!result.recovered||all.some(d=>d.severity==="error");
  const primary=errors[0]??(blocked?all.find(d=>d.severity==="error"):warnings[0]);
  const first=primary??(blocked?{id:"failed",severity:"error" as const,code:"build",title:"Build stopped",message:log.trim().split("\n").find(s=>/error|not found|failed|ENOENT|timeout/i.test(s))??log.trim().slice(-300),suggestions:[]}:undefined);
  return {first,blocked,log,others:[...errors,...warnings].filter(d=>d!==first),help:first?explainIssue(first,log):undefined};
}
