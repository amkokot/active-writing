import test from 'node:test';import assert from 'node:assert/strict';import{pdfWorkQueue}from'../src/pdfViewport.ts';
test('continuous trackpad gestures cannot starve visible PDF paint chunks',()=>{
 let now=0,id=0;const timers=new Map<number,{fn:()=>void,at:number}>();const q=pdfWorkQueue({now:()=>now,set:(fn,ms)=>{timers.set(++id,{fn,at:now+ms});return id},clear:id=>{timers.delete(id as number)}});
 const advance=(ms:number)=>{const end=now+ms;for(;;){const next=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;timers.delete(next[0]);next[1].fn();}now=end};
 const paints:number[]=[];const chunk=()=>{paints.push(now);if(paints.length<10)q.schedule(chunk)};q.schedule(chunk);
 for(let i=0;i<60;i++){q.pause();advance(20)}
 assert.ok(paints.length>=4,'Visible work must advance before the user stops scrolling');assert.ok(paints.every((t,i)=>t-(paints[i-1]??0)<=240));assert.ok(paints.length<9,'Gesture rendering stays throttled, not a drain-all burst');
 q.dispose();assert.equal(timers.size,0);
});
