import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,utimes} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chooseRecentManuscript,recentManuscript} from './recentManuscript.ts';
import {recentRefreshTarget,followsRecent} from '../src/recentManuscript.ts';
import {createPaperProject} from './projectFiles.ts';
import {getProject} from './projects.ts';
import type {ProjectDocument} from '../src/types.ts';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const root=(text='Body')=>`\\documentclass{article}\n\\begin{document}\n${text}\n\\end{document}`;

test('recent follows a changed included passage to its owning root; PDF and figure rebuilds do not count',()=>{
 const sources={'old.tex':root(),'new.tex':root('\\input{parts/body}'),'parts/body.tex':'Latest paragraph'};
 const value=chooseRecentManuscript(sources,{'old.tex':10000,'new.tex':2000,'parts/body.tex':20000,'new.pdf':30000,'figure.pdf':40000},'old.tex');
 assert.equal(value?.file,'new.tex');assert.equal(value?.changedFile,'parts/body.tex');
 assert.equal(chooseRecentManuscript({...sources,'new.tex':root('% \\input{parts/body}')},{'old.tex':10000,'new.tex':2000,'parts/body.tex':20000},'old.tex')?.file,'old.tex');
});
test('shared includes and batch timestamps prefer the current root; a later independent version wins',()=>{
 const sources={'a.tex':root('\\include{shared}'),'b.tex':root('\\input{shared}'),'shared.tex':'Shared'};
 assert.equal(chooseRecentManuscript(sources,{'a.tex':1000,'b.tex':1000,'shared.tex':20000},'b.tex')?.file,'b.tex');
 assert.equal(chooseRecentManuscript(sources,{'a.tex':20400,'b.tex':20000,'shared.tex':1000},'b.tex')?.file,'b.tex');
 assert.equal(chooseRecentManuscript(sources,{'a.tex':23000,'b.tex':20000,'shared.tex':1000},'b.tex')?.file,'a.tex');
});
test('nested parent-relative inputs resolve inside the project, never to an outside file',()=>{
 const sources={'old.tex':root(),'notes/current.tex':root('\\input{../sections/body}'),'sections/body.tex':'Changed section','../secret.tex':'Outside'};
 assert.equal(chooseRecentManuscript(sources,{'old.tex':10000,'notes/current.tex':1000,'sections/body.tex':20000,'../secret.tex':99999},'old.tex')?.file,'notes/current.tex');
 assert.equal(chooseRecentManuscript({...sources,'notes/current.tex':root('\\input{../../secret}')},{'old.tex':10000,'notes/current.tex':1000,'../secret.tex':99999},'old.tex')?.file,'old.tex');
});
test('other recent manuscripts are unique, newest first, bounded and point to owning roots',()=>{
 const sources:Record<string,string>={},modified:Record<string,number>={};
 for(let i=0;i<18;i++){sources[`note-${i}.tex`]=root();modified[`note-${i}.tex`]=10000+i*2000;}
 sources['note-2.tex']=root('\\input{parts/detail}');sources['parts/detail.tex']='Changed section';modified['parts/detail.tex']=100000;
 const result=chooseRecentManuscript(sources,modified,'note-0.tex')!;
 assert.equal(result.file,'note-2.tex');assert.equal(result.changedFile,'parts/detail.tex');
 const others=result.alternatives!;assert.equal(others.length,12);assert.equal(others[0].file,'note-17.tex');
 assert.ok(!others.some(item=>item.file==='note-2.tex'||item.file==='parts/detail.tex'));
 assert.equal(new Set(others.map(item=>item.file)).size,others.length);
 assert.ok(others.every((item,i)=>!i||item.changedAt<=others[i-1].changedAt));
});
test('recent discovery is read-only and sees a new source version without touching named pins or main selection',async()=>{
 const home=await mkdtemp(path.join(os.tmpdir(),'aw-recent-')),p=await createPaperProject(home,'Synthetic recent');
 const {root:folder}=await getProject(home,p.id),registry=path.join(home,'.paperfocus/projects.json');
 const before=await readFile(registry);
 await writeFile(path.join(folder,'new-note.tex'),root());await utimes(path.join(folder,'main.tex'),10,10);
 const value=await recentManuscript(home,p.id);assert.equal(value?.file,'new-note.tex');
 assert.deepEqual(await readFile(registry),before);
});
test('refresh follows Recent by default but never overrides drafts, continuations, links, active typing or an opt-out',()=>{
 const doc={project:{id:'p',mainFile:'old.tex'},rootFiles:['old.tex','new.tex']} as ProjectDocument;
 const recent={file:'new.tex',changedFile:'new.tex',changedAt:new Date().toISOString()},state={paragraphEdits:{},sourceSaveContinuation:undefined};
 const options={follow:true,linked:false,editing:false};
 assert.equal(followsRecent({getItem:()=>null},'p'),true);assert.equal(followsRecent({getItem:()=> 'off'},'p'),false);
 assert.equal(recentRefreshTarget(recent,doc,state,options),'new.tex');
 assert.equal(recentRefreshTarget(recent,doc,{...state,paragraphEdits:{p:'Unfinished'}},options),undefined);
 assert.equal(recentRefreshTarget(recent,doc,{...state,destination:'notebook'},options),undefined);
 for(const blocked of [{follow:false},{linked:true},{editing:true}])assert.equal(recentRefreshTarget(recent,doc,state,{...options,...blocked}),undefined);
 assert.equal(recentRefreshTarget({...recent,file:'unknown.tex'},doc,state,options),undefined);
 assert.equal(recentRefreshTarget(recent,doc,{...state,sourceSaveContinuation:{} as any},options),undefined);
});
test('document menu presents Recent and its startup toggle beside existing named pins',async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../',import.meta.url)),configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,watch:null},appType:'custom',logLevel:'error'});
 try{
  const {ManuscriptSwitcher}=await server.ssrLoadModule('/src/components/ManuscriptSwitcher.tsx');
  const document={project:{id:'trial',name:'Synthetic',mainFile:'old.tex',folder:'paper',createdAt:'2026-01-01',manuscriptPins:{notes:'old.tex'}},rootFiles:['old.tex','new.tex'],files:['old.tex','new.tex'],paragraphs:[],nodes:[],revision:'test'};
  const noop=async()=>{};
  const html=renderToStaticMarkup(createElement(ManuscriptSwitcher,{document,disabled:false,recent:{file:'new.tex',changedFile:'new.tex',changedAt:'2026-11-29T00:00:00Z',alternatives:[{file:'old.tex',changedFile:'parts/body.tex',changedAt:'2026-11-28T20:00:00Z'}]},followRecent:true,onFollowRecent:()=>{},onRefreshRecent:noop,onSelect:noop,onCreate:noop,onVersion:noop,onPurpose:noop,onPin:noop,onPinSlides:noop,onSectionFile:noop}));
  assert.match(html,/<strong>Recent<\/strong><small>new.tex/);assert.match(html,/Open on startup/);assert.match(html,/<input type="checkbox" checked=""/);
  assert.match(html,/<strong>Research notes<\/strong><small>old.tex/);
  assert.match(html,/aria-label="Other recent changes"/);assert.match(html,/aria-label="Recently changed manuscripts"/);
  assert.match(html,/<strong>old.tex<\/strong>/);assert.match(html,/parts\/body.tex/);assert.match(html,/<time dateTime="2026-11-28T20:00:00Z"/);
 }finally{await server.close();}
});
