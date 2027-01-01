import type {ProjectDocument,SaveAcknowledgement} from "./types.ts";
import type {SourceJumpTarget} from "./sourceViewport.ts";

/** Match literal includes at the caret only on explicit navigation. */
export function includedSourceAt(text:string,offset:number,from:string,files:string[]){
  const start=offset?text.lastIndexOf("\n",offset-1)+1:0;
  const end=text.indexOf("\n",offset);
  const line=text.slice(start,end<0?undefined:end);
  const literal=line.replace(/\\[%\\]/g,"  ").split("%",1)[0];
  for(const match of literal.matchAll(/\\(?:input|include)\s*\{([^{}\\]+)\}/g)){
    if(offset-start<match.index||offset-start>match.index+match[0].length)continue;
    const name=match[1].trim();
    if(!name||name.startsWith("/")||name.includes("#"))return;
    const path=name.endsWith(".tex")?name:name+".tex";
    for(const prefix of ["",from.slice(0,from.lastIndexOf("/")+1)]){
      const parts:string[]=[];
      for(const part of (prefix+path).split("/")){
        if(part===".."&&parts.length&&parts.at(-1)!=="..")parts.pop();
        else if(part&&part!==".")parts.push(part);
      }
      const candidate=parts.join("/");
      if(parts[0]==="..")continue;
      if(files.includes(candidate))return candidate;
      const matches=files.filter(f=>f.toLowerCase()===candidate.toLowerCase());
      if(matches.length===1)return matches[0];
    }
  }
}

export interface SourceFile {
  file:string; source:string; revision:string; mainFile:string;
  positions:Array<{paragraphId:string; nodeId?:string; start:number; end:number}>;
}

/** A whole-file save already returns the mapping for the complete replacement.
 * If any part of the receipt is missing, let the normal guarded GET refresh it. */
export function savedFileIndex(before:SourceFile,source:string,paper:ProjectDocument,ack?:SaveAcknowledgement):SourceFile|undefined{
  const file=before.file,id="raw:"+file;
  if(!ack||ack.baseRevision!==before.revision||ack.savedRevision!==paper.revision||
    paper.project.mainFile!==before.mainFile||ack.sourceRanges?.length!==1)return;
  const range=ack.sourceRanges[0], pieces=ack.paragraphMap?.[id];
  if(!pieces||range.paragraphId!==id||range.file!==file||range.start!==0||range.end!==source.length||range.text!==source)return;
  const paragraphs=new Map(paper.paragraphs.filter(p=>p.file===file&&!p.emptySource).map(p=>[p.id,p]));
  const positions:SourceFile["positions"]=[];
  for(const {paragraphId,start,end,targetStart} of pieces){
    if(start===end)continue;
    const p=paragraphs.get(paragraphId);
    if(!p||targetStart||start<0||end>source.length||p.text!==source.slice(start,end))return;
    positions.push({paragraphId,nodeId:p.nodeId,start,end});
    paragraphs.delete(paragraphId);
  }
  if(paragraphs.size)return;
  return {...before,revision:paper.revision,source,positions};
}

/** Source spans count both characters of CRLF. Native text controls count one. */
export function sourceIndex(file:SourceFile) {
  const breaks:number[]=[];
  for(let i=file.source.indexOf("\r\n");i>=0;i=file.source.indexOf("\r\n",i+2))breaks.push(i);
  const view=(raw:number)=>{
    let lo=0,hi=breaks.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(breaks[mid]<raw)lo=mid+1;else hi=mid;
    }
    return raw-lo;
  };
  const positions=file.positions.map(p=>({...p,start:view(p.start),end:view(p.end)})).sort((a,b)=>a.start-b.start);
  const byId=new Map(file.positions.map(p=>[p.paragraphId,p]));
  function at(offset:number) {
    let lo=0,hi=positions.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(positions[mid].start<=offset)lo=mid+1;else hi=mid;
    }
    return positions[Math.max(0,lo-1)];
  }
  function locate(paper:ProjectDocument,jump:Partial<SourceJumpTarget>){
    // Search results and bookmarks already use textarea coordinates.
    // A structural comment supplies a byte-for-byte source span instead.
    if(jump.sourceOffset!==undefined)return jump.command?view(jump.sourceOffset):jump.sourceOffset;
    const node=paper.nodes.find(n=>n.id===jump.nodeId);
    const command=jump.command==="closing"?node?.sourceClosing:node?.sourceOpening;
    const p=jump.paragraphId?byId.get(jump.paragraphId):
      command?.file===file.file?command:file.positions.find(p=>p.nodeId===jump.nodeId);
    if(p)return view(Math.min(p.end,p.start+(jump.paragraphOffset??0)));
  }
  return {view,at,locate,byId};
}

// Keep untouched bytes, even in a mixed-line-ending checkout. Only the edited
// span adopts the surrounding file's line convention. Called at save time.
export function sourceForDisk(base:string,draft:string) {
  if(!base.includes("\r")||draft===base)return draft;
  const before=base.replace(/\r\n?/g,"\n"),after=draft.replace(/\r\n?/g,"\n");
  if(before===after)return base;
  let a=0,b=before.length,c=after.length;
  while(a<b&&a<c&&before[a]===after[a])a++;
  while(b>a&&c>a&&before[b-1]===after[c-1]){b--;c--}
  let rawA=a,rawB=b;
  for(let i=base.indexOf("\r\n");i>=0&&i<rawB;i=base.indexOf("\r\n",i+2)){
    if(i<rawA)rawA++;
    rawB++;
  }
  const ending=base.match(/\r\n?|\n/)?.[0]??"\n";
  return base.slice(0,rawA)+after.slice(a,c).replace(/\n/g,ending)+base.slice(rawB);
}
