import { useEffect, useRef, useState } from "react";
import { Activity, RefreshCw } from "lucide-react";
import { monitorAge, monitorProgress, type MonitoredExperiment } from "../experimentMonitor";

interface MonitorRun extends MonitoredExperiment {projectId?:string;projectName?:string;projectUrl?:string;openLinked?:boolean}
interface Snapshot { runs: MonitorRun[]; projects?:Array<{id:string;name:string}>; unavailable: number; truncated: boolean; directory: string }
export function ExperimentMonitor({ projectId, onNotebook }: { projectId: string; onNotebook: (id: string) => boolean }) {
  const [snapshot, setSnapshot] = useState<Snapshot>(), [error, setError] = useState("");
  const [filter, setFilter] = useState("all"), [paused, setPaused] = useState(false);
  const [clock, setClock] = useState(Date.now());
  const refresh = useRef<() => void>(() => undefined);
  useEffect(() => {
    let stopped = false, busy = false, etag = "", timer: ReturnType<typeof setTimeout>;
    let working = true;
    const controller = new AbortController();
    setSnapshot(undefined); setError("");
    async function load() {
      clearTimeout(timer);
      if (stopped || busy || document.visibilityState === "hidden") return;
      busy = true;
      try {
        const response = await fetch(`/api/paperfocus/experiments/monitor?${new URLSearchParams({ projectId,scope:'all' })}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]), headers: etag ? { "If-None-Match": etag } : {},
        });
        if (response.status !== 304) {
          const value = await response.json();
          if (!response.ok) throw new Error(value.error || "Progress could not be loaded.");
          if(value.scope!=='all-projects')throw new Error('Restart this Aw view to load the all-project experiment monitor.');
          etag = response.headers.get("etag") ?? ""; working = value.runs.some((run: MonitoredExperiment) => run.status === "working");
          if (!stopped) setSnapshot(value);
        }
        if (!stopped) { setError(""); setClock(Date.now()); }
      } catch (reason) { if (!stopped) setError((reason as Error).message); }
      finally { busy = false; if (!stopped && !paused) timer = setTimeout(() => void load(), working ? 5000 : 30000); }
    }
    refresh.current = () => void load();
    const visible = () => { if (!paused && document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", visible);
    void load();
    return () => { stopped = true; controller.abort(); clearTimeout(timer); document.removeEventListener("visibilitychange", visible); };
  }, [projectId, paused]);
  const runs = snapshot?.runs.filter(run => filter === "all" || run.projectId === (filter==='current'?projectId:filter)) ?? [];
  const active=runs.filter(run=>run.status==='working'),finished=runs.filter(run=>run.status!=='working');
  const runKey=(run:MonitorRun)=>`${run.projectId??projectId}:${run.location}:${run.id}`;
  return <section className="experiment-monitor" aria-label="Experiment monitor">
    <header><span><Activity size={16}/>Experiments</span><select aria-label="Filter experiments by project" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All projects</option><option value="current">This project</option>{snapshot?.projects?.filter(p=>p.id!==projectId).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><button aria-pressed={paused} onClick={() => setPaused(!paused)}>{paused ? "Resume" : "Pause"}</button><button aria-label="Refresh experiment progress" title="Refresh progress" onClick={() => refresh.current()}><RefreshCw size={14}/></button></header>
    <p className="monitor-caption">Latest saved reports. Desktop runs reflect the most recent sync; silence does not mean a run failed.</p>
    {error && <p role="status">{error} Previous reports stay visible.</p>}
    {!snapshot && !error && <p>Loading progress…</p>}
    {snapshot && !runs.length && <div className="monitor-empty"><h3>{snapshot.runs.length ? "No matching runs" : "No experiments reported yet"}</h3><p>Notebook runs appear here automatically. Standalone simulations can use the small Python helper below.</p></div>}
    {snapshot&&runs.length>0&&<div className="monitor-active"><h3>In progress <span>{active.length}</span></h3>{!active.length&&<p className="monitor-caption">No runs in progress.</p>}{active.map(run=><Run key={runKey(run)} run={run} now={clock} currentProject={projectId} onNotebook={onNotebook}/>)}</div>}
    {finished.length>0&&<details className="monitor-finished"><summary>Finished <span>{finished.length}</span></summary>{finished.map(run=><details className={`monitor-finished-run is-${run.status}`} key={runKey(run)}><summary><strong>{run.title}</strong><span>{run.projectName} · {run.status==='complete'?'Complete':run.status==='failed'?'Failed':'Stopped'} · {monitorAge(run,clock)}</span></summary><Run run={run} now={clock} currentProject={projectId} onNotebook={onNotebook}/></details>)}</details>}
    {snapshot && (snapshot.unavailable > 0 || snapshot.truncated) && <p className="monitor-caption">{snapshot.truncated ? "Showing a bounded selection of recent indexed runs. " : ""}{snapshot.unavailable ? `${snapshot.unavailable} reports or projects are unavailable or still arriving.` : ""} Complete evidence stays in the notebooks and saved run files.</p>}
    <details className="monitor-instructions"><summary>Connect a simulation</summary><p>Use <code>awMonitor info</code> with the experiment’s owning project, then wrap its normal command once with <code>awWatch.py</code>. No extra package or server is needed to report progress. Registered projects appear here together; desktop reports arrive through sync.</p><p>Updates are limited to one every two seconds. Complete arrays, plots and conclusions belong in the owning notebook.</p></details>
  </section>;
}
function Run({ run, now, currentProject, onNotebook }: { run: MonitorRun; now: number; currentProject:string; onNotebook: (id: string) => boolean }) {
  const [metric, setMetric] = useState("");
  const keys = Object.keys(run.metrics ?? {}), selected = keys.includes(metric) ? metric : keys[0];
  const values = (run.history ?? []).map(point => point.metrics[selected]).filter(value => Number.isFinite(value));
  const lo = Math.min(...values), span = Math.max(...values) - lo || 1;
  const points = values.map((value, i) => `${i * 160 / Math.max(1, values.length - 1)},${35 - (value - lo) / span * 30}`).join(" ");
  const ratio = monitorProgress(run);
  const [linkError, setLinkError] = useState("");
  const notebookUrl=new URLSearchParams({awProject:run.projectId??currentProject,awPanel:'notebook',awNotebook:run.notebookId??'',awFormat:'reading',...(run.cellId?{awCell:run.cellId}:{})});
  const href=`${run.projectUrl??''}?${notebookUrl}`;
  return <article className={`monitor-run is-${run.status}`}>
    <header><strong>{run.title}</strong><span>{run.status === "working" ? "In progress · last report" : run.status === "complete" ? "Complete" : run.status === "failed" ? "Failed" : "Stopped"}</span></header>
    <div className="monitor-project">{run.projectName}</div>
    <div className="monitor-timing"><span>{run.location === "paired-device" ? "Desktop" : "This device"} · updated {monitorAge(run, now)}</span>{ratio !== undefined && <span>{Math.round(ratio * 100)}% · {run.completed} / {run.total}</span>}</div>
    {ratio !== undefined ? <progress aria-label={`Progress: ${run.title}`} value={ratio} max={1}/> : run.status === "working" && <small>Progress not reported</small>}
    {run.message && <p>{run.message}</p>}
    {keys.length > 0 && <details className="monitor-metric-details"><summary>Metrics · {keys.slice(0,3).map(key=>`${key} ${Number(run.metrics![key].toPrecision(4))}`).join(' · ')}</summary><div className="monitor-metrics"><dl>{Object.entries(run.metrics!).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{Number(value.toPrecision(5)).toLocaleString(undefined, { maximumSignificantDigits: 5 })}</dd></div>)}</dl>{values.length > 1 && <figure><select aria-label={`Metric history for ${run.title}`} value={selected} onChange={event => setMetric(event.target.value)}>{keys.map(key => <option key={key}>{key}</option>)}</select><svg viewBox="0 0 160 40" role="img" aria-label={`Recent ${selected} samples, minimum ${lo}, maximum ${Math.max(...values)}`}><polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5"/></svg><figcaption>Recent samples</figcaption></figure>}</div></details>}
    {run.logs?.length ? <details><summary>Recent messages · {run.logs.length}</summary><pre>{run.logs.join("\n")}</pre></details> : null}
    {run.notebookId && <a className="monitor-notebook" href={href} target="_blank" rel="noopener noreferrer" onClick={event=>{
      if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      if(!run.projectId||run.projectId===currentProject){event.preventDefault();setLinkError(onNotebook(run.notebookId!)?'':'This notebook is not present in the current copy yet.');return;}
      if(run.openLinked){event.preventDefault();const tab=window.open('about:blank','_blank');if(!tab){setLinkError('Allow a new tab to open this notebook.');return;}tab.opener=null;
       void fetch('/api/paperfocus/linked-workspaces',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectId:run.projectId})}).then(async response=>{const value=await response.json();if(!response.ok)throw Error(value.error||'Project could not be opened');const url=new URL(value.url);url.search=notebookUrl.toString();tab.location.replace(url.href);}).catch(reason=>{tab.close();setLinkError((reason as Error).message);});
      }
    }}>Open notebook →</a>}
    {linkError && <p role="status">{linkError}</p>}
  </article>;
}
