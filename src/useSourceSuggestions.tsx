import {useEffect,useLayoutEffect,useRef,useState,type RefObject} from "react";
import {latexCatalogue,latexCompletion,type LatexCompletion} from "./latexCompletion";
import type {ProjectDocument} from "./types";

type Menu={match:LatexCompletion;caret:number;selected:number;left:number;top:number};

/** Leave ordinary typing to the textarea. Only look up keys after a short
 * pause in an unfinished argument. Position against the visible syntax layer. */
export function useSourceSuggestions(ref:RefObject<HTMLTextAreaElement|null>,paper:ProjectDocument,enabled:boolean){
  const [menu,setMenu]=useState<Menu>();
  const choose=useRef<(i:number)=>void>(()=>{});
  const latest=useRef(paper);
  useLayoutEffect(()=>{latest.current=paper},[paper]);
  useEffect(()=>{
    const el=ref.current;
    if(!enabled||!el){setMenu(undefined);return}
    let catalogue:ReturnType<typeof latexCatalogue>|undefined;
    let indexed:ProjectDocument|undefined;
    let pending:number|undefined,current:Menu|undefined;
    const close=()=>{
      clearTimeout(pending);
      if(current){current=undefined;setMenu(undefined)}
    };
    const suggest=()=>{
      if(el!==document.activeElement||el.selectionStart!==el.selectionEnd||el.readOnly)return;
      const caret=el.selectionStart,value=el.value;
      const prior=value.slice(Math.max(0,caret-1024),caret);
      if(!/\\(?:[a-zA-Z]*cite[a-zA-Z]*|[a-zA-Z]*ref|includegraphics)\*?(?:\[[^\]\n]*\]){0,2}\{[^{}\n]*$/.test(prior))return;
      if(!catalogue||indexed!==latest.current){
        indexed=latest.current;
        catalogue=latexCatalogue(indexed);
      }
      const match=latexCompletion(value,caret,catalogue);
      if(!match)return;
      const mirror=el.parentElement?.querySelector<HTMLElement>(".tex-window>div");
      const offset=caret-Number(mirror?.dataset.start);
      let left=6,top=Math.max(0,el.clientHeight-225);
      if(mirror?.firstChild&&offset>=0&&offset<=(mirror.firstChild.textContent?.length??0)){
        const range=document.createRange();
        range.setStart(mirror.firstChild,offset);range.collapse(true);
        const box=range.getBoundingClientRect(),rect=el.getBoundingClientRect();
        const scale=el.offsetWidth/rect.width;
        left=Math.max(0,Math.min(el.clientWidth-345,(box.left-rect.left)*scale));
        const y=(box.bottom-rect.top)*scale;
        const height=Math.min(220,match.options.length*48+12);
        top=y+height+5<=el.clientHeight?y+5:Math.max(0,(box.top-rect.top)*scale-height-5);
      }
      current={match,caret,selected:0,left,top};setMenu(current);
    };
    const input=(e:Event)=>{
      close();
      if(e instanceof InputEvent&&!e.isComposing&&/^(insertText|deleteContentBackward)$/.test(e.inputType))
        pending=window.setTimeout(suggest,115);
    };
    choose.current=i=>{
      if(!current)return;
      const {match,caret}=current;close();
      if(el.value!==match.source||el.selectionStart!==caret||el.selectionEnd!==caret||el.readOnly)return;
      const value=match.options[i].value+match.close;
      el.setSelectionRange(match.start,match.end);
      if(!document.execCommand("insertText",false,value)){
        el.setRangeText(value,match.start,match.end,"end");
        el.dispatchEvent(new Event("input",{bubbles:true}));
      }
    };
    const key=(e:KeyboardEvent)=>{
      if(!current||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||
        el.selectionStart!==current.caret||el.selectionEnd!==current.caret||current.match.source!==el.value){close();return}
      const count=current.match.options.length;
      if(!["ArrowUp","ArrowDown","Enter","Tab","Escape"].includes(e.key)){close();return}
      e.preventDefault();e.stopPropagation();
      if(e.key==="Escape")return close();
      if(e.key==="Enter"||e.key==="Tab")return choose.current(current.selected);
      current={...current,selected:(current.selected+(e.key==="ArrowUp"?-1:1)+count)%count};
      setMenu(current);
    };
    el.addEventListener("input",input);el.addEventListener("keydown",key,true);
    for(const name of ["pointerdown","blur","scroll","compositionstart"])el.addEventListener(name,close);
    return ()=>{
      close();el.removeEventListener("input",input);el.removeEventListener("keydown",key,true);
      for(const name of ["pointerdown","blur","scroll","compositionstart"])el.removeEventListener(name,close);
    };
  },[enabled,paper.project.id,paper.project.mainFile,ref]);
  return menu&&<div className="latex-completion" style={{position:"absolute",left:menu.left,top:menu.top}} role="listbox" aria-label="LaTeX suggestions" onMouseDown={e=>e.preventDefault()}>
    {menu.match.options.map((o,i)=><button type="button" key={o.value} tabIndex={-1} role="option" aria-selected={menu.selected===i}
      ref={node=>{
        const list=node?.parentElement;
        if(!node||!list||i!==menu.selected)return;
        if(node.offsetTop<list.scrollTop)list.scrollTop=node.offsetTop;
        else if(node.offsetTop+node.offsetHeight>list.scrollTop+list.clientHeight)
          list.scrollTop=node.offsetTop+node.offsetHeight-list.clientHeight;
      }}
      onClick={()=>choose.current(i)}><strong>{o.value}</strong><small>{o.detail}</small></button>)}
  </div>;
}
