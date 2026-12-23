import { createContext } from "react";
import type { ChromePreferences } from "./chromePreferences";

type Colors = { paper: string; ink: string; dark: boolean };
export const PdfColors = createContext<Colors | undefined>(undefined);
function pair(paper:string, ink:string, nightPaper:string, nightInk:string) {
  return {light:{paper,ink,dark:false},dark:{paper:nightPaper,ink:nightInk,dark:true}};
}
export const paperColors: Record<ChromePreferences["palette"],ReturnType<typeof pair>> = {
  Classic: pair("#fffefa","#24211e","#24262b","#e7e5e0"),
  Studio: pair("#ffffff","#202124","#1e1e1e","#dcdcdc"),
  Solar: pair("#fffaf0","#362f2a","#252322","#efe8dd"),
  Fjord: pair("#fafbfe","#252d40","#202531","#e2e8f4"),
  Grove: pair("#fbfcfa","#26312c","#1e2523","#e2ebe5"),
  Contrast: pair("#ffffff","#000000","#000000","#ffffff"),
};

// Keep the original dark filter's chroma contribution, mapping the gray
// axis from black to ink and white to paper, including antialiased edges.
export function paperMatrix({paper,ink,dark}:Colors) {
  const channel=(hex:string,i:number)=>parseInt(hex.slice(1+i*2,3+i*2),16)/255;
  const rows=[0,1,2].map(i=>{
    const start=channel(ink,i), slope=channel(paper,i)-start;
    const rgb=dark ? [.30,.36,.34].map((w,j)=>(i===j?.6:0)+(slope-.6)*w)
      : [0,1,2].map(j=>i===j?slope:0);
    return [...rgb,0,start].join(" ");
  });
  return [...rows,"0 0 0 1 0"].join(" ");
}
