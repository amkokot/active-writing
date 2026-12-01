import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createPaperProject} from './projectFiles.ts';
import {readNotebook,writeNotebook,writeNotebookFromEditor} from './notebookStore.ts';
import type {NotebookEntry} from '../src/types.ts';
const entry=(id:string):NotebookEntry=>({id,title:id,manuscriptFile:'main.tex',notes:'Saved '+id,question:'',reply:'',proposal:'',status:'open',route:'codex',effort:2,handoffs:[],appliedChanges:[],createdAt:'2026-11-30T00:00:00Z',updatedAt:'2026-11-30T00:00:00Z'});
test('editor subset and empty snapshots retain omitted saved conversations',async()=>{
 const home=await mkdtemp(path.join(os.tmpdir(),'aw-editor-notebook-')),p=await createPaperProject(home,'Synthetic catalogue');
 const first=await writeNotebook(home,p.id,0,[entry('first'),entry('second')]);
 const empty=await writeNotebookFromEditor(home,p.id,first.revision,[]);assert.deepEqual(empty.entries,first.entries);
 const changed={...empty.entries[0],notes:'Human revised first'};
 const next=await writeNotebookFromEditor(home,p.id,empty.revision,[changed]);assert.equal(next.entries[0].notes,'Human revised first');assert.equal(next.entries[1].notes,'Saved second');
 await assert.rejects(writeNotebookFromEditor(home,p.id,first.revision,[]),/another window/);assert.deepEqual((await readNotebook(home,p.id)).entries,next.entries);
});
test('explicit guarded catalogue operations retain deliberate replacement semantics',async()=>{
 const home=await mkdtemp(path.join(os.tmpdir(),'aw-explicit-notebook-')),p=await createPaperProject(home,'Synthetic catalogue');
 const first=await writeNotebook(home,p.id,0,[entry('first')]);const removed=await writeNotebook(home,p.id,first.revision,[]);assert.deepEqual(removed.entries,[]);
});
