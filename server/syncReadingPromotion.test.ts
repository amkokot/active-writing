import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {validateReadingPromotion,extendReadingSelection} from './syncReadingPromotion.ts';
import {readingSelection} from './syncReading.ts';

async function fixture(){
 const home=await mkdtemp(path.join(tmpdir(),'aw-promote-')),id='report';
 await mkdir(path.join(home,'paper'),{recursive:true});await mkdir(path.join(home,'.paperfocus/device-sync/reading',id),{recursive:true});
 await writeFile(path.join(home,'.paperfocus/projects.json'),JSON.stringify({activeId:id,projects:[{id,name:'Reports',folder:'paper',mainFile:'main.tex',createdAt:'now'}]}));
 await writeFile(path.join(home,'paper/main.tex'),'Main note');await writeFile(path.join(home,'paper/new.tex'),'New note');
 const target=path.join(home,'.paperfocus/device-sync/reading',id,'selection.json');
 await writeFile(target,JSON.stringify({version:1,files:['main.tex'],roots:['main.tex'],notebooks:['shelf']}));
 return {home,id,target};
}
test('reading promotion adds reports idempotently and preserves current notebook and file choices',async()=>{
 const f=await fixture(),plan={version:1,files:['new.tex'],roots:['new.tex']};
 const first=await extendReadingSelection(f.home,f.id,plan,true);assert.equal(first.changed,true);
 const selected=await readingSelection(f.home,f.id);assert.deepEqual(selected?.notebooks,['shelf']);assert.deepEqual(selected?.files,['main.tex','new.tex']);
 await writeFile(f.target,JSON.stringify({...selected,files:[...selected!.files,'human-note.tex']}));
 assert.equal((await extendReadingSelection(f.home,f.id,plan)).changed,false);
 assert.ok((await readingSelection(f.home,f.id))?.files.includes('human-note.tex'));
 const before=await readFile(f.target,'utf8');await assert.rejects(extendReadingSelection(f.home,f.id,{version:1,files:['absent.tex'],roots:['absent.tex']},true));assert.equal(await readFile(f.target,'utf8'),before);
});
test('reading promotion rejects traversal, execution payloads, notebook changes and large nominations',()=>{
 for(const plan of [
  {version:1,files:['../escape.tex'],roots:[]},{version:1,files:['script.py'],roots:[]},
  {version:1,files:['new.tex'],roots:[],notebooks:['full-research']},
  {version:1,files:['new.tex'],roots:['other.tex']},{version:1,files:Array.from({length:33},(_,i)=>i+'.tex'),roots:[]}
 ])assert.throws(()=>validateReadingPromotion(plan));
});
