import test from 'node:test';
import assert from 'node:assert/strict';
import {editableRangeAt,editableRangesAt} from '../src/editableText.ts';
class FakeElement {
 nodeType=1;parentNode:FakeElement|undefined;ownerDocument:any;tagName:string;childNodes:any[];empty:boolean;constructor(tagName:string,childNodes:any[]=[],empty=false){this.tagName=tagName;this.childNodes=childNodes;this.empty=empty;for(const c of childNodes)c.parentNode=this;}
 get lastChild(){return this.childNodes.at(-1);}get textContent(){return this.childNodes.map(n=>n.textContent??'').join('');}
 matches(selector:string){return this.empty&&selector.includes('[data-empty=true]');}getAttribute(){return null;}
}
function fixture(nodes:any[]){
 let walkers=0,visits=0;const root=new FakeElement('P',nodes);
 const doc={createTreeWalker(_root:any,_mask:any,filter:any){walkers++;const list:any[]=[];function add(n:any){for(const c of n.childNodes??[]){if(filter.acceptNode(c)===1)list.push(c);add(c);}}add(root);let i=0;return{nextNode(){visits++;return list[i++];}};},createRange(){let point:any;return{setStart(node:any,offset:number){point={node,offset};},setStartBefore(node:any){point={node:node.parentNode,offset:node.parentNode.childNodes.indexOf(node)};},setStartAfter(node:any){point={node:node.parentNode,offset:node.parentNode.childNodes.indexOf(node)+1};},selectNodeContents(node:any){point={node,offset:0,selected:true};},collapse(start:boolean){if(point?.selected){point={node:point.node,offset:start?0:point.node.childNodes.length};}},get point(){return point;}};}};
 root.ownerDocument=doc;return{root:root as unknown as HTMLElement,counts:()=>({walkers,visits})};
}
const text=(value:string)=>({nodeType:3,textContent:value,childNodes:[],parentNode:undefined});
function globals(){const beforeElement=globalThis.Element,beforeFilter=globalThis.NodeFilter;Object.assign(globalThis,{Element:FakeElement,NodeFilter:{SHOW_TEXT:4,SHOW_ELEMENT:1,FILTER_ACCEPT:1,FILTER_SKIP:3}});return()=>Object.assign(globalThis,{Element:beforeElement,NodeFilter:beforeFilter});}
test('batched gutter ranges match individual caret ranges across nodes, BRs and arbitrary offset order',()=>{
 const restore=globals();try{const f=fixture([new FakeElement('SPAN',[text('abc')]),new FakeElement('BR'),new FakeElement('SPAN',[text('xy\nz')])]);const offsets=[0,3,4,6,9,2,0,100];const batched=editableRangesAt(f.root,offsets)as any[];for(let i=0;i<offsets.length;i++)assert.deepEqual(batched[i].point,(editableRangeAt(f.root,offsets[i])as any).point);}finally{restore();}
});
test('large source gutters make one DOM walk rather than one walk per line',()=>{
 const restore=globals();try{const f=fixture(Array.from({length:2000},()=>text('x\n'))),ranges=editableRangesAt(f.root,Array.from({length:2000},(_,i)=>i*2));assert.equal(ranges.length,2000);assert.equal(f.counts().walkers,1);assert.ok(f.counts().visits<=2001,JSON.stringify(f.counts()));}finally{restore();}
});
test('batched ranges retain blank-tail caret semantics and handle an empty source',()=>{
 const restore=globals();try{const empty=new FakeElement('SPAN',[],true),f=fixture([text('a'),empty]);assert.deepEqual((editableRangesAt(f.root,[1])[0]as any).point,(editableRangeAt(f.root,1)as any).point);const blank=fixture([]);assert.deepEqual((editableRangesAt(blank.root,[0])[0]as any).point,(editableRangeAt(blank.root,0)as any).point);}finally{restore();}
});
