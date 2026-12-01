import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeNotebookPresentation} from './syncNotebookPresentation.ts';
import {newExperimentNotebook,type ExperimentNotebook} from '../src/experiments.ts';
const base=():ExperimentNotebook=>({...newExperimentNotebook(),cells:[{id:'one',cell_type:'markdown',source:'Original',metadata:{paperfocus:{pinned:true,folder:'Notes'}}}]});
test('independent pin and folder changes combine with new prose and preserve input notebooks',()=>{
 const b=base(),l=structuredClone(b),r=structuredClone(b);l.cells[0].metadata.paperfocus!.pinned=false;r.cells[0].source='Expanded';r.cells[0].metadata.paperfocus!.folder='Reports';
 const got=mergeNotebookPresentation(b,l,r)!;assert.equal(got.cells[0].source,'Expanded');assert.equal(got.cells[0].metadata.paperfocus!.pinned,false);assert.equal(got.cells[0].metadata.paperfocus!.folder,'Reports');assert.equal(b.cells[0].source,'Original');assert.equal(r.cells[0].metadata.paperfocus!.pinned,true);
});
test('competing titles, prose, deletion and filing remain held',()=>{
 const b=base(),l=structuredClone(b),r=structuredClone(b);l.cells[0].metadata.paperfocus!.title='Human';r.cells[0].metadata.paperfocus!.title='Desktop';assert.equal(mergeNotebookPresentation(b,l,r),undefined);
 const x=structuredClone(b),y=structuredClone(b);x.cells[0].source='Human';y.cells[0].source='Desktop';assert.equal(mergeNotebookPresentation(b,x,y),undefined);
 const display=structuredClone(b);display.cells[0].metadata.paperfocus!.pinned=false;
 const deleted=structuredClone(b);deleted.cells=[];assert.equal(mergeNotebookPresentation(b,display,deleted),undefined);
 const filed=structuredClone(b);filed.cells[0].metadata.paperfocus!.filed=true;assert.equal(mergeNotebookPresentation(b,filed,y),undefined);
});
