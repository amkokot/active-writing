import {useId} from "react";
import {TriangleAlert,X} from "lucide-react";

export function BuildWarning({message}:{message:string}){
 const id=useId();
 return <>
   <button type="button" className="build-issue" title={message} aria-label="Show compilation warning" popoverTarget={id}><TriangleAlert size={14}/></button>
   <div popover="auto" id={id} className="build-message" onKeyDown={e=>e.stopPropagation()}>
     <button type="button" aria-label="Dismiss compilation warning" popoverTarget={id} popoverTargetAction="hide"><X size={14}/></button>
     {message}
   </div>
 </>;
}
