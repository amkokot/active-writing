import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directPan } from '../src/directPan.ts';
import { loadChromePreferences } from '../src/chromePreferences.ts';

test('a single gesture reverses immediately at both boundaries, preserving fractional movement', () => {
  const pane = {
    scrollLeft: 0, scrollTop: 1000, scrollWidth: 789, clientWidth: 630, scrollHeight: 92000, clientHeight: 600,
    scrollTo({left, top}: {left:number;top:number}) {
      this.scrollLeft=Math.round(Math.max(0,Math.min(159,left)));
      this.scrollTop=Math.round(Math.max(0,Math.min(91400,top)));
    }
  };
  const pan = directPan(pane as unknown as HTMLElement);
  let timeStamp=0;
  const move=(deltaX:number, deltaY:number,options:Partial<WheelEvent>={})=>{
    let canceled=false;
    pan({target:pane,deltaX,deltaY,deltaMode:0,cancelable:true,timeStamp:timeStamp+=8,preventDefault(){canceled=true;},...options} as unknown as WheelEvent);
    return canceled;
  };
  assert.ok(move(533,0)); assert.equal(pane.scrollLeft,159);
  move(25,35);move(-1,15);assert.equal(pane.scrollLeft,158);assert.equal(pane.scrollTop,1050);
  move(-689,0); move(5,-16);assert.equal(pane.scrollLeft,5);assert.equal(pane.scrollTop,1034);
  for(let i=0;i<8;i++)move(0.25,0.125);
  assert.equal(pane.scrollLeft,7);assert.equal(pane.scrollTop,1035);
  for(const opt of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{cancelable:false},{defaultPrevented:true},{deltaMode:1}])assert.equal(move(0,10,opt),false);
  assert.equal(pane.scrollTop,1035);
});
test('existing installs regain pane pinch and can choose native scrolling independently',()=>{
  const read=(value:object)=>loadChromePreferences({getItem:()=>JSON.stringify(value)});
  assert.equal(read({panePinch:false}).browserPinch,false);
  assert.equal(read({nativePan:true}).browserPinch,false);
  assert.equal(read({browserPinch:true}).nativePan,false);
});
