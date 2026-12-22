export function markedLine(line:string,ranges?:Array<[number,number]>){
  if(!ranges?.length)return line;
  const parts:React.ReactNode[]=[];
  let cursor=0;
  for(const [start,end] of ranges){
    parts.push(line.slice(cursor,start),<mark key={start}>{line.slice(start,end)}</mark>);
    cursor=end;
  }
  parts.push(line.slice(cursor));
  return parts;
}
