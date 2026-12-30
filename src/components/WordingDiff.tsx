import {useEffect,useMemo,useState} from "react";
import {lineDiff,sourceMarks} from "../lineDiff";

export function WordingDiff({before,now,approximate}:{before:string;now:string;approximate:boolean}){
  const [stable,settle]=useState(now);
  useEffect(()=>{
    if(stable===now)return;
    const timer=setTimeout(()=>settle(now),450);return()=>clearTimeout(timer);
  },[now,stable]);
  const rendered=useMemo(()=>{
    if(before.length+stable.length>18000)return [before,stable];
    const diff=lineDiff(before,stable),marks=sourceMarks(diff);
    return [0,1].map(side=>diff.rows.map((pair,row)=>{
      const i=pair[side];if(i===null)return null;
      const text=(side?diff.b:diff.a)[i],ranges=marks[side].get(row)??[];
      let at=0;
      return <span key={row}>{i>0?"\n":""}{ranges.map(([a,b])=>{
        const prefix=text.slice(at,a);at=b;return <span key={a}>{prefix}<mark>{text.slice(a,b)}</mark></span>;
      })}{text.slice(at)}</span>;
    }));
  },[before,stable]);
  return <div className="aw-comment-diff"><small>When commented</small><blockquote>{rendered[0]}</blockquote>
    <small>{approximate?"Nearest current passage · verify location":"Current wording"}</small><blockquote>{now===stable?rendered[1]:now}</blockquote></div>;
}
