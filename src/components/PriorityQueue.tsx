import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { ListTodo, Check } from "lucide-react";
import { attentionThreads, queueColorVariables, queueWarmth } from "../attention";
import { useDismissibleLayer } from "../useDismissibleLayer";
import { AttentionStrip, type AttentionStripProps } from "./AttentionStrip";
export function PriorityQueue(props: AttentionStripProps & { activeId?: string; activeLabel?: string; activeChecked?: boolean; onFinishActive?: () => void; navigating?: boolean }) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  const root = useRef<HTMLDivElement>(null);
  const { queue, roots } = attentionThreads(props.tasks, now);
  const activeRoot = props.activeId && roots.get(props.activeId)?.id;
  useLayoutEffect(()=>{
    const button=root.current, menu=button?.querySelector<HTMLElement>(".priority-queue-menu");
    if(!menu||!button)return;
    const place=()=>{
      const x=button.getBoundingClientRect().right;
      const edge=button.closest(".editor-toolbar")?.getBoundingClientRect().left??0;
      menu.style.right=window.innerWidth<=820?"":Math.min(0,x-menu.offsetWidth-edge-8)+"px";
    };
    place();
    menu.querySelector<HTMLElement>('.queue-task-target[aria-current="true"]')?.scrollIntoView({block:"nearest",inline:"nearest"});
    window.addEventListener("resize",place);
    return ()=>window.removeEventListener("resize",place);
  },[open]);
  const warmth = queueWarmth(queue, now)[0] ?? 0;
  useDismissibleLayer(open, root, () => setOpen(false), ".queue-menu-button");
  const returnTo = (task: typeof queue[number]) => { setOpen(false); props.onReturn(task); };
  const next = () => { setOpen(false); props.onNext(); };
  return <div className={`priority-queue-control${queue.some(task => task.status === "ready") ? " has-ready" : ""}`} style={queueColorVariables(warmth) as CSSProperties} ref={root}>
    <button className="queue-menu-button" type="button" aria-label={`Open priority queue (${queue.length} items)`} aria-haspopup="dialog" aria-expanded={open} title={`Priority queue · ${queue.length} items`} onClick={() => setOpen(value => !value)}><ListTodo size={15}/><small>{queue.length}</small></button>
    {open && <div className="priority-queue-menu" role="dialog" aria-label="Priority queue">
      <AttentionStrip {...props} activeRoot={activeRoot||undefined} activeControl={props.onFinishActive&&<button className="current-item-check" type="button" aria-label="Check active item" aria-pressed={Boolean(props.activeChecked)} title={props.activeLabel ?? "Check active item"} onClick={props.onFinishActive}><Check size={14}/></button>} now={now} settings={{ ...props.settings, minimized: false }} onReturn={returnTo} onNext={next} onReady={task => { setOpen(false); props.onReady(task); }} onClose={() => setOpen(false)} />
    </div>}
  </div>;
}
