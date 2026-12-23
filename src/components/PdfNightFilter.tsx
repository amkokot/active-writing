import { memo, useContext, useEffect, useId, useState, type RefObject } from "react";
import { PdfColors, paperMatrix } from "../paperColors";
import { OPS, type PDFDocumentProxy, type PDFPageProxy } from "pdfjs-dist";

type Region = { x:number; y:number; width:number; height:number };
const cache = new WeakMap<PDFPageProxy, Promise<Region[]>>();

// Imported PDFs (Form XObjects) and bitmap images have real rectangular
// boundaries. Work in fractional page coordinates so zoom never invalidates them.
async function figureBoxes(page:PDFPageProxy) {
  const view = page.getViewport({scale:1});
  const {fnArray, argsArray} = await page.getOperatorList();
  const stack:DOMMatrix[] = [], boxes:Region[] = [];
  let matrix = new DOMMatrix(view.transform);
  function add([x,y,right,bottom]:number[]) {
    const a=matrix.transformPoint({x,y}), b=matrix.transformPoint({x:right,y:bottom});
    // A rotated/skewed bounding box can cover unrelated body text.
    if (Math.abs(matrix.b * matrix.a) > 1e-5 || Math.abs(matrix.c * matrix.d) > 1e-5) return;
    const left=Math.max(0,Math.min(a.x,b.x)), top=Math.max(0,Math.min(a.y,b.y));
    const w=Math.min(view.width,Math.max(a.x,b.x))-left;
    const h=Math.min(view.height,Math.max(a.y,b.y))-top;
    if (!(w>8 && h>8) || boxes.length>=32) return;
    const box={x:left/view.width,y:top/view.height,width:w/view.width,height:h/view.height};
    if (boxes.some(r=>r.x<=box.x && r.y<=box.y && r.x+r.width>=box.x+box.width && r.y+r.height>=box.y+box.height)) return;
    boxes.push(box);
  }
  for (let i=0;i<fnArray.length;i++) {
    const args=argsArray[i];
    switch(fnArray[i]) {
      case OPS.save: stack.push(matrix); break;
      case OPS.restore:
      case OPS.paintFormXObjectEnd: matrix=stack.pop()??matrix; break;
      case OPS.transform: matrix=matrix.multiply(new DOMMatrix(args)); break;
      case OPS.paintFormXObjectBegin:
        stack.push(matrix);
        if(args[0]) matrix=matrix.multiply(new DOMMatrix(args[0]));
        if(args[1]) add(args[1]);
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject: add([0,0,1,1]); break;
    }
  }
  return boxes;
}

type FilterProps = {
  canvas:RefObject<HTMLCanvasElement|null>;document:PDFDocumentProxy;pageNumber:number;inspect:boolean;
};
export const PdfNightFilter=memo(function PdfNightFilter({darkDisplay,...props}:FilterProps & {darkDisplay:boolean}) {
  const colors=useContext(PdfColors);
  return colors || darkDisplay ? <PageFilter {...props} matrix={colors && paperMatrix(colors)}/> : null;
});
function PageFilter({canvas,document,pageNumber,inspect,matrix}:FilterProps & {matrix?:string}) {
  const id="aw-night-"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const [boxes,setBoxes]=useState<Region[]>([]);
  useEffect(()=>{
    const node=canvas.current;
    node?.style.setProperty("--pdf-night","url(#"+id+")");
    return ()=>{node?.style.removeProperty("--pdf-night")};
  },[canvas,id]);
  useEffect(()=>{
    if(!inspect)return;
    let cancelled=false;
    void document.getPage(pageNumber).then(async page=>{
      if(cancelled)return;
      const pending=cache.get(page)??figureBoxes(page);
      cache.set(page,pending);
      const regions=await pending;
      if(!cancelled)setBoxes(regions);
    }).catch(()=>{/* Color-preserving fallback still works without geometry. */});
    return ()=>{cancelled=true};
  },[document,pageNumber,inspect]);
  // Reverse brightness while retaining a softer version of the ink hue.
  // A single linear transform maps antialiased edges toward the dark page
  // instead of restoring the white fringe around colored glyphs.
  return <svg width="0" height="0" aria-hidden="true" style={{position:"absolute",pointerEvents:"none"}}>
    <defs><filter id={id} x="0" y="0" width="1" height="1" primitiveUnits="objectBoundingBox" colorInterpolationFilters="sRGB">
      {matrix ? <feColorMatrix in="SourceGraphic" result="night" values={matrix}/> : <>
      <feColorMatrix in="SourceGraphic" result="ink" values="
         .15 -.54 -.41 0 .9
        -.45  .06 -.41 0 .9
        -.45 -.54  .19 0 .9
           0    0    0 1  0"/>
      {/* Lift midtones for colored links over change and comment highlights. */}
      <feComponentTransfer in="ink" result="night">
        <feFuncR type="table" tableValues="0 .1 .23 .4 .55 .66 .74 .8 .85 .9 1"/>
        <feFuncG type="table" tableValues="0 .1 .23 .4 .55 .66 .74 .8 .85 .9 1"/>
        <feFuncB type="table" tableValues="0 .1 .23 .4 .55 .66 .74 .8 .85 .9 1"/>
      </feComponentTransfer>
      </>}
      {boxes.map((box,i)=><feOffset key={i} in="SourceGraphic" {...box} dx="0" dy="0" result={"fig"+i}/>)}
      <feMerge>
        <feMergeNode in="night"/>
        {boxes.map((_,i)=><feMergeNode key={i} in={"fig"+i}/>)}
      </feMerge>
    </filter></defs>
  </svg>;
}
