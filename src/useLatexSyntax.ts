import {createContext,useContext,useEffect,useLayoutEffect,useRef,type RefObject} from "react";
export const SyntaxEnabled=createContext(true);
import {latexTokens} from "./latexTokens";

const observers = new Map<Element,(visible:boolean)=>void>();
let viewport: IntersectionObserver | undefined;
function visibleOnly(node:HTMLElement, update:(visible:boolean)=>void) {
  viewport ??= new IntersectionObserver(entries=>{
    for(const entry of entries) observers.get(entry.target)?.(entry.isIntersecting);
  },{rootMargin:"240px"});
  observers.set(node,update);
  viewport.observe(node);
  return ()=>{viewport?.unobserve(node); observers.delete(node); update(false);};
}

// Use the browser's paint layer. No markup is inserted into editable text.
export function colorize(root:HTMLElement,prefix=""){
  const runs:Array<{node:Text;at:number}>=[];
  let text=prefix;
  const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);
  for(let n=walk.nextNode();n;n=walk.nextNode()){
    if(n instanceof Text){if(n.length){runs.push({node:n,at:text.length});text+=n.data;}}
    else if(n.nodeName==="BR")text+="\n";
    else if(n instanceof HTMLElement&&n.classList.contains("source-chunk")&&text)text+="\n\n";
  }
  let i=0;
  const added:Array<[Highlight,StaticRange]>=[];
  for(const token of latexTokens(text)){
    while(i<runs.length&&runs[i].at+runs[i].node.length<=token.start)i++;
    const key="aw-tex-"+token.tone;
    let group=CSS.highlights.get(key);
    if(!group){group=new Highlight(); group.priority=-2; CSS.highlights.set(key,group);}
    for(let j=i;j<runs.length&&runs[j].at<token.end;j++){
      const {node,at}=runs[j];
      const range=new StaticRange({startContainer:node,endContainer:node,startOffset:Math.max(0,token.start-at),endOffset:Math.min(node.length,token.end-at)});
      group.add(range);added.push([group,range]);
    }
  }
  return ()=>{for(const [group,range] of added)group.delete(range);};
}
function supported(){return typeof Highlight!=="undefined"&&typeof StaticRange!=="undefined"&&!!CSS.highlights;}
export function useBlockSyntax(ref:RefObject<HTMLElement|null>){
  const enabled=useContext(SyntaxEnabled);
  useEffect(()=>{
    const node=ref.current;
    if(!enabled||!node||!supported())return;
    let frame=0,clear:(()=>void)|undefined;
    const schedule=()=>{
      if(frame)return;
      frame=requestAnimationFrame(()=>{frame=0;clear?.();clear=colorize(node);});
    };
    const changes=new MutationObserver(schedule);
    return visibleOnly(node,visible=>{
      if(visible){changes.observe(node,{subtree:true,characterData:true,childList:true});schedule();}
      else {changes.disconnect();cancelAnimationFrame(frame);frame=0;clear?.();clear=undefined;}
    });
  },[ref,enabled]);
}

// A textarea cannot expose its text to the Highlight API. Mirror the text in
// one inert node, retaining native selection, undo, IME and the real caret.
export function useTextareaSyntax(ref:RefObject<HTMLTextAreaElement|null>,value:string){
  const enabled=useContext(SyntaxEnabled);
  const redraw=useRef<(()=>void)|undefined>(undefined);
  useLayoutEffect(()=>{
    const node=ref.current;
    if(!enabled||!node||!supported())return;
    const layer=document.createElement("div");
    layer.className="tex-mirror";layer.ariaHidden="true";layer.inert=true;
    let frame=0,clear:(()=>void)|undefined;
    const scroll=()=>{layer.scrollTop=node.scrollTop;layer.scrollLeft=node.scrollLeft;};
    const size=()=>{
      const style=getComputedStyle(node);
      Object.assign(layer.style,{top:node.offsetTop+"px",left:node.offsetLeft+"px",width:node.clientWidth+"px",height:node.clientHeight+"px",font:style.font,lineHeight:style.lineHeight,padding:style.padding,letterSpacing:style.letterSpacing,tabSize:style.tabSize,whiteSpace:style.whiteSpace,wordBreak:style.wordBreak,overflowWrap:style.overflowWrap});
      scroll();
    };
    const observer=new ResizeObserver(size);
    const typography=new MutationObserver(size);
    let timer=0;
    const refresh=()=>{
      clearTimeout(timer);cancelAnimationFrame(frame);
      clear?.();clear=undefined;
      const current=node.value;
      if(!current||current.length>32000){
        // Never block a burst of typing on a full-file layout or token pass.
        layer.hidden=true;node.classList.remove("syntax-ready");
        if(!current||current.length>500000)return;
        timer=window.setTimeout(()=>{
          if(current!==node.value)return;
          layer.textContent=current+"\u200b";layer.hidden=false;size();
          clear=colorize(layer);node.classList.add("syntax-ready");
        },220);
        return;
      }
      layer.textContent=current+"\u200b";layer.hidden=false;
      node.classList.add("syntax-ready");
      frame=requestAnimationFrame(()=>{size();clear=colorize(layer);});
    };
    const remove=()=>{
      redraw.current=undefined;clearTimeout(timer);cancelAnimationFrame(frame);
      observer.disconnect();typography.disconnect();node.removeEventListener("scroll",scroll);
      node.classList.remove("syntax-ready");layer.remove();clear?.();clear=undefined;
    };
    return visibleOnly(node,visible=>{
      if(!visible){remove();return;}
      node.parentElement?.append(layer);
      observer.observe(node);node.addEventListener("scroll",scroll,{passive:true});
      typography.observe(node,{attributeFilter:["style"]});
      typography.observe(document.documentElement,{attributeFilter:["data-code-style"]});
      redraw.current=refresh;refresh();size();
    });
  },[ref,enabled]);
  useLayoutEffect(()=>{redraw.current?.();},[value]);
}
