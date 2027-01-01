import {useContext,useLayoutEffect,useRef,type RefObject} from "react";
import {SyntaxEnabled,colorize} from "./useLatexSyntax";

// The native editor owns wrapping, selection and undo. Ask it for the first
// and last visible offsets instead of laying out another copy of the file.
export function usePlainViewport(ref:RefObject<HTMLTextAreaElement|null>,value:string,folds?:{end:number;delta:number}[],mark?:{start:number;end:number}) {
  const comment=useRef(mark);
  const adjustments=useRef(folds);
  const enabled=useContext(SyntaxEnabled);
  const notify=useRef<(()=>void)|undefined>(undefined);
  const latest=useRef(value);
  useLayoutEffect(()=>{
    const input=ref.current;
    const host=input?.parentElement;
    if(!input||!host||typeof document.caretPositionFromPoint!=="function")return;
    const syntax=enabled&&typeof Highlight!=="undefined"&&!!CSS.highlights&&typeof StaticRange!=="undefined";
    const layer=document.createElement("div"), copy=document.createElement("div"), gutter=document.createElement("div");
    layer.className=syntax?"tex-mirror tex-window":"tex-window";gutter.className="source-line-numbers";
    layer.inert=gutter.inert=true;layer.ariaHidden=gutter.ariaHidden="true";
    layer.append(copy);host.append(layer,gutter);
    let frame=0,clear:(()=>void)|undefined,composing=false;
    let anchor=0,line=1,localEdit=false;
    let previous="",offset=-1,dirty=true;
    let firstRow=-1,needsText=true,paintY=0,localTyping=false,bufferGrowth=0,paintedLength=0;
    let cursors:{start:number;end:number}[]=[],marks=new Map<number,string>();
    const carets=document.createElement("div");
    carets.className="aw-caret-layer";layer.append(carets);
    const numbers=document.createElement("div");
    gutter.append(numbers);
    const hide=()=>{layer.hidden=true;input.classList.remove("syntax-ready");};
    const draw=()=>{
      frame=0;
      const rect=input.getBoundingClientRect(),width=input.clientWidth,height=input.clientHeight;
      if(composing||!width||!height){hide();return;}
      const style=getComputedStyle(input), scale=rect.width/input.offsetWidth;
      const pad=parseFloat(style.paddingTop),left=parseFloat(style.paddingLeft);
      const step=parseFloat(style.lineHeight),scroll=input.scrollTop;
      const row=Math.max(0,Math.floor((scroll-pad+1)/step));
      const y=row*step+pad-scroll;
      // Fractional trackpad deltas within a wrapped row only move the two
      // layers. Avoid native hit tests, tokenization and gutter measurements.
      if(!dirty&&!needsText&&!layer.hidden&&firstRow===row){
        copy.style.transform="translateY("+y+"px)";
        if(cursors.length||comment.current)carets.style.transform="translateY("+(y-paintY)+"px)";
        numbers.style.transform="translateY("+(y-paintY)+"px)";
        return;
      }
      const hit=(x:number,y:number)=>{
        const c=document.caretPositionFromPoint(rect.left+x*scale,rect.top+y*scale);
        return c?.offsetNode===input?c.offset:undefined;
      };
      // Inserting within a later hard line cannot rewrap the first row.
      // Reuse the buffered slice until the caret scrolls or geometry changes.
      const reuse=localTyping&&!dirty&&!layer.hidden&&firstRow===row&&offset>=0&&bufferGrowth<128;
      localTyping=false;
      const start=reuse?offset:scroll<=pad?0:hit(left+.1,1);
      const text=latest.current;
      if(start===undefined||start>text.length||style.direction!=="ltr"){
        hide();return;
      }
      // Include a little below the fold. A covered lower corner (e.g. the
      // selection toolbar) may have no native caret; keep the fallback bounded.
      const last=reuse?undefined:hit(width-2,height-1);
      const growth=text.length-paintedLength;
      const end=Math.min(text.length,reuse?start+previous.length+growth:last!==undefined&&last>=start?last+512:start+16384);
      bufferGrowth=reuse?bufferGrowth+Math.abs(growth):0;
      paintedLength=text.length;
      if(end-start>32768){hide();return;}
      const slice=text.slice(start,end);
      if(dirty){
        Object.assign(layer.style,{top:input.offsetTop+"px",left:input.offsetLeft+"px",width:width+"px",height:height+"px",
          font:style.font,lineHeight:style.lineHeight,paddingLeft:style.paddingLeft,paddingRight:style.paddingRight,
          letterSpacing:style.letterSpacing,tabSize:style.tabSize,whiteSpace:style.whiteSpace,
          wordBreak:style.wordBreak,overflowWrap:style.overflowWrap,visibility:syntax?"visible":"hidden"});
      }
      layer.hidden=false;
      firstRow=row;needsText=false;paintY=y;
      numbers.style.transform="translateY(0px)";
      copy.style.transform="translateY("+y+"px)";
      if(dirty||offset!==start||slice!==previous){
        clear?.();clear=undefined;
        previous=slice;offset=start;dirty=false;
        copy.dataset.start=String(start);
        copy.textContent=slice+"\u200b";
        if(syntax){
          const context=text.slice(Math.max(0,start-4096),start);
          clear=colorize(copy,context.slice(Math.max(0,context.lastIndexOf("\n\n"))));
        }
      }
      if(syntax)input.classList.add("syntax-ready");
      // Count only the distance scrolled. Typing below the first row leaves
      // its number unchanged. Programmatic replacements reset the anchor.
      const lo=Math.min(anchor,start),hi=Math.max(anchor,start);
      const span=text.slice(lo,hi);
      for(let pos=span.indexOf("\n");pos>=0;pos=span.indexOf("\n",pos+1))line+=start>anchor?1:-1;
      anchor=start;
      const range=document.createRange(),base=layer.getBoundingClientRect().top;
      if(carets.childElementCount)carets.replaceChildren();
      if(cursors.length||comment.current){
        carets.style.transform="none";
        for(const c of comment.current?[...cursors,comment.current]:cursors){
          if(c.end<start||c.start>Math.min(end,start+slice.length))continue;
          const a=Math.max(0,c.start-start),b=Math.min(slice.length,c.end-start);
          range.setStart(copy.firstChild!,a);range.setEnd(copy.firstChild!,Math.max(a+1,b));
          for(const r of range.getClientRects()){
            const mark=document.createElement("i");
            Object.assign(mark.style,{top:(r.top-base)/scale+"px",left:(r.left-rect.left)/scale+"px",width:(b>a?r.width/scale:2)+"px",height:r.height/scale+"px",opacity:b>a?".36":"1"});
            if(c===comment.current)mark.className="aw-source-comment";
            carets.append(mark);
          }
        }
      }
      const rows:Array<[number,number]>=[];
      let number=line;
      const first=start===0||text[start-1]==="\n"?0:(slice.indexOf("\n")+1||-1);
      for(let at=first;at>=0&&at<=slice.length;){
        if(at>0)number++;
        range.setStart(copy.firstChild!,at);range.setEnd(copy.firstChild!,at+1);
        const box=range.getBoundingClientRect();
        const top=(box.top-base)/scale;
        if(top>=height+step)break;
        const extra=adjustments.current?.reduce((sum,f)=>sum+(f.end<=start+at?f.delta:0),0)??0;
        rows.push([number+extra,top]);
        const next=slice.indexOf("\n",at);if(next<0)break;
        at=next+1;
      }
      rows.forEach(([n,top],i)=>{
        const label=(numbers.children[i] as HTMLElement|undefined)??numbers.appendChild(document.createElement("span"));
        if(label.textContent!==String(n))label.textContent=String(n);
        if(marks.size||label.dataset.change){
          const change=marks.get(n);
          if(change)label.dataset.change=change;else delete label.dataset.change;
        }
        label.style.top=top+"px";
      });
      while(numbers.children.length>rows.length)numbers.lastChild?.remove();
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(draw);};
    const resize=()=>{dirty=true;schedule();};
    const drawCursors=(e:Event)=>{cursors=(e as CustomEvent).detail;needsText=true;schedule()};
    const drawChanges=(e:Event)=>{marks=(e as CustomEvent).detail;needsText=true;schedule()};
    input.addEventListener("aw-cursors",drawCursors);
    input.addEventListener("aw-lines",drawChanges);
    const before=(e:InputEvent)=>{
      localEdit=input.selectionStart>anchor&&["insertText","insertLineBreak","deleteContentBackward","deleteContentForward","insertFromPaste"].includes(e.inputType);
      const firstBreak=previous.indexOf("\n");
      localTyping=(!needsText||localTyping)&&localEdit&&firstBreak>=0&&input.selectionStart>anchor+firstBreak
        &&input.selectionStart===input.selectionEnd&&e.inputType==="insertText"&&!!e.data&&e.data.length<16;
    };
    const begin=()=>{composing=true;hide();};
    const finish=()=>{composing=false;schedule();};
    notify.current=()=>{
      if(!localEdit)localTyping=false;
      needsText=true;
      if(!localEdit){anchor=0;line=1;offset=-1;}
      localEdit=false;schedule();
    };
    const observer=new ResizeObserver(resize),typography=new MutationObserver(resize);
    observer.observe(input);typography.observe(input,{attributeFilter:["style"]});
    typography.observe(document.documentElement,{attributeFilter:["data-code-style"]});
    input.addEventListener("scroll",schedule,{passive:true});
    input.addEventListener("beforeinput",before);
    input.addEventListener("compositionstart",begin);input.addEventListener("compositionend",finish);
    host.addEventListener("focusin",schedule);host.addEventListener("pointerup",schedule);
    schedule();
    return ()=>{
      cancelAnimationFrame(frame);clear?.();notify.current=undefined;
      observer.disconnect();typography.disconnect();
      input.removeEventListener("aw-cursors",drawCursors);input.removeEventListener("aw-lines",drawChanges);
      input.removeEventListener("scroll",schedule);input.removeEventListener("beforeinput",before);
      input.removeEventListener("compositionstart",begin);input.removeEventListener("compositionend",finish);
      host.removeEventListener("focusin",schedule);host.removeEventListener("pointerup",schedule);
      hide();layer.remove();gutter.remove();
    };
  },[ref,enabled]);
  useLayoutEffect(()=>{latest.current=value;adjustments.current=folds;comment.current=mark;notify.current?.();},[value,folds,mark]);
}
