import {useEffect,useState} from "react";
import {workspaceWindowId} from "./windowMessages";

function reason(message?:string){
  if(!message)return undefined;
  if(/quota|storage is full/i.test(message))return "quota";
  if(/access is blocked|securityerror/i.test(message))return "blocked";
  if(/timeout|timed out/i.test(message))return "timeout";
  if(/conflict|both places/i.test(message))return "conflict";
  if(/version|revision|changed|different|moved/i.test(message))return "revision";
  if(/network|fetch/i.test(message))return "network";
  return /storage|recovery/i.test(message)?"storage":"other";
}
function size(area:"sessionStorage"|"localStorage"){
  try{
    const store=window[area];
    let chars=0;
    for(let i=0;i<store.length;i++){
      const key=store.key(i);
      if(key)chars+=key.length+(store.getItem(key)?.length??0);
    }
    return Math.ceil(chars/512);
  }catch{return undefined;}
}
type Health={project?:string;backend:string;browser?:string;indexed?:string;source?:string;
  comments?:string;notebook?:string;monitor?:string;refresh?:string;conflicts:number;pending:number};
export function useEditorHealth(h:Health){
  const [plain,setPlain]=useState<string>();
  useEffect(()=>{
    const receive=(e:Event)=>setPlain((e as CustomEvent<string>).detail);
    window.addEventListener("aw-plain-health",receive);
    return ()=>window.removeEventListener("aw-plain-health",receive);
  },[]);
  const {project,backend,browser,indexed,source,comments,notebook,monitor,refresh,conflicts,pending}=h;
  useEffect(()=>{
    if(!project || !["127.0.0.1","localhost","[::1]"].includes(location.hostname))return;
    const warning=browser||plain||indexed;
    const report=()=>{
      const body=JSON.stringify({tab:workspaceWindowId,project,backend,pending,conflicts,
        conflict:conflicts?"conflict":undefined,source:reason(source),browser:reason(browser),indexed:reason(indexed),
        comments:reason(comments),notebook:reason(notebook),monitor:reason(monitor),refresh:reason(refresh),plain:reason(plain),
        area:warning?.includes("this tab's cache")?"session":warning?.includes("shared browser cache")?"shared":undefined,
        writeKB:Number(warning?.match(/(\d+) KB write/)?.[1])||undefined,
        sessionKB:warning?size("sessionStorage"):undefined,localKB:warning?size("localStorage"):undefined});
      void fetch("/api/paperfocus/editor-health",{method:"POST",headers:{"Content-Type":"application/json"},body,
        signal:AbortSignal.timeout(6000)}).then(r=>r.text()).catch(()=>{});
    };
    const timer=setTimeout(report,warning||source||comments||notebook||conflicts?100:900);
    const interval=setInterval(report,60000);
    return ()=>{clearTimeout(timer);clearInterval(interval);};
  },[project,backend,browser,indexed,source,comments,notebook,monitor,refresh,plain,conflicts,pending]);
}
