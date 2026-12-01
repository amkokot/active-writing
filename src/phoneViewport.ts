import {useEffect} from "react";
export function phoneViewportSize(innerHeight:number,height:number,top:number) {
 return {height:Math.max(1,Math.min(innerHeight,height)),keyboardInset:Math.max(0,innerHeight-height-top)};
}
/** VisualViewport events, never keystrokes; no server polling or manuscript updates. */
export function usePhoneViewport(enabled:boolean) {
 useEffect(()=>{
  if(!enabled)return;
  const view=window.visualViewport,root=document.documentElement;let frame=0;
  const measure=()=>{frame=0;if(view&&view.scale>1.02)return;const size=phoneViewportSize(window.innerHeight,view?.height??window.innerHeight,view?.offsetTop??0);
   root.style.setProperty('--phone-visible-height',`${size.height}px`);root.style.setProperty('--phone-visible-top',`${view?.offsetTop??0}px`);root.style.setProperty('--phone-keyboard-inset',`${size.keyboardInset}px`);
   root.dataset.phoneKeyboard=size.keyboardInset>120?'true':'false';
  };
  const update=()=>{if(!frame)frame=requestAnimationFrame(measure);};measure();
  view?.addEventListener('resize',update);view?.addEventListener('scroll',update);window.addEventListener('resize',update);
  return()=>{cancelAnimationFrame(frame);view?.removeEventListener('resize',update);view?.removeEventListener('scroll',update);window.removeEventListener('resize',update);root.style.removeProperty('--phone-visible-height');root.style.removeProperty('--phone-visible-top');root.style.removeProperty('--phone-keyboard-inset');delete root.dataset.phoneKeyboard;};
 },[enabled]);
}
