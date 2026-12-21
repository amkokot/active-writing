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
     const positions=new Map<string,number>();
     for(let y=j;y<n;y++)positions.set(b[y],positions.has(b[y])?-1:y);
     const mid=(i+m)>>1;
     for(let d=0;d<m-i;d++){
       const x=mid+(d%2?(d+1)/2:-d/2),y=positions.get(a[x])??-1;
       if(y<j)continue;
       gap(i,x,j,y,depth+1);rows.push([x,y]);gap(x+1,m,y+1,n,depth+1);
       i=m;j=n;break;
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
