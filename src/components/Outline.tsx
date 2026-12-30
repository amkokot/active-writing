import {
  ChevronRight,
  ChevronDown,
  Circle,
  CircleCheck,
  CircleDot,
  Eye,
  EyeOff,
  MoreHorizontal,
  Scan,
} from "lucide-react";
import type {
  Lens,
  ManuscriptNode,
  ProgressState,
  RewriteSession,
  ThemeLens,
} from "../types";
import { outlineRows } from "../workspaceTools";
import { sectionHeadingLevel } from "../headingHierarchy";
import { memo, useRef, useState, useEffect } from "react";
import type { CSSProperties } from "react";

interface OutlineProps {
  onPreamble?:()=>void;
  onTitle?:()=>void;
  onSetProgress?:(ids:string[],done:boolean)=>void;
  lens: Lens;
  nodes: ManuscriptNode[];
  activeNodeId: string;
  focusedNodeId?: string;
  hiddenNodeIds: string[];
  collapsedNodeIds: string[];
  onToggleCollapsed: (nodeId: string) => void;
  onFold: () => void;
  progressByNode: Record<string, ProgressState>;
  rewriteSessions: RewriteSession[];
  themes: ThemeLens[];
  activeThemeId: string;
  onSelectNode: (nodeId: string) => void;
  onFocusNode: (nodeId?: string) => void;
  onToggleHidden: (nodeId: string) => void;
  onCycleProgress: (nodeId: string) => void;
  onSelectTheme: (themeId: string) => void;
}

function ProgressIcon({ state }: { state: ProgressState }) {
  if (state === "done") return <CircleCheck size={16} />;
  if (state === "progress") return <CircleDot size={16} />;
  return <Circle size={16} />;
}

function OutlineView({
  onPreamble,
  onTitle,
  onSetProgress,
  lens,
  nodes,
  activeNodeId,
  focusedNodeId,
  hiddenNodeIds,
  collapsedNodeIds,
  onToggleCollapsed,
  onFold,
  progressByNode,
  rewriteSessions,
  themes,
  activeThemeId,
  onSelectNode,
  onFocusNode,
  onToggleHidden,
  onCycleProgress,
  onSelectTheme,
}: OutlineProps) {
  const [detail,setDetail]=useState(()=>{try{return localStorage.getItem("aw.outline.detail")||"sections"}catch{return "sections"}});
  const [expanded,setExpanded]=useState<string[]>([]);
  function chooseDetail(value:string){
    setDetail(value);setExpanded([]);try{localStorage.setItem("aw.outline.detail",value)}catch{/* session only */}
  }
  useEffect(()=>{
    if(detail==="all"||lens!=="paper")return;
    const node=nodes.find(n=>n.id===activeNodeId);
    if(!node||sectionHeadingLevel(node)===undefined||!node.parentId)return;
    const ancestors=new Set<string>();
    for(let id:string|undefined=node.parentId;id&&!ancestors.has(id);id=nodes.find(n=>n.id===id)?.parentId)ancestors.add(id);
    setExpanded(prev=>[...prev.filter(id=>!ancestors.has(id)),...nodes.filter(n=>ancestors.has(n.id)&&(detail==="sections"||n.depth>0)).map(n=>n.id)]);
  },[activeNodeId,lens]);
  const progressAnchor=useRef<string | undefined>(undefined);
  if (lens === "themes") {
    return (
      <div className="outline-body">
        <div className="outline-caption">
          <span>Saved themes</span>
          <span>{themes.length}</span>
        </div>
        {themes.map((theme, index) => {
          const visibleCount = theme.matches.filter((match) => !match.excluded).length;
          return (
            <button
              className={`theme-row ${theme.id === activeThemeId ? "is-active" : ""}`}
              key={theme.id}
              aria-label={theme.name}
              title={theme.name}
              onClick={() => onSelectTheme(theme.id)}
            >
              <span className="theme-dot" />
              <span className="outline-full-label">{theme.name}</span>
              <span className="outline-rail-label" aria-hidden="true">{index + 1}</span>
              <small>{visibleCount} passages</small>
              <MoreHorizontal size={15} />
            </button>
          );
        })}
        <div className="outline-add">Select text to save another theme</div>
      </div>
    );
  }

  const compact=lens==="paper" && detail!=="all";
  const outlineNodes=compact?nodes.filter(n=>sectionHeadingLevel(n)!==undefined):nodes;
  const folded=compact?outlineNodes.filter(n=>(n.depth>=(detail==="sections"?0:1))!==expanded.includes(n.id)).map(n=>n.id):collapsedNodeIds;
  const displayedNodes = outlineRows(outlineNodes, lens, folded).filter(row=>!onTitle || row.node.id!=="document");
  const visibleIds = new Set(displayedNodes.map(({ node }) => node.id));
  const visited = new Set<string>();
  let railCurrent = nodes.find(node => node.id === activeNodeId);
  while (railCurrent && !visibleIds.has(railCurrent.id) && !visited.has(railCurrent.id)) {
    visited.add(railCurrent.id);
    railCurrent = nodes.find(node => node.id === railCurrent?.parentId);
  }

  return (
    <div className="outline-body">
      <div className="outline-caption">
        <span>{lens === "proofs" ? "Results & proofs" : "Contents"}</span>
        {lens==="paper"&&<select aria-label="Contents detail" value={detail} onChange={e=>chooseDetail(e.target.value)}><option value="sections">Sections</option><option value="subsections">Subsections</option><option value="all">All entries</option></select>}
        <details className="outline-progress-menu"><summary aria-label="Section checkmarks" title="Contents actions"><MoreHorizontal size={14}/></summary><div><button aria-label="Collapse contents branches" onClick={()=>compact?chooseDetail("sections"):onFold()}>Fold branches</button>{onSetProgress && <><button onClick={()=>onSetProgress(displayedNodes.map(row=>row.node.id),true)}>Mark shown done</button><button onClick={()=>onSetProgress(nodes.filter(node=>node.id!=="document").map(node=>node.id),true)}>Mark all done</button><button onClick={()=>onSetProgress(nodes.map(node=>node.id),false)}>Clear all marks</button><small>Shift-click a checkmark to mark a range.</small></>}</div></details>
      </div>
      {onTitle && <button className="outline-preamble" aria-label="Edit document title" title="Edit the title in the main source pane" onClick={onTitle}><span className="outline-full-label">Title</span><span className="outline-rail-label" aria-hidden="true">T</span></button>}
      {onPreamble && <button className="outline-preamble" aria-label="Edit preamble" title="Preamble · document settings and theorem declarations" onClick={onPreamble}><span className="outline-full-label">Preamble</span><span className="outline-rail-label" aria-hidden="true">P</span></button>}
      {displayedNodes.map(({ node, depth, expandable }, index) => {
        const hidden = hiddenNodeIds.includes(node.id);
        const current = node.id === activeNodeId;
        const focused = node.id === focusedNodeId;
        const draftCount = rewriteSessions.filter(
          (session) => session.nodeId === node.id && session.status === "draft",
        ).length;
        const label = `${node.number ? `${node.number} ` : ""}${node.title}`;
        return (
          <div
            className={`outline-row ${current ? "is-current" : ""} ${node.id === railCurrent?.id ? "is-rail-current" : ""} ${focused ? "is-focused" : ""} ${hidden ? "is-hidden" : ""}`}
            style={{ paddingLeft: `${8 + depth * 12}px`, "--outline-depth": depth } as CSSProperties}
            data-heading-level={sectionHeadingLevel(node)}
            key={node.id}
          >
            {expandable ? <button className="outline-disclosure" aria-label={`${folded.includes(node.id) ? "Expand" : "Collapse"} ${label}`} aria-expanded={!folded.includes(node.id)} onClick={() => compact?setExpanded(ids=>ids.includes(node.id)?ids.filter(id=>id!==node.id):[...ids,node.id]):onToggleCollapsed(node.id)}>
              {folded.includes(node.id) ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            </button> : <span className="outline-disclosure-spacer" />}
            <button className="outline-label" aria-label={label} aria-current={current ? "location" : undefined} onClick={() => onSelectNode(node.id)} title={label}>
              <span className="outline-full-label"><span className="outline-inline-number">{node.number ? node.number + " " : ""}</span>{node.title}</span>
              <span className="outline-rail-label" aria-hidden="true">{node.number ?? (compact?"–":index + 1)}</span>
              {draftCount > 0 && <small>{draftCount} draft{draftCount > 1 ? "s" : ""}</small>}
            </button>
            <button
              className={`status-control is-${progressByNode[node.id] ?? "blank"}`}
              aria-label={`Progress for ${label}: ${progressByNode[node.id] ?? "blank"}`}
              title={(progressByNode[node.id] ?? "blank") === "progress" ? "Mark done; remove its section reminder (comments stay open)" : (progressByNode[node.id] ?? "blank") === "done" ? "Mark unfinished; add a section reminder" : "Mark in progress; add a section reminder"}
              onClick={event => {
                const anchor=displayedNodes.findIndex(row=>row.node.id===progressAnchor.current),at=displayedNodes.findIndex(row=>row.node.id===node.id);
                if(event.shiftKey && onSetProgress && anchor>=0)onSetProgress(displayedNodes.slice(Math.min(anchor,at),Math.max(anchor,at)+1).map(row=>row.node.id),progressByNode[node.id]!=="done");
                else onCycleProgress(node.id);
                progressAnchor.current=node.id;
              }}
            >
              <ProgressIcon state={progressByNode[node.id] ?? "blank"} />
            </button>
            <button
              className="icon-control"
              aria-label={`${hidden ? "Show" : "Hide"} ${label}`}
              onClick={() => onToggleHidden(node.id)}
            >
              {hidden ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
            <button
              className={`icon-control ${focused ? "is-on" : ""}`}
              aria-label={`${focused ? "Clear focus from" : "Focus on"} ${label}`}
              onClick={() => onFocusNode(focused ? undefined : node.id)}
            >
              <Scan size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export const Outline = memo(OutlineView);
