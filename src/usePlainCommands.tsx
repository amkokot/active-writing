import {useEffect,useLayoutEffect,useRef,useState,type RefObject} from "react";
import {createPortal} from "react-dom";
import {useStableEvent} from "./useStableEvent";
import {textareaCaretTop} from "./textareaViewport";
import {expandView,foldView,foldRange,mapOffset,multipleEdit,occurrence,type Fold,type Span} from "./plainOperations";
import type {Change} from "./plainChanges";
import "./plainCommands.css";
import {lineCommand,pairedNames} from "./lineCommands";
import {latexCatalogue,latexCompletion} from "./latexCompletion";
import type {ProjectDocument} from "./types";

const selection=(el:HTMLTextAreaElement)=>({start:el.selectionStart,end:el.selectionEnd});
const normalized=(t:string)=>t.replace(/\r\n?/g,"\n");
export function usePlainCommands(ref:RefObject<HTMLTextAreaElement|null>,text:string,base:string|undefined,loaded:boolean,notice:(s:string)=>void,hide:()=>void,paper:ProjectDocument){
  const [picker,pick]=useState<{value:string;start:number;end:number;options?:{value:string;detail:string}[];suffix?:string}>();
  const box=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(picker){box.current?.showModal();box.current?.querySelector<HTMLElement>("input,button:not([tabindex])")?.focus()}},[picker]);
  const [folds,setFolds]=useState<Fold[]>([]);
  const [count,countTo]=useState(0);
  const [tracking,track]=useState(false),[review,open]=useState(false);
  const [changes,setChanges]=useState<{base:string;text:string;list:Change[]}>();
  const [checkpoint,setCheckpoint]=useState<string>();
  const [problem,fail]=useState("");
  const first=useRef<string|undefined>(undefined),multi=useRef<Span[]>([]),mouse=useRef<Span|undefined>(undefined);
  const marker=useRef(0),replaying=useRef(false),restore=useRef<number|undefined>(undefined);
  const generated=useRef(new Set<string>());
  const dialog=useRef<HTMLDialogElement>(null);
  const underlying=folds.length?normalized(text):text;
  const valid=folds.length&&folds.every(f=>underlying.slice(f.start,f.end)===f.hidden);
  const active=valid?folds:[];
  const view=valid?foldView(underlying,folds):text;
  const full=(n:number)=>valid?mapOffset(active,n):n;
  const lineOffsets=valid?active.map(f=>({
    end:mapOffset(active,f.end,false),
    delta:f.hidden.split("\n").length-f.token.split("\n").length
  })):undefined;
  useLayoutEffect(()=>{
    if(loaded&&first.current===undefined&&base!==undefined)first.current=normalized(base);
    if(folds.length&&!valid)setFolds([]);
  },[loaded,text,base,valid,folds]);
  const point=useStableEvent((n:number)=>{
    const el=ref.current;if(!el)return;
    el.focus({preventScroll:true});el.setSelectionRange(n,n);
    const y=textareaCaretTop(el,n);
    if(y<el.scrollTop||y>el.scrollTop+el.clientHeight-32)el.scrollTop=Math.max(0,y-el.clientHeight*.35);
  });
  const cursors=useStableEvent((ranges:Span[])=>{
    multi.current=ranges;countTo(ranges.length);
    const el=ref.current;if(!el)return;
    const lead=ranges.at(-1);
    if(lead){hide();el.setSelectionRange(lead.start,lead.end)}
    el.dispatchEvent(new CustomEvent("aw-cursors",{detail:ranges.slice(0,-1)}));
  });
  const reveal=useStableEvent((n:number)=>{
    cursors([]);
    if(active.length){restore.current=n;setFolds([])}
    else point(n);
  });
  useLayoutEffect(()=>{
    if(restore.current!==undefined){const at=restore.current;restore.current=undefined;point(at)}
  },[folds,point]);
  function accept(value:string){
    if(!active.length)return value;
    const decoded=expandView(value,active);
    if(!decoded){notice("Expand the folded passage before editing its marker.");return}
    setFolds(decoded.folds);
    return decoded.source;
  }
  const toggle=useStableEvent(()=>{
    const el=ref.current;if(!el)return;
    hide();cursors([]);
    const start=full(el.selectionStart),end=full(el.selectionEnd);
    const existing=active.find(f=>start>=f.start&&start<f.end);
    if(existing){
      const next=active.filter(f=>f!==existing);
      restore.current=mapOffset(next,existing.start,false);setFolds(next);return;
    }
    const source=normalized(text);
    const range=foldRange(source,{start,end});
    if(!range){notice("Select a passage or place the caret in a section or environment.");return}
    if(active.some(f=>range.start>f.start&&range.start<f.end||range.end>f.start&&range.end<f.end)){
      notice("Expand overlapping folds first.");return;
    }
    const hidden=source.slice(range.start,range.end);
    const lines=hidden.split("\n").length-Number(hidden.endsWith("\n"));
    let token:string;
    do{token="⟪… "+lines+"L · "+(++marker.current)+"⟫"+(hidden.endsWith("\n")?"\n":"")}while(source.includes(token));
    generated.current.add(token.trimEnd());
    const next=[...active.filter(f=>f.end<=range.start||f.start>=range.end),{...range,hidden,token}].sort((a,b)=>a.start-b.start);
    restore.current=mapOffset(next,range.start,false);setFolds(next);
  });
  const add=useStableEvent((all=false)=>{
    const el=ref.current;if(!el||el.readOnly)return;
    if(active.length){notice("Expand folds before adding cursors.");return}
    const ranges=multi.current.length?[...multi.current]:[selection(el)];
    if(ranges[0].start===ranges[0].end&&ranges.length===1){
      const word=occurrence(el.value,ranges);if(!word)return;
      el.setSelectionRange(word.start,word.end);ranges[0]=word;
      if(!all)return;
    }
    if(ranges.at(-1)!.start===ranges.at(-1)!.end)return;
    do{
      if(ranges.length>=100){notice("Up to 100 cursors. Use Find and replace for more.");break}
      const next=occurrence(el.value,ranges);if(!next)break;
      ranges.push(next);
    }while(all);
    if(ranges.length>1){
      const last=ranges.at(-1)!;
      point(last.start);cursors(ranges);
    }
  });
  const baseText=checkpoint??first.current;
  const current=changes&&changes.base===baseText&&changes.text===text?changes.list:undefined;
  useEffect(()=>{
    if(!tracking||baseText===undefined||current)return;
    let worker:Worker|undefined;
    const timer=setTimeout(()=>{
      try{
        worker=new Worker(new URL("./plainChanges.worker.ts",import.meta.url),{type:"module"});
        worker.onmessage=e=>{setChanges({text,base:baseText,list:e.data});worker?.terminate()};
        worker.onerror=()=>{fail("Could not compare this file. Refresh Aw to try again.");worker?.terminate()};
        worker.postMessage({base:baseText,text:normalized(text)});
      }catch{fail("Could not open the comparison worker.")}
    },review?0:900);
    return()=>{clearTimeout(timer);worker?.terminate()};
  },[tracking,review,baseText,text,current]);
  useEffect(()=>{
    const el=ref.current;if(!el)return;
    if(!tracking&&!changes)return;
    const marks=new Map<number,string>();
    if(current&&tracking&&!active.length)for(const h of current){
      const length=Math.max(1,h.after.split("\n").length-Number(h.after.endsWith("\n")));
      for(let j=0;j<length;j++)marks.set(h.line+j,!h.before?"add":!h.after?"remove":"edit");
    }
    el.dispatchEvent(new CustomEvent("aw-lines",{detail:marks}));
  },[current,tracking,valid,ref]);
  useEffect(()=>{if(review)dialog.current?.showModal()},[review]);
  const command=useStableEvent((name:string)=>{
    const el=ref.current;if(!el||!loaded)return;
    el.focus({preventScroll:true});notice("");
    if(name==="fold")toggle();
    if(name==="expand")reveal(full(el.selectionStart));
    if(name==="multiple")add();
    if(name==="allMatches")add(true);
    if(name==="changes"){hide();cursors([]);track(true);open(true)}
    if(name==="line"||name==="complete"||name==="pair"||name==="select"){
      if(active.length){notice("Expand folds first with Ctrl+Shift+].");return}
      const {start,end}=selection(el);
      if(name==="line")pick({start,end,value:el.value});
      if(name==="select"){const s=lineCommand(el.value,{start,end},"select")!;el.setSelectionRange(s.start,s.end)}
      if(name==="pair"){
        const pair=pairedNames(el.value,start);
        if(!pair||el.readOnly){notice("Place the caret inside a matching environment name.");return}
        cursors(pair);
      }
      if(name==="complete"){
        const m=latexCompletion(el.value,start,latexCatalogue(paper));
        if(!m||el.readOnly){notice("Place the caret inside a citation, reference or figure path.");return}
        pick({start:m.start,end:m.end,value:el.value,options:m.options,suffix:m.close});
      }
    }
  });
  const key=useStableEvent((e:KeyboardEvent)=>{
    if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key!=="F7"&&!multi.current.length)return;
    const el=ref.current;if(!el||e.target!==el||e.isComposing||e.defaultPrevented)return;
    const ctrl=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
    const request=ctrl&&!e.altKey?(e.code==="Space"?"complete":k==="g"?"line":k==="l"?"select":k==="e"&&e.shiftKey?"pair":""):"";
    if(request){e.preventDefault();e.stopPropagation();command(request);return}
    const action=e.altKey&&!ctrl?(k==="arrowup"?e.shiftKey?"copyUp":"up":k==="arrowdown"?e.shiftKey?"copyDown":"down":undefined):ctrl&&e.shiftKey&&k==="k"?"remove":undefined;
    const wrap=ctrl&&!e.altKey&&!e.shiftKey&&el.selectionEnd>el.selectionStart?(k==="b"?"textbf":k==="i"?"emph":""):"";
    if(action||wrap){
      e.preventDefault();e.stopPropagation();
      if(el.readOnly)return;
      if(active.length||multi.current.length){notice("Expand folds and use one selection for this command.");return}
      const s=selection(el),prefix="\\"+wrap+"{";
      const edit=action?lineCommand(el.value,s,action):{from:s.start,to:s.end,value:prefix+el.value.slice(s.start,s.end)+"}",start:s.start+prefix.length,end:s.end+prefix.length};
      if(!edit||edit.value===undefined||(!edit.value&&edit.from===edit.to))return;
      el.setSelectionRange(edit.from,edit.to);
      if(document.execCommand(edit.value?"insertText":"delete",false,edit.value))el.setSelectionRange(edit.start,edit.end);
      else el.setSelectionRange(s.start,s.end);
      return;
    }
    if(ctrl&&!e.altKey&&k==="d"){e.preventDefault();e.stopPropagation();add(e.shiftKey);return}
    if(ctrl&&e.shiftKey&&(e.code==="BracketLeft"||e.code==="BracketRight")){
      e.preventDefault();e.stopPropagation();command(e.code==="BracketLeft"?"fold":"expand");return
    }
    if(e.key==="F7"){
      e.preventDefault();e.stopPropagation();
      if(!current?.length){command("changes");return}
      const n=full(el.selectionStart),list=e.shiftKey?[...current].reverse():current;
      reveal((list.find(h=>e.shiftKey?h.start<n:h.start>n)??list[0]).start);return
    }
    if(!multi.current.length)return;
    if(e.key==="Escape"){e.preventDefault();e.stopPropagation();cursors([]);return}
    if(!ctrl&&!e.altKey&&!e.shiftKey&&["ArrowLeft","ArrowRight"].includes(e.key)){
      e.preventDefault();e.stopPropagation();
      const left=e.key==="ArrowLeft";
      const next=multi.current.map(s=>{
        const at=left?s.start:s.end;
        const n=s.start!==s.end?at:left?Math.max(0,at-(el.value.codePointAt(at-2)!>65535?2:1)):Math.min(el.value.length,at+(el.value.codePointAt(at)!>65535?2:1));
        return {start:n,end:n};
      });
      cursors(next);return
    }
    if(e.key.startsWith("Arrow")||["Home","End","Tab","PageUp","PageDown"].includes(e.key)||(ctrl&&k!=="v"&&k!=="control"))cursors([]);
  });
  const before=useStableEvent((e:InputEvent)=>{
    const el=ref.current;if(!el||replaying.current||el.readOnly)return;
    if(generated.current.size&&e.data?.includes("⟪…")&&[...generated.current].some(t=>e.data!.includes(t))){
      e.preventDefault();notice("Expand the folded passage before copying its contents.");return;
    }
    if(active.length&&e.cancelable){
      for(const f of active){
        const a=mapOffset(active,f.start,false),b=a+f.token.length;
        if((el.selectionEnd>a&&el.selectionStart<b)||(el.selectionStart===b&&e.inputType==="deleteContentBackward")||(el.selectionEnd===a&&e.inputType==="deleteContentForward")){
          e.preventDefault();notice("Double-click the fold to expand it before editing.");return;
        }
      }
    }
    if(!multi.current.length)return;
    const lead=multi.current.at(-1)!;
    if(el.selectionStart!==lead.start||el.selectionEnd!==lead.end||!e.cancelable||e.isComposing||e.inputType.startsWith("history")){cursors([]);return}
    const dir=e.inputType==="deleteContentBackward"?-1:e.inputType==="deleteContentForward"?1:0;
    const insert=dir?"":e.inputType==="insertLineBreak"?"\n":["insertText","insertFromPaste"].includes(e.inputType)?e.data:null;
    if(insert===null){cursors([]);return}
    e.preventDefault();
    if(insert.length*multi.current.length>1000000){notice("Paste is too large for multiple cursors.");return}
    const edit=multipleEdit(el.value,multi.current,normalized(insert),dir);
    if(!edit){cursors([]);return}
    if(!edit.remove&&!edit.insert)return;
    const top=el.scrollTop;
    replaying.current=true;
    try{
      el.setSelectionRange(edit.start,edit.start+edit.remove);
      if(document.execCommand(edit.insert?"insertText":"delete",false,edit.insert))cursors(edit.next);
      else{el.setSelectionRange(lead.start,lead.end);cursors([]);notice("This browser could not apply the edit.")}
      el.scrollTop=top;
    }finally{replaying.current=false}
  });
  useEffect(()=>{
    const el=ref.current;if(!el)return;
    const run=(e:Event)=>command((e as CustomEvent).detail);
    const down=(e:PointerEvent)=>{
      mouse.current=undefined;
      if(e.altKey&&!el.readOnly&&!active.length)mouse.current=selection(el);
      else if(multi.current.length)cursors([]);
    };
    const up=()=>{
      if(!mouse.current)return;
      const r=selection(el),list=multi.current.length?multi.current:[mouse.current];mouse.current=undefined;
      if(!list.some(s=>s.start<=r.end&&s.end>=r.start)&&list.length<100)cursors([...list,r]);
      else cursors([]);
    };
    const reset=()=>{if(!replaying.current&&multi.current.length)cursors([])};
    const clipboard=(event:ClipboardEvent)=>{
      if(!active.length)return;
      const {start,end}=selection(el);
      if(active.some(f=>mapOffset(active,f.start,false)<end&&mapOffset(active,f.end,false)>start)){
        event.preventDefault();
        if(event.type==="copy")event.clipboardData?.setData("text/plain",underlying.slice(full(start),full(end)));
        else notice("Expand the folded passage before cutting across it.");
      }
    };
    const dbl=(e:MouseEvent)=>{
      if(active.some(f=>mapOffset(active,el.selectionStart)>=f.start&&mapOffset(active,el.selectionStart)<f.end)){e.preventDefault();toggle()}
    };
    el.addEventListener("aw-command",run);el.addEventListener("beforeinput",before);
    el.addEventListener("keydown",key,true);el.addEventListener("pointerdown",down);el.addEventListener("pointerup",up);
    el.addEventListener("input",reset);el.addEventListener("blur",reset);el.addEventListener("dblclick",dbl);
    el.addEventListener("copy",clipboard);el.addEventListener("cut",clipboard);
    return ()=>{
      el.removeEventListener("aw-command",run);el.removeEventListener("beforeinput",before);
      el.removeEventListener("keydown",key,true);el.removeEventListener("pointerdown",down);el.removeEventListener("pointerup",up);
      el.removeEventListener("input",reset);el.removeEventListener("blur",reset);el.removeEventListener("dblclick",dbl);
      el.removeEventListener("copy",clipboard);el.removeEventListener("cut",clipboard);
    };
  },[ref,active.length?folds:null,command,key,cursors,before,toggle]);
  const status=<>
    {count>1&&<button onClick={()=>cursors([])}>{count} cursors ×</button>}
    {active.length>0&&<button onClick={()=>command("expand")}>{active.length} folded · Expand</button>}
    {tracking&&<button onClick={()=>command("changes")}>{current?.length??"…"} changes</button>}
  </>;
  function restoreChange(h:Change){
    const el=ref.current;
    if(!el||el.readOnly||!current||active.length||normalized(text)!==el.value)return;
    dialog.current?.close();open(false);point(h.start);
    el.setSelectionRange(h.start,h.start+h.after.length);
    if(!document.execCommand(h.before?"insertText":"delete",false,h.before))notice("Could not restore that change.");
  }
  const panel=picker?createPortal(<dialog ref={box} className="aw-changes aw-picker" onCancel={()=>pick(undefined)} aria-label={picker.options?"Complete argument":"Go to line"}>
    <header><strong>{picker.options?"Complete argument":"Go to line"}</strong><button tabIndex={-1} aria-label="Close" onClick={()=>pick(undefined)}>×</button></header>
    {picker.options?picker.options.map(o=><button key={o.value} onClick={()=>{
      box.current?.close();pick(undefined);const el=ref.current;
      if(!el||el.readOnly||el.value!==picker.value)return;
      el.focus();el.setSelectionRange(picker.start,picker.end);document.execCommand("insertText",false,o.value+(picker.suffix??""));
    }}>{o.value}<small>{o.detail}</small></button>):<form onSubmit={e=>{
      e.preventDefault();let line=Number(new FormData(e.currentTarget).get("line")),n=0;
      while(--line>0){const next=picker.value.indexOf("\n",n);if(next<0)break;n=next+1}
      box.current?.close();pick(undefined);if(ref.current?.value===picker.value)point(n);
    }}><input name="line" type="number" aria-label="Line number" required min={1} max={picker.value.split("\n").length}/><button>Go</button></form>}
  </dialog>,document.body):review&&createPortal(<dialog className="aw-changes" ref={dialog} onCancel={()=>open(false)} aria-label="File changes">
    <header><strong>Changes since {checkpoint===undefined?"opening":"checkpoint"}</strong>
      <button onClick={()=>{setCheckpoint(normalized(text));setChanges(undefined)}}>New checkpoint</button>
      <button onClick={()=>{track(false);open(false)}}>Hide marks</button>
      <button onClick={()=>open(false)} aria-label="Close changes">×</button></header>
    <small>Only this open file. Autosave keeps the comparison. Switching files or refreshing resets it.</small>
    {problem||(!current?"Comparing…":!current.length?"No changes.":null)}
    {current?.slice(0,100).map(h=><section key={h.start}>
      <button onClick={()=>{dialog.current?.close();open(false);reveal(h.start)}}>Line {h.line} ↗</button>
      <button disabled={ref.current?.readOnly||!!active.length} title={active.length?"Expand all folds first":"Undo this change in the editor"} onClick={()=>restoreChange(h)}>Restore</button>
      {h.before&&<pre className="removed">{h.before}</pre>}{h.after&&<pre>{h.after}</pre>}
    </section>)}
    {current&&current.length>100&&<small>Showing the first 100 changes. F7 navigates all changes.</small>}
  </dialog>,document.body);
  return {view,full,status,panel,accept,lineOffsets,folded:!!active.length,multi:count>1,reveal};
}
