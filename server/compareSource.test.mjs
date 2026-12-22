import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {lineDiff,sourceMarks} from '../src/lineDiff.ts';
import {differenceIndex} from '../src/pdfDifferences.ts';
import {changeReaders,registerChanges} from '../src/pdfChangeNavigation.ts';
test('formula edits match visible symbols, adjacent variables and scripts',()=>{
 const cases=[
   ['\\alpha_i','\\gamma_i','αi','γi','α','γ'],
   ['x\\leq y','x\\ge y','x ≤ y','x ≥ y','≤','≥'],
   ['x\\ne y','x=y','x ≠ y','x = y','≠','='],
   ['xy','xz','𝑥𝑦','𝑥𝑧','𝑦','𝑧'],
   ['x_i','x^i','xi','xi','i','i'],
   ['x_i^2-y','x_i^3-y','x2i − y','x3i − y','2','3'],
   ['\\frac{\\sigma^2}{n}','\\frac{\\tau^2}{n}','σ2 n','τ2 n','σ','τ'],
 ];
 for(const [a,b,l,r,old,next] of cases){
   const wrap=expr=>'Our estimate is '+expr+' in this case.';
   const match=differenceIndex(lineDiff(wrap('$'+a+'$'),wrap('$'+b+'$')));
   for(const [k,page] of [wrap(l),wrap(r)].entries()){
     assert.deepEqual(match[k](page).map(([s,e])=>page.slice(s,e)),[k?next:old],page);
   }
 }
 const d=lineDiff('\\begin{align}\nxy &= 2\n\\end{align}','\\begin{align}\nxz &= 2\n\\end{align}');
 assert.deepEqual(sourceMarks(d)[0].get(1),[[1,2]]);
});
test('equivalent notation stays clear and repeated formulas use their own context',()=>{
 const aliases=differenceIndex(lineDiff('$x_{i}\\leq y$','$x_i \\le y$'));
 assert.ok(aliases.every(side=>side.rows.size===0));
 const a='First $x+y=2$ and second $x+y=2$ are compared.';
 const page='First x+y=2 and second x+y=2 are compared.';
 const [match]=differenceIndex(lineDiff(a,a.replace('x+y','x-y')));
 assert.deepEqual(match(page),[[page.indexOf('+'),page.indexOf('+')+1]]);
});
test('comparison keeps identical words clear across rewrapping and a local edit',()=>{
 const a='Our estimate has low variance when the\nsample size is large enough.';
 const b='Our estimate\nhas high variance when the sample size\nis large enough.';
 const diff=lineDiff(a,b);
 const marks=sourceMarks(diff),pdf=differenceIndex(diff);
 for(const [k,page] of [a,b].entries()){
   const lines=page.split('\n');
   const expected=k?'high':'low';
   assert.deepEqual([...marks[k]].flatMap(([row,spans])=>spans.map(([s,e])=>lines[diff.rows[row][k]].slice(s,e))),[expected]);
   assert.deepEqual(pdf[k](page).map(([s,e])=>page.slice(s,e)),[expected]);
 }
 const reflow=lineDiff(a,b.replace('high','low'));
 for(const side of differenceIndex(reflow))assert.equal(side.rows.size,0);
 for(const side of sourceMarks(reflow))assert.equal(side.size,0);
});
test('moved paragraphs are not rewritten and a duplicate is still an addition',()=>{
 const p='Only the first sample is used for estimation.';
 const q='All remaining samples determine the confidence interval.';
 const moved=lineDiff([p,q].join('\n'),[q,p].join('\n'));
 for(const side of differenceIndex(moved))assert.equal(side.rows.size,0);
 for(const side of sourceMarks(moved))assert.equal(side.size,0);
 const extra=lineDiff(p,p+'\n'+p);
 assert.deepEqual([...sourceMarks(extra)[1].keys()],[1]);
});
test('comparison navigation locates adjacent edits on separate pages once, including additions',async()=>{
 const text=['First estimate has a larger variance.','Next bound uses a different sample.','An additional observation appears here.'];
 const [before,after]=differenceIndex(lineDiff('First estimate has a lower variance.\nNext bound uses a fixed sample.',text.join('\n')));
 assert.deepEqual([...before.rows],[0,1]);
 assert.deepEqual([...after.rows],[0,1,2]);
 const pane={},visited=[],pages=[];
 const release=registerChanges(pane,{numPages:3,getPage:async n=>{
   pages.push(n);
   return {getTextContent:async()=>({items:[{str:text[n-1],transform:[1,0,0,1,0,20],width:100}]}),getViewport:()=>({convertToViewportPoint:(x,y)=>[x,y]})};
 }},after,hit=>visited.push(hit.page));
 for(const row of [0,2,1])(await changeReaders.get(pane)(row))();
 assert.deepEqual(visited,[1,3,2]);
 assert.deepEqual(pages,[1,2,3]);
 release();
 assert.equal(changeReaders.has(pane),false);
});
import {comparisonPosition} from '../src/comparisonJump.ts';
test('comparison jumps follow shifted prose and map rewritten lines to the current manuscript',()=>{
 const page='An efficient estimator for the sample mean.';
 const source='Intro\n'+page+'\nConclusion';
 const hit={source,page:page.replace('efficient','efﬁcient'),point:15,fraction:0.9};
 const newer='New paragraph\r\n'+source;
 assert.equal(comparisonPosition(hit,newer),newer.replace(/\r/g,'').indexOf(page)+16);
 const rewritten='Intro\nA different proof.\nConclusion';
 const pos=comparisonPosition(hit,rewritten);
 assert.ok(pos>=rewritten.indexOf('A different')&&pos<rewritten.indexOf('Conclusion'));
});
test('PDF differences use surrounding context to highlight complete words across ligatures and wrapping',()=>{
 const old='The first estimator has low variance. The second estimator has low variance.';
 const [left,right]=differenceIndex(lineDiff(old,old.replace('low','high')));
 const page=old.replace('first','ﬁrst').replace('estimator','esti-\nmator');
 assert.deepEqual(left(page).map(([a,b])=>page.slice(a,b)),['low']);
 const newer=old.replace('low','high');
 assert.deepEqual(right(newer).map(([a,b])=>newer.slice(a,b)),['high']);
 const repeated=w=>[1,2,3].map(i=>'Page '+i+' contains the '+w+' estimate of our sample mean.').join('\n');
 const [match]=differenceIndex(lineDiff(repeated('previous'),repeated('new')));
 const first=repeated('previous').split('\n')[0];
 assert.deepEqual(match(first).map(([a,b])=>first.slice(a,b)),['previous']);
});
import {registerProject, hash} from './projects.ts';
import {compareSource,markPass} from './compareSource.ts';
import {recordReview} from './reviewHistory.ts';
import {revisionChoices} from '../src/revisionChoice.ts';
test('a substantial review survives external revisions and a later minor human correction',async t=>{
 const w=await mkdtemp(path.join(tmpdir(),'aw-supervised-'));
 t.after(()=>rm(w,{recursive:true,force:true}));
 const file='main.tex',dir=path.join(w,'paper');
 await mkdir(dir);
 const write=async body=>{
   const text='\\documentclass{article}\n\\begin{document}\n'+body+'\n\\end{document}';
   await writeFile(path.join(dir,file),text);return hash(text);
 };
 const first=await write('Supervised');
 const {id}=await registerProject(w,'paper','Review trial');
 const record=(kind,digest,previous)=>recordReview(w,{projectId:id,file,kind,digest,previous});
 await record('comments',first);
 await record('replies',first);
 const second=await write('Reviewed changes');
 await record('edits',second,first);
 const external=await write('Agent changes');
 await assert.rejects(record('comments',second));
 const typo=await write('Agent changes with small correction');
 await record('edits',typo,external);
 const h=await compareSource(w,id,file,'list');
 assert.equal(h.reviews.length,2);
 const {base}=revisionChoices(h,file,id,typo,[]);
 assert.equal(base.digest,second);
 assert.deepEqual([base.edits,base.comments,base.replies],[1,1,1]);
 assert.match((await compareSource(w,id,file,base.key)).source,/Reviewed changes/);
 const newer=await write('Another round');
 assert.equal(revisionChoices(h,file,id,newer,[]).base.digest,second);
 const peer={file,at:base.at+500,key:'peer',commit:'a'.repeat(40),digest:hash('incoming'),origin:'human'};
 const tracked={...peer,at:peer.at+1,key:'my-push',commit:'b'.repeat(40),digest:hash('pushed'),origin:'agent'};
 const updated={...h,incoming:[peer],github:[tracked]};
 assert.equal(revisionChoices(updated,file,id,newer,[]).base.key,'peer');
 assert.equal(revisionChoices(updated,file,id,peer.digest,[]).base.digest,second);
 const task={createdAt:new Date(base.at).toISOString(),sourceSnapshot:{rootFile:file,projectId:id},review:{kind:'comment',author:'human',body:'Explain'}};
 const historic={...h,saves:[{file,key:'copy',at:base.at+5}]};
 const assistant={...task,review:{...task.review,body:'Assistant',author:'assistant'}};
 assert.equal(revisionChoices(historic,file,id,newer,[task,task,assistant]).counts.get('copy'),1);
});
test('writing passes freeze both endpoints across multiple edits and reject stale or repeated finishes',async t=>{
 const w=await mkdtemp(path.join(tmpdir(),'aw-pass-'));
 t.after(()=>rm(w,{recursive:true,force:true}));
 const file='main.tex',dir=path.join(w,'paper');
 await mkdir(dir);
 const write=body=>writeFile(path.join(dir,file),'\\documentclass{article}\n\\begin{document}\n'+body+'\n\\end{document}');
 await write('Before');
 const {id}=await registerProject(w,'paper','Pass test');
 const start=await markPass(w,id,file,'Clarity');
 await write('First prompt');await write('Second prompt');
 await assert.rejects(markPass(w,id,file,'','current',hash('stale'),start.key));
 const end=await markPass(w,id,file,'','current',undefined,start.key);
 await write('Unrelated later edit');
 await assert.rejects(markPass(w,id,file,'','current',undefined,start.key));
 const list=await compareSource(w,id,file,'list');
 assert.equal(list.passes.length,2);
 assert.equal(list.incoming.length,0);
 assert.match((await compareSource(w,id,file,start.key)).source,/Before/);
 assert.match((await compareSource(w,id,file,end.key)).source,/Second prompt/);
 assert.match((await compareSource(w,id,file,'current')).source,/Unrelated later edit/);
});
import {collectOriginal} from './desktopGit.ts';
import {checked} from './commands.ts';

test('comparison retains a collaborator commit across subsequent commits and uncommitted changes',async t=>{
 const w=await mkdtemp(path.join(tmpdir(),'aw-original-'));
 t.after(()=>rm(w,{recursive:true,force:true}));
 const root=path.join(w,'paper'),file='main.tex',git=(...args)=>checked('git',args,root);
 await mkdir(root);
 await git('init','-b','main');
 await git('config','core.longpaths','true');
 await git('config','user.name','Local');await git('config','user.email','local@example.invalid');
 const write=async body=>writeFile(path.join(root,file),'\\documentclass{article}\n\\begin{document}\n'+body+'\n\\end{document}');
 await write('Sent');await git('add',file);await git('commit','--author=Peer <peer@example.invalid>','-m','Incoming');
 const {id}=await registerProject(w,'paper','Compare');
 await write('Edited');await git('commit','-am','Local pass');await write('Later');
 const key=await collectOriginal(w,id,file);
 assert.ok(key);assert.equal(await collectOriginal(w,id,file),key);
 const list=await compareSource(w,id,file,'list');
 assert.equal(list.incoming.length,1);assert.equal(list.incoming[0].author,'Peer');
 assert.match((await compareSource(w,id,file,list.incoming[0].key)).source,/Sent/);
 assert.match((await compareSource(w,id,file,'current')).source,/Later/);
 // Simulate a fetched GitHub branch without making any network request.
 await git('remote','add','origin','https://github.com/example/paper.git');
 await git('update-ref','refs/remotes/origin/main','HEAD');
 const tracked=await collectOriginal(w,id,file);
 assert.notEqual(tracked,key);
 const history=await compareSource(w,id,file,'list');
 assert.equal(history.incoming[0].author,'Peer');
 assert.equal(history.github.length,1);
 assert.equal(history.github[0].author,'Local');
 assert.equal(history.github[0].key,'saved-'+tracked);
 assert.match((await compareSource(w,id,file,history.github[0].key)).source,/Edited/);
 assert.equal(revisionChoices(history,file,id,hash('Later'),[]).base.author,'Peer');
 const handoff="aw/updates/agent/20261220T191212123Z.agent-pass."+"a".repeat(64)+".json";
 await mkdir(path.dirname(path.join(root,handoff)),{recursive:true});
 await writeFile(path.join(root,handoff),"{}");
 await git('add',file,handoff);await git('commit','--author=Peer <peer@example.invalid>','-m','Further revision');
 await git('update-ref','refs/remotes/origin/main','HEAD');
 await collectOriginal(w,id,file);
 const after=await compareSource(w,id,file,'list');
 assert.equal(after.incoming[0].commit,history.incoming[0].commit);
 assert.ok(after.github.some(v=>v.origin==='agent'));
});

test('changes preserve line numbers on both sides, including unequal replacements',()=>{
 const d=lineDiff("a\r\nb\r\nc\r\nd","a\nx\ny\nc");
 assert.deepEqual(d.rows,[[0,0],[1,1],[null,2],[2,3],[3,null]]);
 assert.deepEqual(d.changes,[1,4]);
 assert.equal(d.plus,2);assert.equal(d.minus,2);
 const large=Array.from({length:10000},(_,i)=>String(i));
 const changed=[...large];changed[24]='changed';changed[9900]='end';
 assert.equal(lineDiff(large.join('\n'),changed.join('\n')).changes.length,2);
});
test('new files and verified pre-sync and local copies stay scoped to the file',async t=>{
 const w=await mkdtemp(path.join(tmpdir(),'aw-compare-'));
 t.after(()=>rm(w,{recursive:true,force:true}));
 await mkdir(path.join(w,'paper'));
 const f='main.tex',text='\\documentclass{article}\n\\begin{document}\nCurrent\n\\end{document}';
 await writeFile(path.join(w,'paper',f),text);
 const {id}=await registerProject(w,'paper','Compare');
 await writeFile(path.join(w,'paper','second.tex'),'second');
 const dir=path.join(w,'.paperfocus/device-sync/reading',id),back=path.join(w,'.paperfocus/backups',id);
 for(const d of [back,path.join(dir,'receipts'),path.join(dir,'before')])await mkdir(d,{recursive:true});
 const key='a'.repeat(64),save='1797636393995-'+hash(f).slice(0,8)+'.tex';
 await writeFile(path.join(back,save),'draft');
 await writeFile(path.join(dir,'receipts',key+'.json'),JSON.stringify({version:1,projectId:id,key:'source/'+f,before:hash('old'),after:hash(text)}));
 await writeFile(path.join(dir,'before',key+'.blob'),'old');
 const list=await compareSource(w,id,f,'list');
 assert.equal(list.sync[0].key,key);assert.equal(list.saves[0].key,save);
 assert.equal((await compareSource(w,id,f,key)).source,'old');
 assert.equal((await compareSource(w,id,f,save)).source,'draft');
 assert.equal((await compareSource(w,id,'second.tex','current')).source,'second');
 for(const k of [key,save,'../main.tex'])await assert.rejects(compareSource(w,id,'second.tex',k));
 await writeFile(path.join(dir,'before',key+'.blob'),'changed');
 await assert.rejects(compareSource(w,id,f,key),/checksum/);
});
