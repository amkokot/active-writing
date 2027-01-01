import type {ProjectDocument,AttentionTask,PreviewMode} from "./types";
import type {StudyTool} from "./manuscriptStudy";
export type PdfSpot={page:number;y:number;x:number};
export type Place={name:string;id?:string;file?:string;offset?:number;mode:PreviewMode;compare:boolean;comment?:string;pdf?:PdfSpot;zoom?:number;editorZoom?:number;
  format?:"pdf"|"reading";earlier?:string;left?:import("./panePosition").Place;lock?:boolean;paragraphHint?:string};
export type ReadingData={doc:ProjectDocument;tasks:AttentionTask[];edits:Record<string,string>;place:Place;restore:(place:Place)=>Promise<boolean>;locate:(id:string)=>Promise<boolean>;comment:(t:AttentionTask)=>void;copyTex:(pin?:boolean,selection?:ReturnType<typeof import("./components/PdfCommentAction").pickPdfSelection>)=>void;wording:(id:string,text:string,unlock?:string)=>Promise<void>};
export type ReadingRequest={which:StudyTool;query:string;data:ReadingData};
export function mainPane(){
  return Array.from(document.querySelectorAll<HTMLElement>(".pdf-continuous-scroll")).filter(p=>p.offsetWidth&&!p.closest(".revision-pane,.pdf-reference-pane")).at(-1);
}
export function pdfSpot(pane=mainPane()):PdfSpot|undefined{
  const detail:{at?:PdfSpot}={};pane?.dispatchEvent(new CustomEvent("aw-pdf-position",{detail}));return detail.at;
}
export function restorePdf(at:PdfSpot){
  let tries=0;
  const tick=()=>{
    const pane=mainPane();
    if(!pane||!pdfSpot(pane)){if(++tries<40)setTimeout(tick,100);return}
    pane.dispatchEvent(new CustomEvent("aw-pdf-restore",{detail:at}));
  };
  setTimeout(tick,100);
}
