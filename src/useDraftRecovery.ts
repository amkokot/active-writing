import {useEffect} from "react";
import type {SourceDraftCopy} from "./sourceRefresh";
import {useStableEvent} from "./useStableEvent";

/** Runs only for blocked drafts; no editor keystroke or normal sync polling. */
export function useDraftRecovery(copy:Omit<SourceDraftCopy,"id"|"createdAt">|undefined,
  recover:(copy:Omit<SourceDraftCopy,"id"|"createdAt">,revision:string)=>Promise<boolean>){
  const apply=useStableEvent(recover);
  const key=copy?JSON.stringify(copy):undefined;
  useEffect(()=>{
    if(!key)return;
    let cancelled=false, timer:ReturnType<typeof setTimeout>;
    const controller=new AbortController();
    const payload=JSON.parse(key);
    async function poll(){
      try{
        const response=await fetch("/api/paperfocus/internal-draft-recovery",{
          method:"POST",headers:{"Content-Type":"application/json"},body:key,signal:controller.signal});
        if(response.ok){
          const result=await response.json();
          if(!cancelled&&result.settle){
            if(await apply(payload,result.revision)) {
              await fetch("/api/paperfocus/internal-draft-recovery",{
                method:"POST",headers:{"Content-Type":"application/json"},
                body:JSON.stringify({...payload,acknowledgment:{copyId:result.copyId,revision:result.revision}})});
              return;
            }
          }
        }
      }catch{/* Disk/connection failure leaves the live draft and warning intact. */}
      if(!cancelled)timer=setTimeout(poll,5000);
    }
    timer=setTimeout(poll,1200);
    return()=>{cancelled=true;clearTimeout(timer);controller.abort();};
  },[key,apply]);
}
