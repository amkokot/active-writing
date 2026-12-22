import {Search,X} from "lucide-react";
import {useState} from "react";
import type {AttentionTask} from "../types";
import {commentMatches} from "../review";

type Props={tasks:AttentionTask[];open:AttentionTask[];current?:string;block:boolean;choose:(t:AttentionTask)=>void};
export function CommentFinder({tasks,open,current,block,choose}:Props){
  const [number,setNumber]=useState<string>(),[term,setTerm]=useState<string>();
  const index=open.findIndex(t=>t.id===current);
  const hits=term?.trim()?commentMatches(tasks,open,term):[];
  const valid=number===undefined||/^\d+$/.test(number)&&Number(number)>0&&Number(number)<=open.length;
  function pick(t:AttentionTask){
    setTerm(undefined);setNumber(undefined);choose(t);
  }
  return <div className="comment-finder">
    {term===undefined?<><span>
      <input aria-label="Go to comment number" type="text" inputMode="numeric" autoComplete="off" disabled={!open.length}
        aria-invalid={!valid} value={number??(index<0?"":String(index+1))} placeholder="–" title="Enter an open comment number and press Enter"
        onFocus={e=>e.currentTarget.select()} onClick={e=>e.currentTarget.select()} onChange={e=>setNumber(e.currentTarget.value)}
        onBlur={()=>setNumber(undefined)} onKeyDown={e=>{
          if(e.key==="Escape"||e.key==="Enter"){
            e.preventDefault();e.stopPropagation();
            if(e.key==="Enter"&&!valid){e.currentTarget.select();return}
            const target=open[Number(e.currentTarget.value)-1];
            e.currentTarget.blur();
            if(e.key==="Enter"&&target)pick(target);
          }
        }}/> / {open.length} {block?"on block":"open"}
    </span><button aria-label="Search comments" title="Search comments, quoted text and replies" onClick={()=>setTerm("")}><Search size={14}/></button></>:
    <><input type="search" autoFocus aria-label="Find comment" placeholder="Search comments" value={term}
      onChange={e=>setTerm(e.currentTarget.value)} onKeyDown={e=>{
        if(e.key==="Escape"){e.preventDefault();e.stopPropagation();setTerm(undefined)}
        if(e.key==="Enter"&&hits.length){e.preventDefault();e.stopPropagation();pick(hits[0].task)}
      }}/><button aria-label="Close comment search" onClick={()=>setTerm(undefined)}><X size={14}/></button>
      {term.trim()&&<div className="comment-matches">
        {!hits.length&&<small>No matching comments</small>}
        {hits.map(({task,label,snippet})=><button key={task.id} onClick={()=>pick(task)}>
          <small>{label} · {task.sourceSnapshot?.nodeTitle}</small><span>{snippet}</span>
        </button>)}
      </div>}
    </>}
  </div>
}
