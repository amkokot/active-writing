import { useEffect, useRef, useState } from "react";
import { GitBranch, Mail, X } from "lucide-react";
import { GitWorkspace } from "./GitWorkspace";
import "./NotebookViews.css";

export function ResearchInbox({ project, name }: { project: string; name?: string }) {
  const [git,setGit]=useState(false);
  const gitTab=useRef(git);
  gitTab.current=git;
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    if(project==="workspace")return;
    const key="aw-inbox-panel-v1";
    try{
      const saved=JSON.parse(sessionStorage.getItem(key)??"null");
      sessionStorage.removeItem(key);
      if(saved?.project===project&&!location.hash){
        if(!saved.git)setActive(true);
        setGit(saved.git===true);
        panel.current?.showModal();
      }
    }catch{/* Optional tab state. */}
    function store(){
      try{
        if(panel.current?.open)sessionStorage.setItem(key,JSON.stringify({project,git:gitTab.current}));
        else sessionStorage.removeItem(key);
      }catch{/* Optional tab state. */}
    }
    window.addEventListener("pagehide",store);
    return ()=>window.removeEventListener("pagehide",store);
  },[project]);
  useEffect(()=>{
    function openGit(){
      if(project==="workspace"||location.hash!=="#aw-git")return;
      history.replaceState(history.state,"",location.pathname+location.search);
      setGit(true);
      panel.current?.showModal();
    }
    openGit();
    window.addEventListener("hashchange",openGit);
    return ()=>window.removeEventListener("hashchange",openGit);
  },[project]);
  const viewer = useRef<HTMLIFrameElement>(null);
  const syncTheme=()=>{
    viewer.current?.contentWindow?.postMessage({type:"aw-theme",theme:document.documentElement.dataset.theme==="dark"?"dark":"light"},location.origin);
  };
  useEffect(()=>{
    const observer=new MutationObserver(syncTheme);
    observer.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
    return ()=>observer.disconnect();
  },[]);
  const key = "aw-inbox-opened/" + project;
  const [active, setActive] = useState(
    () =>
      localStorage.getItem(key) === "1" ||
      Object.keys(localStorage).some((k) => k.startsWith("aw-watch-v1/")),
  );
  const [changed, setChanged] = useState(false);
  useEffect(()=>{
    if(active)return;
    const ctrl=new AbortController();
    void fetch("/api/paperfocus/inbox-settings",{signal:ctrl.signal})
      .then(r=>r.ok?r.json():undefined).then(v=>{if(v?.repositories?.length)setActive(true)})
      .catch(()=>{});
    return ()=>ctrl.abort();
  },[active]);
  const [badge, setBadge] = useState("");
  useEffect(() => {
    if (!badge) return;
    const original =
      document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const icon = document.createElement("link");
    icon.rel = "icon";
    icon.type = "image/png";
    icon.href = badge;
    if (original) original.replaceWith(icon);
    else document.head.append(icon);
    return () => {
      if (original) icon.replaceWith(original);
      else icon.remove();
    };
  }, [badge]);
  const [count, setCount] = useState(0);
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (
        event.origin !== location.origin ||
        event.source !== viewer.current?.contentWindow
      )
        return;
      if (
        event.data?.type === "research-unread" &&
        Number.isSafeInteger(event.data.count)
      ) {
        const { icon, count, changed } = event.data;
        if (
          typeof icon === "string" &&
          icon.length < 32000 &&
          icon.startsWith("data:image/png;base64,")
        )
          setBadge(count || changed ? icon : "");
        setCount(event.data.count);
        setChanged(event.data.changed === true);
      }
    }
    function refresh() {
      viewer.current?.contentWindow?.postMessage(
        "refresh-inbox",
        location.origin,
      );
    }
    function added(e: StorageEvent) {
      if (e.key?.startsWith("aw-watch-v1/") && e.newValue) setActive(true);
    }
    window.addEventListener("storage", added);
    window.addEventListener("message", receive);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", added);
      window.removeEventListener("message", receive);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return (
    <>
      {name&&<button type="button" className="research-inbox-trigger aw-git-trigger"
        aria-label="Open project Git" aria-haspopup="dialog" aria-keyshortcuts="Alt+G"
        title="Git · Pull, review and push · Alt+G"
        onClick={()=>{setGit(true);panel.current?.showModal()}}>
        <GitBranch size={16} aria-hidden="true"/>
      </button>}
      <a
        aria-keyshortcuts="Alt+I" className="research-inbox-trigger"
        href="/ResearchInbox.html?awEditor=1"
        aria-haspopup="dialog"
        title={`Research inbox${changed ? " · New activity" : ""}${count ? " · "+count+" unread" : ""} · Alt+I · Ctrl-click to open in a new tab`}
        aria-label={`Research inbox, ${count} unread${changed ? ", new activity" : ""}`}
        onClick={(event) => {
          if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
          event.preventDefault();
          localStorage.setItem(key, "1");
          setActive(true);
          panel.current?.showModal();
          viewer.current?.contentWindow?.postMessage(
            "open-inbox",
            location.origin,
          );
        }}
      >
        <Mail size={16} aria-hidden="true" />
        {changed && <span aria-hidden="true" className="inbox-activity" />}
        {count>0 && <span aria-hidden="true" className="inbox-unread">{count>99?"99+":count}</span>}
      </a>
      <dialog
        ref={panel}
        onClose={()=>setGit(false)}
        className="aw-inbox-dialog"
        aria-label="Research inbox"
        style={{
          width: "min(1100px,94vw)",
          height: "min(800px,90vh)",
          padding: 0,
          border: 0,
          borderRadius: 16,
          background: "var(--paper)",
          color: "var(--ink)",
        }}
      >
        <button
          className="chrome-hide-button"
          style={{ position: "absolute", right: 10, top: 6 }}
          aria-label="Close inbox"
          onClick={() => panel.current?.close()}
        >
          <X size={16} />
        </button>
        <nav className="notebook-tabs inbox-tools" aria-label="Inbox tools">
          <button aria-pressed={!git} onClick={()=>{setActive(true);setGit(false)}}><Mail size={14}/>Inbox</button>
          <button aria-pressed={git} disabled={!name} onClick={()=>setGit(true)}><GitBranch size={14}/>Git</button>
        <a
          href="/ResearchInbox.html?awEditor=1"
          target="_blank"
          rel="noopener noreferrer"
        >
          Open inbox in new tab ↗
        </a>
        </nav>
        {git&&<GitWorkspace projectId={project} name={name??project}/>}
        {active && (
          <iframe
            ref={viewer}
            onLoad={syncTheme}
            title="Research notes"
            style={{
              width: "100%",
              height: "calc(100% - 42px)",
              display:git?"none":"block",
              border: 0,
            }}
            src={"/ResearchInbox.html?project=" + encodeURIComponent(project)}
          />
        )}
      </dialog>
    </>
  );
}
