import {useEffect,useState} from "react";
import {DesktopGit} from "./DesktopGit";

type Choice={id:string;name:string;linked?:boolean};

// A linked home owns a separate Git endpoint. Never send its commands to this one.
export function GitWorkspace({projectId,name}:{projectId:string;name:string}){
  const [choices,setChoices]=useState<Choice[]>([{id:projectId,name}]);
  const [selected,setSelected]=useState(projectId);
  const [error,setError]=useState("");
  const [listRequested,setListRequested]=useState(false);
  useEffect(()=>{
    // Let current-project status start before listing the other workspaces.
    if(!listRequested){
      const timer=setTimeout(()=>setListRequested(true),400);
      return ()=>clearTimeout(timer);
    }
    const ctrl=new AbortController();
    const load=async(path:string)=>{
      const response=await fetch("/api/paperfocus/"+path,{signal:ctrl.signal});
      if(!response.ok)throw Error();
      return response.json();
    };
    void Promise.allSettled([load("projects"),load("linked-workspaces")]).then(([local,linked])=>{
      if(ctrl.signal.aborted)return;
      const projects=new Map<string,Choice>([[projectId,{id:projectId,name}]]);
      if(local.status==="fulfilled")for(const item of local.value.projects??[])projects.set(item.id,{id:item.id,name:item.name});
      if(linked.status==="fulfilled")for(const item of linked.value.links??[]){
        if(!projects.has(item.projectId))projects.set(item.projectId,{id:item.projectId,name:item.name,linked:true});
      }
      if(local.status==="rejected"||linked.status==="rejected")setError("Some projects could not be listed.");
      setChoices([...projects.values()]);
    });
    return ()=>ctrl.abort();
  },[projectId,name,listRequested]);
  async function openLinked(){
    const tab=window.open("about:blank","_blank");
    if(!tab){setError("Allow this site to open the project in a new tab.");return}
    tab.opener=null;
    try{
      const response=await fetch("/api/paperfocus/linked-workspaces",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({projectId:selected})});
      const data=await response.json();
      if(!response.ok)throw Error(data.error||"Could not open this workspace.");
      const url=new URL(data.url);
      if(url.protocol!=="http:"||!["localhost","127.0.0.1","[::1]"].includes(url.hostname))throw Error("Expected a local Aw address.");
      url.hash="aw-git";tab.location.replace(url.href);
    }catch(reason){tab.close();setError((reason as Error).message)}
  }
  return <div className="git-workspace">
    <label onPointerEnter={()=>setListRequested(true)}>Project<select aria-label="Git project" onFocus={()=>setListRequested(true)} value={selected} onChange={e=>{setSelected(e.target.value);setError("")}}>
      {choices.map(c=><option key={c.id} value={c.id}>{c.name}{c.linked?" ↗":""}</option>)}
    </select></label>
    {error&&<p role="alert">{error}</p>}
    {choices.find(c=>c.id===selected)?.linked
      ? <button onClick={()=>void openLinked()}>Open Git in this project's window ↗</button>
      : <DesktopGit key={selected} projectId={selected}/>}
  </div>
}
