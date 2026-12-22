import {makeCommandReviewComment,makeReviewComment} from "./review.ts";
import type {ProjectDocument,SelectedPassage} from "./types.ts";

type SavedFile={file:string;source:string;revision:string;mainFile:string;positions:{paragraphId:string;start:number;end:number}[]};

// Textareas use LF offsets even when the file on disk uses CRLF.
export function comparisonComments(doc:ProjectDocument,saved:SavedFile,value:string,start:number,end:number){
 const result=sourceSelection(doc,saved,value,start,end,doc.project.mainFile);
 return result.command?[result.command]:result.spans.map(span=>makeReviewComment(doc,{},span));
}
export function sourceSelection(doc:ProjectDocument,saved:SavedFile,value:string,start:number,end:number,file:string){
 const normalize=(s:string)=>s.replace(/\r\n?/g,"\n");
 if(doc.revision!==saved.revision||saved.mainFile!==doc.project.mainFile||saved.file!==file||normalize(saved.source)!==value)
   throw Error("The manuscript changed. Select the passage again.");
 // Convert both ends in one pass for files containing mixed line endings.
 let a=start,b=end;
 if(value.length!==saved.source.length){
   for(let i=0;i<b;i++)if(saved.source[i]==="\r"&&saved.source[i+1]==="\n"){if(i<a)a++;b++;i++;}
 }
 const range=(p:{start:number;end:number})=>{
   if(a===b)return a>=p.start&&a<=p.end?{start:0,end:p.end-p.start}:undefined;
   const from=Math.max(a,p.start),to=Math.min(b,p.end);
   return from<to&&saved.source.slice(from,to).trim()?{start:from-p.start,end:to-p.start}:undefined;
 };
 const spans:SelectedPassage[]=[];
 for(const p of saved.positions){
   const span=range(p);
   if(!span)continue;
   const paragraph=doc.paragraphs.find(v=>v.id===p.paragraphId);
   if(!paragraph||paragraph.text!==saved.source.slice(p.start,p.end))throw Error("Select the passage again in the saved text.");
   spans.push({...span,paragraphId:paragraph.id,nodeId:paragraph.nodeId,text:paragraph.text.slice(span.start,span.end)});
   if(a===b)break;
 }
 if(spans.length)return {spans};
 for(const node of doc.nodes)for(const command of ["opening","closing"] as const){
   const p=command==="opening"?node.sourceOpening:node.sourceClosing;
   if(!p||p.file!==saved.file)continue;
   const span=range(p);
   if(span&&p.text===saved.source.slice(p.start,p.end))return {spans,command:makeCommandReviewComment(doc,{nodeId:node.id,command,file:p.file,value:p.text,...span})};
 }
 throw Error("Place the caret in a paragraph or heading, or select its text.");
}
