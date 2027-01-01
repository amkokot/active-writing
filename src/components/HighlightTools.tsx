import {type ReactNode} from "react";
import {MessageSquareText,Pin,Search} from "lucide-react";

export function HighlightTools({comment,selection,origin,children}:{
  comment:()=>void; selection:()=>string; origin:()=>{id?:string;file?:string;offset?:number}; children?:ReactNode;
}){
  return <>
    <button className="highlight-comment" aria-label="Comment on selection" aria-keyshortcuts="Control+M" data-hint="Comment · Ctrl+M" onClick={comment}><MessageSquareText size={11}/>Comment</button>
    <button aria-label="Find notation" aria-keyshortcuts="Control+Shift+F" data-hint="Find notation · Ctrl+Shift+F"
      onClick={()=>window.dispatchEvent(new CustomEvent("aw-source-tools",{detail:{tool:"notation",selection:selection()}}))}><Search size={14}/></button>
    {children}
    <button aria-label="Pin to math shelf" aria-keyshortcuts="Control+Shift+Y" data-hint="Keep in view · Ctrl+Shift+Y"
      onClick={()=>window.dispatchEvent(new CustomEvent("aw-pin",{detail:{pin:{text:selection(),title:"Passage",...origin()}}}))}><Pin size={13}/></button>
  </>;
}
