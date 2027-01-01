import type {ProjectDocument} from "./types";

export type PdfRun={text:string;offset:number};

/** Match only a unique, literal run of prose containing the click. No
 * document-wide index on keystrokes, no guessing through TeX markup. */
export function pdfProseJump(paragraphs:ProjectDocument["paragraphs"],run:PdfRun){
  const {text,offset}=run;
  if(offset<0||offset>text.length||text.length>2048)return;
  const start=Math.max(0,offset-46),end=Math.min(text.length,offset+46);
  const sample=text.slice(start,end).trim();
  if(sample.length<22||!/[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(sample))return;
  const cursor=offset-start-(text.slice(start,end).length-text.slice(start,end).trimStart().length);
  if(cursor<0||cursor>sample.length)return;
  // PDF.js combines hard source wraps and runs of whitespace. A fixed
  // literal anchor skips unrelated paragraphs before checking word gaps.
  const words=sample.split(/\s+/);
  const anchor=words.reduce((a,b)=>a.length>b.length?a:b);
  const pattern=new RegExp(words.map(word=>word.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("\\s+"),"g");
  let result:{paragraphId:string;paragraphOffset:number}|undefined;
  for(const p of paragraphs){
    if(!p.text.includes(anchor))continue;
    pattern.lastIndex=0;
    for(let match=pattern.exec(p.text);match;match=pattern.exec(p.text)){
      if(result)return;
      let raw=0;
      for(let i=0;i<cursor;i++){
        if(/\s/.test(sample[i])){
          while(/\s/.test(match[0][raw]))raw++;
          while(i+1<cursor&&/\s/.test(sample[i+1]))i++;
        }else raw++;
      }
      result={paragraphId:p.id,paragraphOffset:match.index+raw};
      pattern.lastIndex=match.index+1;
    }
  }
  return result;
}
