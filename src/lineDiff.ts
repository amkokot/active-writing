import {comparisonScanner,type ComparisonWord} from "./comparisonMath.ts";
export type Pair=[number|null,number|null];
// Align equal runs. Split large gaps on unique common lines, keeping the
// quadratic table small even when comparing two unrelated manuscripts.
export function align(a:string[],b:string[]):Pair[]{
 const rows:Pair[]=[];
 let budget=2_000_000;
 function gap(i:number,m:number,j:number,n:number,depth:number){
   while(i<m&&j<n&&a[i]===b[j])rows.push([i++,j++]);
   let tail=0;
   while(i<m&&j<n&&a[m-1]===b[n-1]){m--;n--;tail++;}
   const cost=(m-i+1)*(n-j+1);
   if(i<m&&j<n&&cost<=Math.min(budget,180000)){
     budget-=cost;
     const width=n-j+1,start=i,left=j,dp=new Uint32Array(cost);
     const at=(x:number,y:number)=>(x-start)*width+y-left;
     for(let x=m-1;x>=i;x--)for(let y=n-1;y>=j;y--)
       dp[at(x,y)]=a[x]===b[y]?1+dp[at(x+1,y+1)]:Math.max(dp[at(x+1,y)],dp[at(x,y+1)]);
     while(i<m&&j<n){
       if(a[i]===b[j])rows.push([i++,j++]);
       else if(dp[at(i+1,j)]>=dp[at(i,j+1)])rows.push([i++,null]);
       else rows.push([null,j++]);
     }
   }else if(i<m&&j<n&&depth<14){
     // Common words may repeat throughout a long reflowed passage even
     // when its phrases are unique. Prefer a phrase to an isolated word.
     for(const width of [5,1]){
     if(i===m||m-i<width||n-j<width)continue;
     const positions=new Map<string,number>();
     const key=(s:string[],p:number)=>width===1?s[p]:s.slice(p,p+width).join("\0");
     for(let y=j;y<=n-width;y++){
       const value=key(b,y);
       positions.set(value,positions.has(value)?-1:y);
     }
     const mid=(i+m-width)>>1;
     for(let d=0;d<=m-i-width;d++){
       const x=mid+(d%2?(d+1)/2:-d/2),y=positions.get(key(a,x))??-1;
       if(y<j)continue;
       gap(i,x,j,y,depth+1);
       for(let k=0;k<width;k++)rows.push([x+k,y+k]);
       gap(x+width,m,y+width,n,depth+1);
       i=m;j=n;break;
     }
     }
   }
   while(i<m)rows.push([i++,null]);
   while(j<n)rows.push([null,j++]);
   while(tail-->0)rows.push([m++,n++]);
 }
 gap(0,a.length,0,b.length,0);
 return rows;
}
export function lineDiff(left:string,right:string){
 const split=(s:string)=>s?s.replace(/\r\n?/g,"\n").split("\n"):[];
 const a=split(left),b=split(right);
 const rows:Pair[]=[],changes:number[]=[];
 let removed:number[]=[],added:number[]=[],plus=0,minus=0;
 function flush(){
   if(!removed.length&&!added.length)return;
   changes.push(rows.length);plus+=added.length;minus+=removed.length;
   for(let k=0;k<Math.max(removed.length,added.length);k++)rows.push([removed[k]??null,added[k]??null]);
   removed=[];added=[];
 }
 for(const [x,y] of align(a,b)){
   if(x===null)added.push(y!);
   else if(y===null)removed.push(x);
   else{flush();rows.push([x,y]);}
 }
 flush();
 return {a,b,rows,changes,plus,minus};
}

type Word=ComparisonWord & {row:number;changed:boolean};
const identity=(w:Word)=>(w.script||"")+w.value;
// Lines still locate edits in the original files. Match the words in a whole
// changed passage so an insertion doesn't shift every subsequent comparison.
export function passageWords(diff:ReturnType<typeof lineDiff>, pdf=false){
 const sides:Word[][]=[[],[]];
 const scan=[comparisonScanner(pdf),comparisonScanner(pdf)];
 let from=[0,0];
 function flush(){
   if(sides.some((s,k)=>s.length===from[k]))return;
   const [a,b]=sides.map((s,k)=>s.slice(from[k]).map(identity));
   for(const [x,y] of align(a,b))if(x!==null&&y!==null){
     sides[0][from[0]+x].changed=false;
     sides[1][from[1]+y].changed=false;
   }
 }
 let inGap=false;
 for(const [row,[x,y]] of diff.rows.entries()){
   const changed=x===null||y===null||diff.a[x]!==diff.b[y];
   if(!changed&&inGap)flush();
   if(changed&&!inGap)from=sides.map(s=>s.length);
   inGap=changed;

   for(const k of [0,1]){
     const n=k?y:x;
     if(n===null)continue;
     const line=(k?diff.b:diff.a)[n];
     scan[k](line,word=>{
       if(changed||pdf)sides[k].push({...word,row,changed});
     });
   }
 }
 if(inGap)flush();

 // Pair leftover phrases once each, including paragraphs moved across
 // unchanged lines. An extra copy of an existing paragraph stays added.
 const [a,b]=sides;
 const width=5;
 function phrase(words:Word[],i:number){
   if(!words[i].changed||i+width>words.length)return;
   for(let j=1;j<width;j++)if(!words[i+j].changed||words[i+j].row>words[i+j-1].row+1)return;
   return words.slice(i,i+width).map(identity).join("\0");
 }
 const starts=new Map<string,number[]>();
 for(let i=a.length-1;i>=0;i--){
   const key=phrase(a,i);
   if(!key)continue;
   const list=starts.get(key);
   if(list)list.push(i);else starts.set(key,[i]);
 }
 for(let j=0;j<b.length&&starts.size;j++){
   const key=phrase(b,j);
   if(!key)continue;
   const list=starts.get(key);
   while(list?.length){
     let i=list.pop()!;
     if(!phrase(a,i))continue;
     let p=j;
     while(a[i]?.changed&&b[p]?.changed&&identity(a[i])===identity(b[p])){
       a[i++].changed=false;b[p++].changed=false;
       if(a[i]?.row>a[i-1].row+1||b[p]?.row>b[p-1].row+1)break;
     }
     j=p-1;
     break;
   }
 }
 return sides;
}

export function sourceMarks(diff:ReturnType<typeof lineDiff>){
 return passageWords(diff).map(words=>{
   const rows=new Map<number,Array<[number,number]>>();
   for(const w of words)if(w.changed){
     let ranges=rows.get(w.row);
     if(!ranges)rows.set(w.row,ranges=[]);
     const prev=ranges.at(-1);
     if(prev&&prev[1]===w.start)prev[1]=w.end;
     else ranges.push([w.start,w.end]);
   }
   return rows;
 });
}
