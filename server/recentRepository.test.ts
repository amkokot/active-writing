import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,mkdir,readFile,writeFile,utimes} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createPaperProject} from './projectFiles.ts';
import {getProject,editableProject,publicDocument} from './projects.ts';
import {readingPins,applyReadingPins} from './syncDocumentPins.ts';
import {canonical,syncHash} from './syncProtocol.ts';
import {recentManuscript} from './recentManuscript.ts';
import {recentRefreshTarget} from '../src/recentManuscript.ts';
import {desktopServer} from '../scripts/desktopServer.mjs';

const exec=promisify(execFile);
const tex=(body:string)=>`\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`;
test('real repository pulls select the owning manuscript across nested wrappers and preserve reading pins',async()=>{
 const base=await mkdtemp(path.join(os.tmpdir(),'aw-recent-git-')),home=path.join(base,'reader');
 await mkdir(home);
 const project=await createPaperProject(home,'Disposable collaboration trial'),id=project.id;
 const folder=(await getProject(home,id)).root;
 const git=(cwd:string,...args:string[])=>exec('git',['-c','user.name=Aw trial','-c','user.email=aw-trial@example.invalid','-c','core.autocrlf=false',...args],{cwd});
 await mkdir(path.join(folder,'chapters'));await mkdir(path.join(folder,'sections'));await mkdir(path.join(folder,'archive'));
 await writeFile(path.join(folder,'main.tex'),tex('\\section{Earlier note}\nEarlier manuscript.'));
 await writeFile(path.join(folder,'overview.tex'),tex('\\section{Overview}\nStable collaborator overview.'));
 await writeFile(path.join(folder,'reader.tex'),'\\input{chapters/preamble}\n\\begin{document}\n\\input{chapters/latest}\n\\end{document}\n');
 await writeFile(path.join(folder,'chapters/preamble.tex'),'\\documentclass{article}\n');
 await writeFile(path.join(folder,'chapters/latest.tex'),'\\section{Current argument}\n\\input{../sections/evolving}\n');
 await writeFile(path.join(folder,'sections/evolving.tex'),'Original argument.\n');
 for(let i=0;i<20;i++)await writeFile(path.join(folder,`archive/note-${i}.tex`),tex(`Historical note ${i}.`));
 const pins={version:1 as const,overview:'overview.tex',notes:'main.tex',overviewTarget:'main.tex'};
 await applyReadingPins(home,id,pins,syncHash(canonical(readingPins((await getProject(home,id)).project))));
 const catalogueBefore=await readFile(path.join(home,'.paperfocus/projects.json'),'utf8');
 await git(base,'init','--bare','upstream.git');await git(folder,'init','-b','main');await git(folder,'add','.');await git(folder,'commit','-m','Initial synthetic notes');
 await git(folder,'remote','add','origin',path.join(base,'upstream.git'));await git(folder,'push','-u','origin','main');
 await git(base,'clone','--branch','main','upstream.git','collaborator');
 const writer=path.join(base,'collaborator');
 // Separate a genuine later edit from checkout's timestamp batch.
 await new Promise(resolve=>setTimeout(resolve,1100));
 await writeFile(path.join(writer,'sections/evolving.tex'),'Collaborator expanded the argument with a worked calculation.\n');
 await git(writer,'add','.');await git(writer,'commit','-m','Expand nested argument');await git(writer,'push');await git(folder,'pull','--ff-only');
 const first=await recentManuscript(home,id);assert.equal(first?.file,'reader.tex');assert.equal(first?.changedFile,'sections/evolving.tex');
 assert.equal(await readFile(path.join(home,'.paperfocus/projects.json'),'utf8'),catalogueBefore,'Discovery must not alter pins or main selection');
 const document=publicDocument(await editableProject(home,id)),state={paragraphEdits:{},sourceSaveContinuation:undefined},options={follow:true,linked:false,editing:false};
 assert.ok(document.rootFiles.includes('reader.tex'));assert.ok(!document.rootFiles.includes('chapters/latest.tex'));
 assert.equal(recentRefreshTarget(first,document,state,options),'reader.tex');
 assert.equal(recentRefreshTarget(first,document,{...state,paragraphEdits:{p:'Human draft'}},options),undefined);
 const server=desktopServer(home,path.resolve('dist'));await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const origin=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
  const hint=await (await fetch(`${origin}/api/paperfocus/manuscripts/recent?projectId=${id}`)).json();assert.equal(hint.recent.file,'reader.tex');
  const response=await fetch(origin+'/api/paperfocus/projects',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({action:'select',projectId:id,mainFile:hint.recent.file,expected:{mainFile:document.project.mainFile,revision:document.revision}})});
  const opened=await response.json();assert.equal(response.status,200,JSON.stringify(opened));assert.equal(opened.document.project.mainFile,'reader.tex');
  assert.ok(opened.document.paragraphs.some((p:any)=>p.text.includes('worked calculation')));
  assert.deepEqual(readingPins(opened.document.project),pins,'Opening Recent keeps explicit reading pins');
 }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
 // A new independent version, delivered by the same pull route, becomes Recent.
 await new Promise(resolve=>setTimeout(resolve,1100));
 await writeFile(path.join(writer,'version-3.tex'),tex('\\section{Next argument}\nNew independent version.'));
 await git(writer,'add','.');await git(writer,'commit','-m','Add next version');await git(writer,'push');await git(folder,'pull','--ff-only');
 assert.equal((await recentManuscript(home,id))?.file,'version-3.tex');
 await writeFile(path.join(folder,'main.pdf'),'%PDF-rebuilt');assert.equal((await recentManuscript(home,id))?.file,'version-3.tex');
 // Leave one stable, old-mtime selection for a browser refresh trial.
 await utimes(path.join(folder,'main.tex'),10,10);
 if(process.env.AW_RECENT_TRIAL_RECEIPT)await writeFile(process.env.AW_RECENT_TRIAL_RECEIPT,JSON.stringify({home,id,folder,base,expected:'version-3.tex'}));
});
