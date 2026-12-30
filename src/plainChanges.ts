import {align} from "./lineDiff.ts";
export type Change={line:number;start:number;before:string;after:string};
export function plainChanges(checkpoint:string,current:string){
  const split=(t:string)=>t.match(/[^\n]*\n|[^\n]+$/g)??[];
  const a=split(checkpoint),b=split(current),changes:Change[]=[];
  let h:Change|undefined,start=0,line=1;
  for(const [x,y] of align(a,b)){
    if(x===null||y===null){
      if(!h){h={start,line,before:"",after:""};changes.push(h)}
      if(x!==null)h.before+=a[x];
      if(y!==null)h.after+=b[y];
    }else h=undefined;
    if(y!==null){start+=b[y].length;line++}
  }
  return changes;
}
