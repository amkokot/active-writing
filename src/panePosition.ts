import {useLayoutEffect,useRef} from "react";

export type Place={fraction:number;left:number;top:number;extent:number;pageFraction?:number};
export function capture(pane:HTMLElement):Place{
  const extent=Math.max(1,pane.scrollHeight-pane.clientHeight);
  return {fraction:pane.scrollTop/extent,left:pane.scrollLeft,top:pane.scrollTop,extent,
    pageFraction:pane.dataset.pageCount?pane.scrollTop/pane.scrollHeight:undefined};
}
export function restore(pane:HTMLElement,place:Place,first=false){
  const extent=Math.max(0,pane.scrollHeight-pane.clientHeight);
  pane.scrollTop=!first&&place.extent===extent?place.top:
    pane.dataset.pageCount&&place.pageFraction!==undefined?place.pageFraction*pane.scrollHeight:place.fraction*extent;
  if(!first)pane.scrollLeft=place.left;
}
export const previewSelector=".preview-dock .pdf-continuous-scroll,.preview-dock .preview-canvas";
const editorSelector=".editing-surface .manuscript-scroll,.editing-surface .plain-source-input textarea";
export function usePanePosition(identity:string,view:string,format:string,editor:string){
  const stage=useRef<HTMLDivElement>(null);
  const places=useRef(new Map<string,Place>());
  const pending=useRef(false);
  const source="editor/"+editor,preview="preview/"+format;
  useLayoutEffect(()=>{places.current.clear();pending.current=false},[identity]);
  function remember(){
    const current=stage.current;if(!current)return;
    const earlier=current.querySelector<HTMLElement>(".revision-pane");
    const copy=earlier?.querySelector<HTMLElement>(".pdf-continuous-scroll,.aw-diff");
    if(earlier?.dataset.place&&copy?.clientHeight)places.current.set(earlier.dataset.place,capture(copy));
    for(const [selector,key] of [[previewSelector,preview],[editorSelector,source]]){
      const pane=current.querySelector<HTMLElement>(selector);
      if(pane?.clientHeight&&getComputedStyle(pane).visibility!=="hidden")places.current.set(key,capture(pane));
    }
    pending.current=true;
  }
  useLayoutEffect(()=>{
    const current=stage.current;
    if(!current||!pending.current)return;
    pending.current=false;
    const targets:[string,Place,boolean][]=[];
    if(view.startsWith("edit")){
      const pos=places.current.get(source)??places.current.get(preview);
      if(pos)targets.push([editorSelector,pos,!places.current.has(source)]);
    }
    const right=places.current.get(preview);
    if(right&&!view.endsWith("hidden"))targets.push([previewSelector,right,false]);
    if(!targets.length)return;
    let frame=0;
    function apply(){
      for(let i=targets.length-1;i>=0;i--){
        const [selector,pos,first]=targets[i],pane=current!.querySelector<HTMLElement>(selector);
        if(!pane?.clientHeight||pane.matches("textarea:read-only")||pane.dataset.pageCount&&!pane.querySelector("canvas"))continue;
        if(!pane.classList.contains("block-reel"))restore(pane,pos,first);
        targets.splice(i,1);
      }
      current!.dispatchEvent(new Event("compare-align"));
      if(!targets.length)observer.disconnect();
    }
    const observer=new MutationObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(apply)});
    observer.observe(current,{childList:true,subtree:true,attributes:true,attributeFilter:["readonly"]});
    frame=requestAnimationFrame(apply);
    const stop=()=>{observer.disconnect();cancelAnimationFrame(frame)};
    const timer=setTimeout(stop,8000);
    return ()=>{clearTimeout(timer);stop()};
  },[identity,view,preview,source]);
  return {stage,remember,places,preview};
}
