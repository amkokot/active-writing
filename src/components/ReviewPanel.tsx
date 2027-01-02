import { ArrowLeft, ArrowRight, ArrowUpRight, Check, Reply, MessageSquareText, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { isNewCommentShortcut, commentShortcut, isCloseCommentShortcut } from "../commentKeyboard";
import { CommentField } from "./CommentField";
import {CommentFinder} from "./CommentFinder";
import { Pencil } from "lucide-react";
import {wordingReply,readWordingReply,suggestionBody,parseSuggestion,suggestedRevision,filterReviewThreads} from "../review";
import {SlidersHorizontal} from "lucide-react";
import {CommentSharing} from "./CommentSharing";
import type { AttentionTask, ProjectDocument, HandoffDraft, ReviewComment } from "../types";
import { reviewThreadSelection, reviewCommentQueue, reviewCommentTitle, defaultReviewInstructions, reviewCommentTarget, reviewCommentJumpLocation, adjacentReviewComment, nextCommentOutsideBlock } from "../review";
import { checkTaskSource } from "../taskSource";
import { LazyDisclosure } from "../lazyDisclosure";
import {WordingDiff} from "./WordingDiff";

type SelectionNote={id:string;start:number;text:string};
function selectedWording(panel:HTMLElement|null):SelectionNote|undefined{
  const selection=window.getSelection();
  if(!selection?.rangeCount||selection.isCollapsed)return;
  const range=selection.getRangeAt(0);
  const el=range.startContainer.nodeType===1?range.startContainer as Element:range.startContainer.parentElement;
  const box=el?.closest<HTMLElement>("[data-wording-id]");
  if(!box||!panel?.contains(box)||!box.contains(range.endContainer))return;
  const prefix=range.cloneRange();prefix.selectNodeContents(box);prefix.setEnd(range.startContainer,range.startOffset);
  const raw=range.toString(),text=raw.trim();
  if(!text)return;
  return {id:box.dataset.wordingId!,start:prefix.toString().length+raw.length-raw.trimStart().length,text};
}

function RevisionWording({id,annotations,selection,begin,original,quote,available,closed,message,disabled,accept}:{
  id:string;annotations:{id:string;start:number;text:string}[];selection?:SelectionNote;begin:()=>void;
  original:string;quote:string;available:boolean;closed:boolean;message?:string;disabled:boolean;
  accept:(wording?:string)=>Promise<boolean>;
}){
  const [draft,setDraft]=useState<string>();
  const [saved,setSaved]=useState<string>();
  const editing=draft!==undefined;
  const wording=saved??original;
  const marks=annotations.filter(a=>a.text&&wording.slice(a.start,a.start+a.text.length)===a.text);
  const cuts=[...new Set([0,wording.length,...marks.flatMap(a=>[a.start,a.start+a.text.length])])].sort((a,b)=>a-b);
  const valid=!editing||!!draft.trim()&&draft!==quote;
  async function apply(){
    if(disabled||!available||!valid||closed)return;
    if(await accept(draft)){setSaved(draft);setDraft(undefined)}
  }
  return <>
    <small>{editing?"Edit before inserting":saved?"Inserted wording":"Suggested wording"}</small>
    {editing?<textarea autoFocus aria-label="Edit suggested wording" className="revision-wording"
      rows={Math.min(10,Math.max(3,Math.ceil(draft.length/38)))} maxLength={6000}
      data-comment-dirty={draft!==original?"true":undefined} value={draft} disabled={disabled&&available}
      onChange={event=>setDraft(event.target.value)} onKeyDown={event=>{
        if(event.nativeEvent.isComposing)return;
        if(event.key==="Escape"){event.preventDefault();event.stopPropagation();setDraft(undefined)}
        if(event.key==="Enter"&&(event.ctrlKey||event.metaKey)){event.preventDefault();event.stopPropagation();void apply()}
      }}/>:<div data-wording-id={id} className="aw-proposal" title="Select words to comment · Ctrl+M">{cuts.slice(1).map((end,i)=>{
        const start=cuts[i],part=wording.slice(start,end);
        const mark=marks.find(a=>a.start<=start&&a.start+a.text.length>=end);
        return mark?<mark key={start} onClick={event=>{
          if(!window.getSelection()?.isCollapsed)return;
          const row=event.currentTarget.closest(".aw-thread")?.querySelector<HTMLElement>('[data-message-id="'+CSS.escape(mark.id)+'"]');
          row?.scrollIntoView({block:"nearest"});row?.focus({preventScroll:true});
        }} title="Show reply">{part}</mark>:part;
      })}</div>}
    {!editing&&selection&&<button className="wording-reply-action" onMouseDown={e=>e.preventDefault()} onClick={begin} title="Comment on selection (Ctrl+M)"><MessageSquareText size={13}/> Comment on selection</button>}
    {message&&<small role="status">{message}</small>}
    {!closed&&<div className="review-actions">
      {available&&<button className="primary-button" disabled={disabled||!valid} onClick={()=>void apply()}
        title={editing?"Insert edited wording (Ctrl+Enter)":"Insert suggested wording"}>{editing?"Insert revision":"Accept revision"}</button>}
      {editing?<button onClick={()=>setDraft(undefined)}>Cancel</button>:available&&
        <button disabled={disabled} onClick={()=>setDraft(original)}><Pencil size={12}/> Edit revision</button>}
      {!available&&!message&&<small>Exact replacement unavailable. Check the source.</small>}
    </div>}
  </>;
}

function CommentComparison({task,paper,edits,id,approximate}:{task:AttentionTask;paper:ProjectDocument;edits:Record<string,string>;id?:string;approximate:boolean}){
  const saved=task.sourceSnapshot;
  const before=saved?.paragraphs.find(p=>p.id===saved.focusParagraphId)??saved?.paragraphs[0];
  const current=paper.paragraphs.find(p=>p.id===id);
  if(!before||!current||before.command)return <small>Full passage unavailable. Use Jump to text to check the source.</small>;
  const now=edits[current.id]??current.text;
  if(!approximate&&before.text===now)return <small>Unchanged since this comment.</small>;
  return <WordingDiff key={task.id} before={before.text} now={now} approximate={approximate}/>;
}

export function ReviewPanel({ allowSuggestion, onAcceptRevision, onResolveMany, unsaved, onReply, blockComments, onAllComments, onOutsideComment, tasks, document, edits, selectedId, instructions, busy, protectedText, onProtect, onClose, onSelect, onJump, onAdd, onEdit, onResolve, onAsk, onRewrite, onInstructions, onExport, onImport, onArchive, onDraftReply, onSavePacket }: {
  allowSuggestion?:boolean;
  onAcceptRevision?:(task:AttentionTask,wording?:string)=>Promise<void>;
  onResolveMany:(ids:string[])=>void;
  unsaved?: boolean;
  onReply: (id: string, body: string) => void;
  blockComments?: AttentionTask[]; onAllComments?: () => void;
  onOutsideComment: (task: AttentionTask) => void;
  tasks: AttentionTask[]; document: ProjectDocument; edits: Record<string, string>; selectedId?: string; instructions: Record<string, HandoffDraft>; busy: boolean;
  protectedText: boolean; onProtect: (protect: boolean) => void;
  onClose: () => void; onSelect: (task: AttentionTask) => void; onJump: (task: AttentionTask) => void; onAdd: () => void; onEdit: (id: string, body: string) => void; onResolve: (id: string, resolved: boolean, panel: {next?: AttentionTask}) => void;
  onAsk: (task: AttentionTask) => void; onRewrite: (task: AttentionTask) => void; onInstructions: (mode: "human" | "ai", text: string) => void;
  onExport: (mode: "human" | "ai", scope: "paragraph" | "section" | "paper", route: "codex" | "chatgpt", instructions: string) => Promise<void>;
  onImport: (id: string, reply: string) => void; onArchive: (id: string) => void;
  onDraftReply: (id: string, reply: string) => void; onSavePacket: (task: AttentionTask) => Promise<void>;
}) {
  const [mode, setMode] = useState<"human" | "ai">("human"), [scope, setScope] = useState<"paragraph" | "section" | "paper">("section"), [route, setRoute] = useState<"codex" | "chatgpt">("codex");
  const [notice, setNotice] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingTo, setReplyingTo] = useState<string>();
  const [resolution,setResolution]=useState<{id:string;closed:boolean;left:number;top:number}>();
  useEffect(()=>{
    if(!resolution)return;
    const timer=setTimeout(()=>setResolution(undefined),1800);
    return ()=>clearTimeout(timer);
  },[resolution]);
  const panel = useRef<HTMLElement>(null);
  const [phoneCollapsed,setPhoneCollapsed]=useState(false);
  useEffect(()=>setPhoneCollapsed(false),[selectedId]);
  const collapseButton=<button className="phone-comment-collapse" aria-expanded={!phoneCollapsed} onClick={()=>setPhoneCollapsed(value=>!value)}>{phoneCollapsed ? "Expand" : "Minimize"}</button>;
  const [preparing, setPreparing] = useState(false);
  const closePanel = useRef(() => {});
  closePanel.current = onClose;

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (!isCloseCommentShortcut(event) || window.document.querySelector(".pdf-reference-pane") || window.document.getElementById("revision-controls")?.matches(":popover-open")) return;
      event.preventDefault(); event.stopPropagation(); closePanel.current();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  const [filters,setFilters]=useState(false),[section,setSection]=useState(""),[kind,setKind]=useState("");
  const [confirm,setConfirm]=useState<string>();
  const filtered=!!(section||kind);
  const matches=filterReviewThreads(tasks,document,section,kind);
  const navigationTasks = blockComments ?? matches;
  const { root, open, resolved, next, closed, threadReplies } = reviewThreadSelection(matches, selectedId, blockComments);
  const outsideComment = blockComments && nextCommentOutsideBlock(tasks, blockComments, root?.id);
  const selection=JSON.stringify(navigationTasks.filter(t=>t.review?.kind==="comment").map(t=>[t.id,t.updatedAt,t.status]));
  function changeFilter(place:string,type:string){
    if(panel.current?.querySelector('[data-comment-dirty="true"]')){setNotice("Save your comment changes before filtering.");return}
    setSection(place);setKind(type);setConfirm(undefined);
    const list=reviewCommentQueue(filterReviewThreads(tasks,document,place,type));
    if(list.length&&!list.some(t=>t.id===root?.id))onSelect(list[0]);
  }
  useEffect(()=>{setSection("");setKind("");setConfirm(undefined)},[document.project.mainFile,!!blockComments]);
  const selected = (!unsaved && root?.review?.kind==='comment' ? root : undefined) ?? (unsaved||blockComments?tasks:matches).find(t => t.id === selectedId && t.review?.kind === "comment");
  const comment = selected?.review as ReviewComment | undefined;
  const [editing,setEditing]=useState<string>();
  const [pending,setPending]=useState(false);
  const [result,setResult]=useState<{id:string;text:string}>();
  const scroll=useRef<HTMLDivElement>(null);
  const latestReply=useRef<string|undefined>(undefined);
  const [proposals,setProposals]=useState<Record<string,string|undefined>>({});
  const [picked,setPicked]=useState<SelectionNote>();
  const [quotes,setQuotes]=useState<Record<string,SelectionNote|undefined>>({});
  const activeQuote=selected?quotes[selected.id]:undefined;
  function beginQuote(part?:SelectionNote){
    if(!part||!selected||closed||pending||editing||replyingTo===selected.id)return;
    setQuotes(old=>({...old,[selected.id]:part}));
    setReplyingTo(selected.id);setPicked(undefined);window.getSelection()?.removeAllRanges();
  }
  useEffect(()=>{
    if(!selected||closed||unsaved||pending||editing||replyingTo===selected.id)return;
    const update=()=>{const part=selectedWording(panel.current);setPicked(old=>old?.id===part?.id&&old?.start===part?.start&&old?.text===part?.text?old:part)};
    const key=(e:KeyboardEvent)=>{
      if(!isNewCommentShortcut(e))return;
      const part=selectedWording(panel.current);if(!part)return;
      e.preventDefault();e.stopImmediatePropagation();beginQuote(part);
    };
    window.document.addEventListener("selectionchange",update);
    window.addEventListener("keydown",key,true);
    return ()=>{window.document.removeEventListener("selectionchange",update);window.removeEventListener("keydown",key,true)};
  },[selected?.id,closed,unsaved,pending,editing,replyingTo]);
  const proposed=selected && proposals[selected.id];
  const replyNote=selected?replyDrafts[selected.id]??'':'';
  const replyBody=activeQuote?wordingReply(activeQuote.start,activeQuote.text,replyNote):proposed===undefined?replyNote:suggestionBody(replyNote,proposed);
  const validReply=(!activeQuote||!!replyNote.trim()) && replyBody.length<=6000 && !!replyBody.trim() && (proposed===undefined || !!proposed.trim() && proposed!==comment?.quote && !!parseSuggestion(replyBody));
  useEffect(()=>{
    const list=scroll.current;if(!list)return;
    if(latestReply.current===root?.id && root){list.scrollTop=list.scrollHeight;latestReply.current=undefined;return}
    if(selectedId!==root?.id){const row=Array.from(list.children).find(el=>el.getAttribute("data-message-id")===selectedId);if(row)list.scrollTop+=row.getBoundingClientRect().top-list.getBoundingClientRect().top;}
  },[selectedId,root?.id,threadReplies.length]);
  useEffect(()=>setEditing(undefined),[root?.id]);
  const pdf=selected?.sourceSnapshot?.pdfSelection;
  const fullQuote=selected?.sourceSnapshot?.commentSpans?.map(s=>s.quote).join("\n\n")??comment?.quote;
  const passage=pdf?<><small>{pdf.copy==="earlier"?"Earlier PDF":pdf.copy==="comparison"?"Comparison PDF":"PDF"} · p. {pdf.page}{pdf.approximate?" · Approximate match":""}</small>
    <blockquote>{pdf.text}</blockquote>
    {(pdf.approximate||pdf.text!==fullQuote)&&<details open={unsaved}><summary>LaTeX when selected</summary><blockquote>{fullQuote}</blockquote></details>}
  </>:<blockquote>{fullQuote}</blockquote>;
  // New drafts already have a freshly captured quote and do not show source
  // actions. Avoid repeatedly walking the manuscript just to open the field.
  const source = useMemo(() => !unsaved && selected ? checkTaskSource(selected.sourceSnapshot, document, edits) : undefined, [unsaved, selected, document, edits]);
  const location = useMemo(() => !unsaved && selected ? reviewCommentJumpLocation(selected, document, edits) : undefined, [unsaved, selected, document, edits]);
  const otherManuscript = Boolean(selected?.sourceSnapshot && (selected.sourceSnapshot.projectId !== document.project.id || selected.sourceSnapshot.rootFile !== document.project.mainFile));
  const editableQuote = useMemo(() => !unsaved && selected ? reviewCommentTarget(selected, document, edits) : undefined, [unsaved, selected, document, edits]);
  const request = tasks.find(t => t.id === selectedId && t.review?.kind === "request") ?? [...tasks].reverse().find(t => t.review?.kind === "request" && t.status !== "reviewed");
  useEffect(() => {
    const task = tasks.find(t => t.id === selectedId);
    if (task?.review?.kind === "request") { setMode(task.review.mode); setPreparing(false); }
    setNotice("");
  }, [selectedId]);
  const instruction = instructions[`review:${mode}`]?.instruction ?? defaultReviewInstructions[mode];
  async function copy(text: string) { try { await navigator.clipboard.writeText(text); setNotice("Copied. Nothing was sent."); return true; } catch { setNotice("Clipboard unavailable. Select the saved packet text below."); return false; } }
  async function copyAnnotated(task: AttentionTask) {
    try {
      const response = await fetch("/api/paperfocus/review/annotated", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId: document.project.id, id: task.id, reply: task.reply }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error);
      if (await copy(result.text)) setNotice("Annotated review copied for your web chat. Nothing was sent.");
    } catch (error) { setNotice(String(error instanceof Error ? error.message : error)); }
  }
  const rows = (list: AttentionTask[]) => list.map(t => <button className={`review-list-item ${t.id === selectedId ? "is-active" : ""}`} key={t.id} onClick={() => { onSelect(t); if (panel.current) panel.current.scrollTop = 0; }}><span>{t.review?.kind === "comment" ? reviewCommentTitle(t.review.body, t.review.quote) : t.title}</span><small>{t.review?.kind === "comment" && (t.review.author === "human" ? "Reviewer comment" : "Automated · unchecked")} · {t.sourceSnapshot?.nodeTitle}</small></button>);
  function navigate(task:AttentionTask,jump=false){

    if(blockComments&&!blockComments.some(t=>t.id===task.id))onOutsideComment(task);
    else onSelect(task);
    if(jump)onJump(task);
    if(panel.current)panel.current.scrollTop=0;
  }
  const move = (direction: -1 | 1) => { const task = adjacentReviewComment(navigationTasks, root?.id, direction); if (task) navigate(task); };
  function moveReply(direction: -1 | 1) {
    const task = adjacentReviewComment(navigationTasks, root?.id, direction);
    if (task) { onSelect(task); setReplyingTo(task.id); }
  }
  function saveReply() {
    if (!selected || busy || !validReply) return;
    latestReply.current=selected.id;
    onReply(activeQuote?.id??selected.id, replyBody);
    setQuotes(old=>({...old,[selected.id]:undefined}));
    setProposals(current=>({...current,[selected.id]:undefined}));
    setReplyDrafts(current => ({ ...current, [selected.id]: "" }));
    setReplyingTo(undefined);
    panel.current?.focus({ preventScroll: true });
  }
  if (unsaved && selected && comment) return <section ref={panel} className="review-panel" data-phone-collapsed={phoneCollapsed} aria-label="New comment">
    <header className="inspector-header"><h2><MessageSquareText size={17} /> New comment</h2>{collapseButton}<button aria-label="Discard unsaved comment" title="Close comments (Esc)" onClick={() => closePanel.current()}><X size={16} /></button></header>
    <article className="review-current">{passage}
      <CommentField key={selected.id} projectId={document.project.id} id={selected.id} body={comment.body} suggestQuote={allowSuggestion && !pdf?.approximate && !selected.sourceSnapshot?.paragraphs.some(p=>p.command) ? comment.quote : undefined} autoFocus isNew onEdit={onEdit} onSave={onClose} />

    </article>
  </section>;
  return <section ref={panel} tabIndex={-1} className="review-panel" data-phone-collapsed={phoneCollapsed} aria-label="Queue comment details" onKeyDown={event => {
    if ((event.target as HTMLElement).closest("textarea, input, select, [contenteditable=true]")) return;
    const action = commentShortcut({ ...event, isComposing: event.nativeEvent.isComposing }, true);
    if (action === -1 || action === 1) { event.preventDefault(); event.stopPropagation(); moveReply(action); }
  }}>
    <header className="inspector-header"><h2><MessageSquareText size={17} /> Comments</h2>{collapseButton}<button aria-label="Close review" title="Close comments (Esc)" onClick={() => closePanel.current()}><X size={16} /></button></header>
    <span role="status" aria-live="polite" className="thread-feedback">{resolution&&
      <span className="thread-confirmation" key={resolution.id} style={{left:resolution.left,top:resolution.top}}>
        <Check size={13} aria-hidden="true"/>{resolution.closed?"Resolved":"Reopened"}
      </span>}
    </span>
    {blockComments && <div className="block-comments-list" aria-label="Comments on this block"><strong>Comments on this block</strong>{rows(blockComments)}{!blockComments.length && <small>No open comments remain on this block.</small>}<button disabled={!outsideComment} title={outsideComment ? "Leave this block's list and open the next unresolved comment in queue order" : "No other open comments"} onClick={() => { if (outsideComment) onOutsideComment(outsideComment); }}>Next comment outside this block <ArrowRight size={14} /></button><button onClick={onAllComments}>Show all comments</button></div>}
    <div className="review-navigation" aria-label="Unresolved comments">
      <button aria-label="Previous unresolved comment" disabled={!open.length} onClick={() => move(-1)}><ArrowLeft size={14} /></button>
      <CommentFinder tasks={matches} open={open} current={root?.id} block={!!blockComments} choose={task=>navigate(task,true)}/>
      {!blockComments&&<button title="Filter comments" aria-label="Filter comments" aria-expanded={filters} aria-pressed={filtered} onClick={()=>setFilters(!filters)}><SlidersHorizontal size={14}/></button>}
      <button aria-label="Next unresolved comment" disabled={!open.length} onClick={() => move(1)}><ArrowRight size={14} /></button>
    </div>
    {!blockComments&&filters&&<div className="review-filters">
      <select aria-label="Comment section" value={section} onChange={e=>changeFilter(e.target.value,kind)}>
        <option value="">All project files</option><option value="*">This manuscript</option>
        {document.nodes.filter(n=>n.kind==="section"||n.kind==="subsection").map(n=><option key={n.id} value={n.id}>{[n.number,n.title].filter(Boolean).join(" ")}</option>)}
      </select>
      <select aria-label="Comment type" value={kind} onChange={e=>changeFilter(section,e.target.value)}>
        <option value="">All threads</option><option value="unanswered">No replies</option><option value="answered">With replies</option><option value="human">Reviewer</option><option value="assistant">Automated</option>
      </select>
    </div>}
    <div className="review-batch">
      {!blockComments&&!unsaved&&!!open.length&&<button title="Check which passages changed since you commented" onClick={()=>window.dispatchEvent(new CustomEvent("aw-source-tools",{detail:"coverage"}))}>Revision coverage</button>}
      {filtered&&!blockComments&&<button onClick={()=>changeFilter("","")}>Clear filters</button>}
      {!!open.length&&<button disabled={busy} onClick={()=>setConfirm(selection)}>{filtered||blockComments?"Resolve matching":"Resolve all"} ({open.length})…</button>}
    </div>
    {confirm===selection&&!!open.length&&<div className="review-confirm">
      Resolve {open.length} open {open.length===1?"thread":"threads"} {blockComments?"on this block":filtered?"matching these filters":"across this project"}, including replies? You can reopen them in History.
      <div className="review-actions"><button disabled={busy} onClick={()=>{
        if(panel.current?.querySelector('[data-comment-dirty="true"]')||Object.values(replyDrafts).some(t=>t.trim())||Object.values(proposals).some(t=>t!==undefined)){setNotice("Save or discard your draft before resolving comments.");return}
        setConfirm(undefined);onResolveMany(open.map(t=>t.id));
      }}>Confirm resolve</button><button onClick={()=>setConfirm(undefined)}>Cancel</button></div>
    </div>}
    {selected && comment && <article className="review-current" aria-label="Selected review comment">
      <div className="thread-heading"><small>{comment.author === "human" ? "Reviewer" : `Automated suggestion · unchecked${comment.editedByHuman ? " · edited by you" : ""}`}{selected.status === "reviewed" ? " · resolved" : ""}</small>
      <div className="review-actions review-location"><button aria-label="Jump to commented text" disabled={busy || !location && !otherManuscript} title={otherManuscript ? `Open ${selected.sourceSnapshot?.rootFile} and locate the saved passage` : location && "fileFallback" in location ? "Return to the original source file; the old passage could not be matched" : location?.approximate ? "Return near the original block; the text has changed" : location ? "Show this passage in source and preview" : source?.message} onClick={() => { onJump(selected); if(window.matchMedia("(max-width: 650px), (max-width: 980px) and (max-height: 500px)").matches)setPhoneCollapsed(true); }}><ArrowUpRight size={14} /> Jump to text</button></div></div>
      <small className="thread-location" title={selected.sourceSnapshot?.rootFile}>{location ? document.nodes.find(node => node.id === location.nodeId)?.title || "Passage" : otherManuscript ? selected.sourceSnapshot?.rootFile : "Original passage unavailable"}</small>
      {location?.changedBlock && <small>{"fileFallback" in location ? "Passage changed. Jump returns to its source file." : "Passage changed. Jump goes to the nearest match."}</small>}
      {passage}
      {!unsaved&&location&&!otherManuscript&&<LazyDisclosure summary="Compare passage">
        <CommentComparison task={selected} paper={document} edits={edits} id={location.paragraphId} approximate={!!location.approximate}/>
      </LazyDisclosure>}
      <div className="aw-thread" ref={scroll} key={selected.id} aria-label="Comment and replies">
        {[selected,...threadReplies].map((task,i)=>{
          const review=task.review;if(review?.kind!=="comment")return null;
          const parent=threadReplies.findIndex(t=>t.id===review.replyTo);
          const annotation=readWordingReply(review.body);
          const proposal=annotation?undefined:parseSuggestion(review.body);
          const applicable=proposal && !closed && suggestedRevision(task,document,edits);
          return <div key={task.id} data-message-id={task.id} tabIndex={-1} className="aw-message">
            <div className="thread-heading"><small>{i ? "Reply "+i+(parent>=0?" to #"+(parent+1):"")+(review.author==="assistant"?" · Automated":"") : "Original comment"}</small>
              <button disabled={pending||!!editing&&editing!==task.id} title={editing===task.id?"Cancel editing":"Edit message"} aria-label={editing===task.id?"Cancel editing":"Edit message"} onClick={()=>setEditing(editing===task.id?undefined:task.id)}>{editing===task.id?<X size={13}/>:<Pencil size={12}/>}</button></div>
            {editing===task.id ? <CommentField projectId={document.project.id} id={task.id} body={review.body} autoFocus onEdit={onEdit} onSave={()=>setEditing(undefined)}/> : <>
              {annotation?<><small>On suggested wording</small><blockquote>{annotation.text}</blockquote><div>{annotation.note}</div></>:<div>{proposal?.explanation??review.body}</div>}
              {proposal && <>{(i>0||pdf)&&<><small>Replace</small><blockquote>{review.quote}</blockquote></>}                <RevisionWording id={task.id} annotations={threadReplies.flatMap(reply=>{
                    if(reply.review?.kind!=="comment"||reply.review.replyTo!==task.id)return [];
                    const part=readWordingReply(reply.review.body);return part?[{...part,id:reply.id}]:[];
                  })} selection={picked?.id===task.id&&replyingTo!==selected.id&&!closed?picked:undefined} begin={()=>beginQuote(picked)} key={task.updatedAt+review.body} original={proposal.replacement} quote={review.quote} available={!!applicable} closed={!!closed}
                  message={result?.id===task.id?result.text:undefined} disabled={!onAcceptRevision||pending||busy||protectedText||!!editing||replyingTo===selected.id}
                  accept={async wording=>{
                    if(!onAcceptRevision||pending||!root)return false;
                    setPending(true);setResult(undefined);
                    try{
                      await onAcceptRevision(task,wording);
                      onResolve(root.id,true,{next});
                      if(panel.current)panel.current.scrollTop=0;
                      return true;
                    }
                    catch(error){setResult({id:task.id,text:(error as Error).message});return false}finally{setPending(false)}
                  }}/>
              </>}
            </>}
          </div>
        })}
      </div>
      {replyingTo !== selected.id && root && <div className="review-actions thread-actions"><button disabled={pending||!!editing} onClick={()=>setReplyingTo(selected.id)}><Reply size={14}/>Reply</button>
        <button disabled={pending||!!editing} className="thread-resolve" title={closed ? "Reopen the original comment" : "Resolve the original comment and all replies"} onClick={event => {
          if(event.detail>1)return;
          // The next thread can move the action row or remove it entirely.
          const button=event.currentTarget.getBoundingClientRect();
          setResolution({id:root.id,closed:!closed,left:Math.max(100,button.right),
            top:button.top>=36?button.top-5:button.bottom+30});
          onResolve(root.id, !closed, {next});
          if (panel.current) panel.current.scrollTop = 0;
        }}><Check size={14}/>{closed ? "Reopen comment" : "Resolve"}</button></div>}
      {replyingTo === selected.id && <div className="comment-reply-composer">{activeQuote&&<><small>On suggested wording</small><blockquote>{activeQuote.text}</blockquote>{replyBody.length>6000&&<small role="alert">Select a shorter passage or shorten the reply by {replyBody.length-6000} characters.</small>}</>}<textarea key={selected.id} autoFocus aria-label="Comment reply" title="Ctrl+Enter to save; Shift+arrow to move between comments" rows={3} maxLength={6000} placeholder="Write a reply..." value={replyDrafts[selected.id] ?? ""} onChange={event => setReplyDrafts(current => ({ ...current, [selected.id]: event.target.value }))} onKeyDown={event => {
        const action = commentShortcut({ ...event, isComposing: event.nativeEvent.isComposing }, true);
        if (action === undefined) return;
        event.preventDefault(); event.stopPropagation();
        if (action === "save") saveReply(); else moveReply(action);
      }} />
        {proposed!==undefined && <label>Replace the quoted text with<textarea autoFocus key={selected.id+"-replacement"} aria-label="Suggested reply wording" rows={4} maxLength={6000} value={proposed} onChange={e=>{const text=e.target.value;setProposals(current=>({...current,[selected.id]:text}))}} onKeyDown={e=>{const action=commentShortcut({...e,isComposing:e.nativeEvent.isComposing},true);if(action!==undefined){e.preventDefault();e.stopPropagation();if(action==="save")saveReply();else moveReply(action)}}}/>{!validReply&&<small>Change the wording and keep the full reply under 6,000 characters.</small>}</label>}
        {!activeQuote&&editableQuote&&!editableQuote.command&&<button onClick={()=>setProposals(current=>({...current,[selected.id]:proposed===undefined?comment.quote:undefined}))}>{proposed===undefined?"Suggest revision":"Remove suggestion"}</button>}
        <button className="primary-button" title="Save reply (Ctrl+Enter)" disabled={busy || !validReply} onClick={saveReply}>Save reply</button><button onClick={() => {setQuotes(old=>({...old,[selected.id]:undefined}));setProposals(current=>({...current,[selected.id]:undefined}));setReplyDrafts(current=>({...current,[selected.id]:""}));setReplyingTo(undefined)}}>Cancel reply</button></div>}

      <details className="thread-tools"><summary>Passage tools{protectedText?" (locked)":""}</summary>      <div className="review-actions"><button disabled={!editableQuote || Boolean(editableQuote.command)} onClick={() => onAsk(selected)}>Ask</button><button disabled={!editableQuote || Boolean(editableQuote.command)} onClick={() => onRewrite(selected)}>Rephrase</button><button aria-pressed={protectedText} title="Temporarily pause source typing while reading comments; saved writing locks are unchanged" onClick={() => onProtect(!protectedText)}>{protectedText ? "Unlock source" : "Lock source"}</button></div></details>

    </article>}
    {!selected && <div className="review-actions"><button onClick={onAdd}>+ Comment on passage</button></div>}
    {!!open.length&&!blockComments&&<LazyDisclosure summary={`Open comments (${open.length})`}>{rows(open)}</LazyDisclosure>}
    {!!resolved.length && <LazyDisclosure summary={`Resolved comments (${resolved.length})`}>{rows(resolved)}</LazyDisclosure>}
    <details open={preparing} onToggle={event => setPreparing(event.currentTarget.open)} className="review-export"><summary>{mode === "human" && open.length ? "Export open comments" : "Request a review"}</summary>
      <label>Request<select aria-label="Review request type" value={mode} onChange={event => setMode(event.target.value as typeof mode)}><option value="human">Respond to open comments</option><option value="ai">Independent manuscript review</option></select></label>
      <label>Review instructions<textarea aria-label="Review instructions" maxLength={6000} rows={4} value={instruction} onChange={event => onInstructions(mode, event.target.value)} /></label>
      <label>Include<select aria-label="Review scope" value={scope} onChange={event => setScope(event.target.value as typeof scope)}><option value="paragraph">Active paragraph</option><option value="section">Current section and its subsections</option><option value="paper">Whole paper · within export limit</option></select></label>
      <label>Use with<select aria-label="Review destination" value={route} onChange={event => setRoute(event.target.value as typeof route)}><option value="codex">Shared folder</option><option value="chatgpt">Any web chat</option></select></label>
      <button className="primary-button" disabled={busy || mode === "human" && !open.length} onClick={() => void onExport(mode, scope, route, instruction).catch(error => setNotice(String(error.message ?? error)))}>{busy ? "Preparing…" : "Save instructions & copy prompt"}</button>
      <small>Creates editable instructions and an annotated text file. Nothing runs or gets sent automatically.</small>
    </details>
    {request && <LazyDisclosure key={request.id} className="review-packet" summary={`Saved review packet · ${request.status === "ready" ? "comments imported" : request.status === "reviewed" ? "in history" : "awaiting reply"}`} initialOpen={request.id === selectedId}>
      <div className="review-actions"><button onClick={() => void copy(request.ticket?.copyText ?? request.packet ?? "")}>{request.route === "codex" ? "Copy folder instructions" : "Copy review prompt"}</button>{request.route === "codex" && <button onClick={() => void copy(request.packet ?? "")}>Copy original text for web chat</button>}</div>
      {request.status === "ready" && <button onClick={() => void copyAnnotated(request)}>Copy annotated review for web chat</button>}
      {request.review?.kind === "request" && <details><summary>Saved files</summary><pre className="review-file-paths">{request.review.instructionsPath}{"\n"}{request.review.webPath}{request.review.completedPath ? `\n${request.review.completedPath}` : ""}</pre></details>}
      <small>Imported suggestions stay open for review. Their text file includes revision instructions.</small>
      {request.error && <p role="alert">{request.error}</p>}
      {!request.ticket && <button disabled={busy} onClick={() => void onSavePacket(request).catch(error => setNotice(String(error.message ?? error)))}>Save packet files · retry</button>}
      <LazyDisclosure summary="Paste comments JSON · optional"><textarea aria-label="Review reply JSON" rows={6} value={request.replyDraft ?? ""} onChange={event => onDraftReply(request.id, event.target.value)} onPaste={event => { const text = event.clipboardData.getData("text/plain"), field = event.currentTarget; if (text.trim()) { event.preventDefault(); onImport(request.id, field.value.slice(0, field.selectionStart) + text + field.value.slice(field.selectionEnd)); } }} /><button onClick={() => onImport(request.id, request.replyDraft ?? "")}>Import comments</button><button onClick={() => void navigator.clipboard.readText().then(reply => onImport(request.id, reply), () => setNotice("Use Ctrl+V in the comments JSON field."))}>Paste comments from clipboard</button></LazyDisclosure>
      {request.reply && <details><summary>Original reply</summary><pre>{request.reply}</pre></details>}
      <details><summary>Annotated source text</summary><textarea aria-label="Saved review packet" readOnly rows={8} value={request.packet ?? ""} /></details>
      {request.status !== "reviewed" && <button onClick={() => onArchive(request.id)}>{request.status === "ready" ? "Keep packet in history · leave comments open" : "Finish request without importing · leave comments open"}</button>}
    </LazyDisclosure>}
    <CommentSharing key={document.project.id+document.project.mainFile} projectId={document.project.id} rootFile={document.project.mainFile}/>
    {notice && <p role="status">{notice}</p>}
    {!open.length && <p className="review-small">{filtered?"No open comments match these filters.":blockComments ? outsideComment ? "This block is finished. Use Next comment outside this block to continue." : "This block is finished. No other open comments remain." : "No open comments. Select text and choose Comment or Later to queue a passage."}</p>}

    {tasks.some(t=>t.review?.kind==="request")&&<LazyDisclosure summary="Earlier review packets">{tasks.filter(t => t.review?.kind === "request").map(t => <button className="review-list-item" key={t.id} onClick={() => onSelect(t)}>{t.title} · {t.status}</button>)}</LazyDisclosure>}
  </section>;
}
