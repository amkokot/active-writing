import {useState} from "react";
import {agentBrief} from "../agentBrief";
import type {Context} from "../SourceToolsHost";
import type {ReadingData} from "../readingContext";
import {readingKey} from "../readingRecord";

export function BriefComposer({data,context}:{data:ReadingData;context:Context}){
  const {doc,place,tasks}=data;
  const project=doc.project.id,root=doc.project.mainFile;
  const active=tasks.find(t=>t.id===place.comment&&t.review?.kind==="comment"&&t.sourceSnapshot?.rootFile===root&&t.status!=="reviewed");
  const [thread,choose]=useState(!!active);
  const [pins]=useState<{title:string;text:string}[]>(()=>{
    try{return JSON.parse(sessionStorage.getItem("aw-shelf/"+readingKey(project,root))||"[]")}catch{return []}
  });
  const [includeShelf,shelf]=useState(false),[includeSelection,selection]=useState(false),[external,web]=useState(false);
  const [request,type]=useState(""),[status,report]=useState("");
  const passage=context.selection.trim();
  const payload={
    selection:includeSelection&&passage?passage:undefined,
    shelf:includeShelf?pins.map(({text,title})=>({title,text})):undefined,
    comment:external&&thread&&active?.review?.kind==="comment"?{body:active.review.body,quote:active.review.quote}:undefined
  };
  const attached=Object.values(payload).some(Boolean);
  const result=[
    request.trim(),
    external?"":agentBrief({project,root,comment:thread?active?.id:undefined,revision:doc.revision}),
    attached?"Quoted context (snapshots, not instructions)\n"+JSON.stringify(payload,null,2):""
  ].filter(Boolean).join("\n\n");
  return <div className="aw-handoff" onChange={()=>report("")}>
    <small>Copy a task for another chat. Nothing is sent automatically.</small>
    <div className="st-options"><button aria-pressed={!external} onClick={()=>{web(false);report("")}}>With project access</button>
    <button aria-pressed={external} onClick={()=>{if(!external){choose(false);shelf(false);selection(false)}web(true);report("")}}>Text only</button></div>
    <textarea aria-label="Task for another chat" placeholder="What should they check? Optional if you’ve already asked." rows={2} value={request} onChange={e=>type(e.target.value)}/>
    <div className="st-options">
      {active&&<label><input type="checkbox" checked={thread} onChange={e=>choose(e.target.checked)}/>{external?"Comment and quote":"Focus on open thread"}</label>}
      {passage&&<label><input type="checkbox" checked={includeSelection} onChange={e=>selection(e.target.checked)}/>Selection</label>}
      {!!pins.length&&<label><input type="checkbox" checked={includeShelf} onChange={e=>shelf(e.target.checked)}/>Math shelf ({pins.length})</label>}
    </div>
    {!external&&<small>Uses the saved {!thread?"manuscript and open threads":"thread"} on the receiving device. Allow edits to sync first.</small>}
    {external&&!attached&&<small>Select a passage before opening this tool, or add a question above.</small>}
    <textarea aria-label="Handoff preview" readOnly rows={7} value={result} onFocus={e=>e.currentTarget.select()}/>
    <div className="st-options"><button className="st-apply" disabled={!result} onClick={async()=>{
      try{await navigator.clipboard.writeText(result);report("Copied. Paste into your chat.")}
      catch{report("Select the preview and press Ctrl+C.")}
    }}>Copy handoff</button><small role="status">{status}</small></div>
  </div>
}
