import {createContext,useContext,useEffect,useRef} from "react";
import type {Preference} from "../comparisonPreference";

export const Preferences=createContext<{selected:Set<string>;toggle:(p:Preference)=>void}|null>(null);

// Wait for a possible second click so PDF inverse search and text selection
// do not create review comments.
export function usePreferenceClick(){
  const context=useContext(Preferences);
  const timer=useRef<number|undefined>(undefined);
  const cancel=()=>window.clearTimeout(timer.current);
  useEffect(()=>cancel,[]);
  return {context,cancel,click:(p:Preference)=>{
    cancel();
    timer.current=window.setTimeout(()=>context?.toggle(p),500);
  }};
}
export function PreferredMark({choice,text}:{choice:Preference;text:string}){
  const {context,click,cancel}=usePreferenceClick();
  const selected=context?.selected.has(choice.key)??false;
  return <mark role="button" aria-pressed={selected} tabIndex={0} data-side={choice.side}
    data-column={choice.start} onMouseDown={e=>{if(e.detail>1)cancel();}}
    aria-label={(selected?"Remove preference for ":"Prefer ")+text}
    onClick={e=>{
      cancel();
      if(e.detail<2&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey&&window.getSelection()?.isCollapsed)click(choice);
    }}
    onKeyDown={e=>{if(!e.repeat&&(e.key==="Enter"||e.key===" ")){e.preventDefault();cancel();context?.toggle(choice);}}}
    >{text}</mark>;
}
