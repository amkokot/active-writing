import {preferenceAt} from "../comparisonPreference";
import {PreferredMark} from "./Preference";
import type {lineDiff} from "../lineDiff";
export function markedLine(line:string,ranges:Array<[number,number]>|undefined,diff:ReturnType<typeof lineDiff>,side:number,file:string,row:number){
  if(!ranges?.length)return line;
  const parts:React.ReactNode[]=[];
  let cursor=0;
  for(const [start,end] of ranges){
    const choice=preferenceAt(diff,side,file,row,start);
    parts.push(line.slice(cursor,start),choice?<PreferredMark key={start} choice={choice} text={line.slice(start,end)}/>:<mark key={start}>{line.slice(start,end)}</mark>);
    cursor=end;
  }
  parts.push(line.slice(cursor));
  return parts;
}
