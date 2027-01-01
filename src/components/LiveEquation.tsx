import {memo,useEffect,useState} from "react";
import {X} from "lucide-react";
import {editableCaret,editableText} from "../editableText";
import {mathParts} from "../mathText";
import {mathPreview} from "../mathPreview";
import "katex/dist/katex.min.css";
import "./liveEquation.css";

function formulaAtCaret(el:HTMLElement){
  const raw=el instanceof HTMLTextAreaElement;
  const offset=raw?el.selectionStart:editableCaret(el);
  if(offset===undefined||(raw?offset!==el.selectionEnd:!window.getSelection()?.isCollapsed))return;
  const text=raw?el.value:editableText(el);
  // Start at a paragraph break so a truncated opening dollar cannot turn
  // ordinary words between two inline expressions into an equation.
  const start=Math.max(0,offset-4500);
  const fragment=text.slice(start,offset+4100);
  const caret=offset-start;
  const boundary=fragment.lastIndexOf("\n\n",caret-2);
  const from=boundary>=0?boundary+2:start?fragment.indexOf("\n")+1:0;
  if((start&&!from)||from>caret)return;
  const local=fragment.slice(from);
  const at=caret-from;
  return mathParts(local,Infinity).find(part=>part.math&&part.start<at&&at<=part.end)?.text;
}

export default memo(function LiveEquation({macros}:{macros?:Record<string,string>}){
  const [formula,show]=useState<string>();
  useEffect(()=>{
    let timer:number|undefined;
    function inspect(event:Event){
      clearTimeout(timer);
      const el=event.target;
      if(!(el instanceof HTMLElement)||!el.matches('textarea[aria-label="Plain LaTeX source"],p.source-chunks[contenteditable="true"]')){
        show(undefined);return;
      }
      if(event instanceof InputEvent&&event.isComposing)return;
      timer=window.setTimeout(()=>{
        show(document.activeElement===el?formulaAtCaret(el):undefined);
      },170);
    }
    function hide(event:Event){
      const target=event instanceof FocusEvent?event.relatedTarget:event.target;
      if(target instanceof Element&&target.closest(".live-equation"))return;
      clearTimeout(timer);show(undefined);
    }
    function key(e:KeyboardEvent){
      if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End","Backspace","Delete","Enter"].includes(e.key))inspect(e);
    }
    document.addEventListener("input",inspect,true);
    document.addEventListener("keyup",key,true);
    document.addEventListener("pointerdown",hide,true);
    document.addEventListener("focusout",hide,true);
    return ()=>{
      clearTimeout(timer);
      document.removeEventListener("input",inspect,true);
      document.removeEventListener("keyup",key,true);
      document.removeEventListener("pointerdown",hide,true);
      document.removeEventListener("focusout",hide,true);
    };
  },[]);
  if(!formula)return null;
  const html=mathPreview(formula,true,macros);
  if(!html)return null;
  return <aside className="live-equation" aria-label="Equation preview" onMouseDown={e=>e.preventDefault()}>
    <header>Equation preview<button type="button" aria-label="Dismiss equation preview" onClick={()=>show(undefined)}><X size={14}/></button></header>
    <div dangerouslySetInnerHTML={{__html:html}}/>
  </aside>;
});
