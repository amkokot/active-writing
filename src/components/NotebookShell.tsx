import { useEffect, Suspense, useState, useLayoutEffect, useMemo, useRef, startTransition } from "react";
import { createPortal } from "react-dom";
import { BookOpen, ChartSpline, Activity, Library, GitBranch } from "lucide-react";
import { ExperimentMonitor } from "./ExperimentMonitor";
import { GitWorkspace } from "./GitWorkspace";
import type { Props } from "./ResearchNotebook";

const load = () => import("./ResearchNotebook");
export const warmNotebook = () => { void load().catch(()=>undefined); };

const tabs = [
  ["notes","Notes",BookOpen],["displays","Displays",ChartSpline],["experiments","Experiments",Activity],
  ["library","Library",Library],["git","Git",GitBranch]
] as const;
export type NotebookView = Exclude<typeof tabs[number][0],"git">;

// Keep the controls available even on a cold load of the research tools.
export function NotebookShell(props: Omit<Props,"notebookTab"|"setNotebookTab">) {
  const {id,name}=props.document.project;
  const [utility,setUtility]=useState<"git"|"experiments">();
  const git=utility==="git";
  const [view,setView]=useState<NotebookView>("notes");
  const [Body,setBody]=useState<typeof import("./ResearchNotebook").ResearchNotebook>();
  const [failed,setFailed]=useState(false);
  const requested=useRef(props.notesRequest);
  useLayoutEffect(()=>{
    if(requested.current!==props.notesRequest){
      requested.current=props.notesRequest;
      setUtility(undefined);
      setView("notes");
    }
  },[props.notesRequest]);
  useEffect(()=>{
    if(utility||Body)return;
    let cancelled=false;
    load().then(module=>{
      if(!cancelled)startTransition(()=>setBody(()=>module.ResearchNotebook));
    }).catch(()=>{if(!cancelled)setFailed(true)});
    return ()=>{cancelled=true};
  },[utility,Body]);
  function choose(tab:NotebookView|"git"){
    setUtility(tab==="git"||tab==="experiments"?tab:undefined);
    if(tab==="git"||tab==="experiments")return;
    if(tab==="displays"&&props.entry&&props.collapsedIds.includes(props.entry.id)&&!props.entry.filed)
      props.onToggle(props.entry,true);
    setView(tab);
  }
  const nav=<nav className="notebook-tabs" aria-label="Notebook views">{tabs.map(([key,label,Icon])=>
    <button key={key} title={key==="git"?"Git · Alt+G from anywhere":label} aria-label={label}
      aria-pressed={(utility??view)===key} onClick={()=>choose(key)}><Icon size={15}/><span>{label}</span></button>)}</nav>;
  // Preserve drafts when switching to Git. Reuse the existing subtree on a tab click.
  const body=useMemo(()=>Body&&<Body {...props} notebookTab={view} setNotebookTab={setView}/>,[props,view,Body]);
  return <section className="research-notebook-pane">
    {props.tabsHost?createPortal(nav,props.tabsHost):nav}
    {git&&<GitWorkspace projectId={id} name={name}/>}
    {utility==="experiments"&&<ExperimentMonitor projectId={id} onNotebook={entryId=>{
      const target=props.allEntries.find(item=>item.id===entryId);
      if(!target)return false;
      setUtility(undefined);setView("notes");
      void props.onNavigatePhase(target);
      return true;
    }}/>}
    <div hidden={!!utility} style={{display:utility?"none":"contents"}}>
      <Suspense fallback={<p role="status">Opening notebook…</p>}>{body??<p role="status">{failed?"Refresh to reload notes. Git is still available.":"Opening notebook…"}</p>}</Suspense>
    </div>
  </section>;
}
