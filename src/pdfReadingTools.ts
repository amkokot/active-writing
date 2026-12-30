import {mainPane,pdfSpot,type PdfSpot} from "./readingContext";
const historyMap=new WeakMap<HTMLElement,{back:PdfSpot[];forward:PdfSpot[]}>();
function history(pane:HTMLElement){
  let h=historyMap.get(pane);
  if(!h){h={back:[],forward:[]};historyMap.set(pane,h)}
  return h;
}
export function rememberLink(pane:HTMLElement){
  const at=pdfSpot(pane);if(!at)return;
  const h=history(pane);
  h.back.push(at);if(h.back.length>60)h.back.shift();h.forward=[];
}
export function travel(forward:boolean,pane=mainPane()){
  if(!pane)return false;
  const h=history(pane),at=pdfSpot(pane);
  const target=(forward?h.forward:h.back).pop();
  if(!target||!at)return false;
  (forward?h.back:h.forward).push(at);
  pane.dispatchEvent(new CustomEvent("aw-pdf-restore",{detail:target}));return true;
}
let stop:(()=>void)|undefined;
export function pdfGesture(mode:"crop"|"pointer",notice:(s:string)=>void){
  stop?.();
  const pane=mainPane();if(!pane)return;
  const el=document.createElement("div");
  el.className="aw-pdf-gesture "+mode;
  const area=document.createElement("i");el.append(area);
  document.body.append(el);
  const root=pane.getBoundingClientRect();
  Object.assign(el.style,{left:root.left+"px",top:root.top+"px",width:root.width+"px",height:root.height+"px"});
  const finish=()=>{el.remove();clearTimeout(timer);window.removeEventListener("keydown",key,true);window.removeEventListener("resize",finish);window.removeEventListener("blur",finish);stop=undefined};
  const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();finish()}};
  const timer=setTimeout(finish,90000);
  stop=finish;window.addEventListener("keydown",key,true);window.addEventListener("resize",finish);window.addEventListener("blur",finish);
  type Drag={canvas:HTMLCanvasElement;box:DOMRect;x:number;y:number};
  let drag:Drag|undefined;
  const coords=(e:PointerEvent,d:Drag)=>{
    const x=Math.min(d.box.right,Math.max(d.box.left,e.clientX)),y=Math.min(d.box.bottom,Math.max(d.box.top,e.clientY));
    return {x:Math.min(x,d.x),y:Math.min(y,d.y),w:Math.abs(x-d.x),h:Math.abs(y-d.y)};
  };
  el.onpointerdown=e=>{
    if(mode==="pointer"){finish();return}
    for(const canvas of pane.querySelectorAll<HTMLCanvasElement>("[data-pdf-page] canvas")){
      const box=canvas.getBoundingClientRect();
      if(canvas.width&&canvas.height&&e.clientX>=box.left&&e.clientX<box.right&&e.clientY>=box.top&&e.clientY<box.bottom){
        drag={canvas,box,x:e.clientX,y:e.clientY};el.setPointerCapture(e.pointerId);break;
      }
    }
  };
  el.onpointermove=e=>{
    if(mode==="pointer"){area.style.transform="translate("+(e.clientX-root.left)+"px,"+(e.clientY-root.top)+"px)";area.hidden=false}
    else if(drag){
      const {x,y,w,h}=coords(e,drag);
      Object.assign(area.style,{left:x-root.left+"px",top:y-root.top+"px",width:w+"px",height:h+"px"});
    }
  };
  area.hidden=mode==="pointer";
  el.onpointercancel=finish;
  el.onpointerup=e=>{
    if(!drag)return;
    const {box,canvas}=drag,{x,y,w,h}=coords(e,drag);
    finish();if(w<5||h<5)return;
    const sx=canvas.width/box.width,sy=canvas.height/box.height,out=document.createElement("canvas");
    out.width=Math.round(w*sx);out.height=Math.round(h*sy);
    out.getContext("2d")?.drawImage(canvas,(x-box.left)*sx,(y-box.top)*sy,out.width,out.height,0,0,out.width,out.height);
    out.toBlob(blob=>{
      if(!blob){notice("Could not capture this area.");return}
      const download=()=>{const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="figure.png";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
      if(!window.ClipboardItem||!navigator.clipboard?.write){download();return}
      void navigator.clipboard.write([new ClipboardItem({"image/png":blob})]).then(()=>notice("Copied image."),download);
    });
  };
}
