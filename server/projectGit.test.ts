import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,mkdir,writeFile,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {checked} from './commands.ts';
import {registerProject} from './projects.ts';
import {projectGitStatus,checkProjectGit,moveProjectGit,linkProjectGit} from './projectGit.ts';
async function fixture(){
  const home=await mkdtemp(path.join(tmpdir(),'aw-desktop-git-')),root=path.join(home,'paper'),bare=path.join(home,'remote.git'),author=path.join(home,'author');
  await mkdir(root);await checked('git',['init','-b','main'],root);
  for(const [k,v]of [['user.name','Aw trial'],['user.email','trial@example.invalid']])await checked('git',['config',k,v],root);
  await writeFile(path.join(root,'main.tex'),'\\documentclass{article}\n\\begin{document}\nOriginal.\n\\end{document}\n');
  await checked('git',['add','main.tex'],root);await checked('git',['commit','-m','Initial'],root);
  await checked('git',['clone','--bare',root,bare],home);await checked('git',['clone',bare,author],home);
  await checked('git',['remote','add','origin','https://github.com/aw-test/trial.git'],root);
  const p=await registerProject(home,'paper','Git trial');
  for(const [k,v]of [['user.name','Aw trial'],['user.email','trial@example.invalid']])await checked('git',['config',k,v],author);
  let contacts=0;
  const network=async(cwd:string,args:string[])=>{contacts++;return checked('git',args.map(a=>a==='origin'?bare:a),cwd);};
  return {home,root,bare,author,id:p.id,network,contacts:()=>contacts};
}
test('checking GitHub refreshes tracking counts without changing working source',async()=>{
 const f=await fixture();await writeFile(path.join(f.author,'main.tex'),'Collaborator update');await checked('git',['add','.'],f.author);await checked('git',['commit','-m','Collaborator edit'],f.author);await checked('git',['push'],f.author);
 const before=await projectGitStatus(f.home,f.id),fresh=await checkProjectGit(f.home,f.id,'origin',{network:f.network});assert.equal(fresh.behind,1);assert.equal(fresh.head,before.head);assert.ok(fresh.fetchedAt);assert.match(await readFile(path.join(f.root,'main.tex'),'utf8'),/Original/);
});
test('desktop pull fast-forwards multi-file source; push sends commits without staging notes',async()=>{
  const f=await fixture();
  await mkdir(path.join(f.author,'sections'));await writeFile(path.join(f.author,'sections/new.tex'),'A new section.');
  await checked('git',['add','.'],f.author);await checked('git',['commit','-m','New section'],f.author);await checked('git',['push'],f.author);
  let status=await projectGitStatus(f.home,f.id);
  const pull=await moveProjectGit(f.home,f.id,'pull','origin',status.review,{network:f.network});
  assert.equal(await readFile(path.join(f.root,'sections/new.tex'),'utf8'),'A new section.');assert.notEqual(pull.status.head,status.head);
  await writeFile(path.join(f.root,'sections/new.tex'),'Committed change.');await checked('git',['add','.'],f.root);await checked('git',['commit','-m','Local commit'],f.root);
  await writeFile(path.join(f.root,'main.tex'),'UNCOMMITTED HUMAN EDIT');await writeFile(path.join(f.root,'private-data.txt'),'private');
  status=await projectGitStatus(f.home,f.id);assert.equal(status.changed,1);assert.deepEqual(status.paths,['main.tex']);
  await moveProjectGit(f.home,f.id,'push','origin',status.review,{network:f.network});
  assert.equal(await readFile(path.join(f.root,'main.tex'),'utf8'),'UNCOMMITTED HUMAN EDIT');
  const tree=await checked('git',['--git-dir',f.bare,'ls-tree','-r','--name-only','main'],f.home);
  assert.ok(!tree.includes('private-data'));assert.equal(await checked('git',['--git-dir',f.bare,'show','main:sections/new.tex'],f.home),'Committed change.');
  assert.equal((await projectGitStatus(f.home,f.id)).changed,1);
  await assert.rejects(linkProjectGit(f.home,f.id,f.author),/containing this project/);
  assert.equal((await linkProjectGit(f.home,f.id,f.root)).root,await import('node:fs/promises').then(fs=>fs.realpath(f.root)));
});
test('dirty pulls and stale reviews stop before contact; concurrent edits during fetch remain untouched',async()=>{
  const f=await fixture(),s=await projectGitStatus(f.home,f.id);
  await writeFile(path.join(f.root,'main.tex'),'HUMAN EDIT');
  await assert.rejects(moveProjectGit(f.home,f.id,'pull','origin',s.review,{network:f.network}),/uncommitted/);assert.equal(f.contacts(),0);
  await assert.rejects(moveProjectGit(f.home,f.id,'push','origin','0'.repeat(64),{network:f.network}),/changed/);assert.equal(f.contacts(),0);
  await checked('git',['restore','main.tex'],f.root);
  await assert.rejects(moveProjectGit(f.home,f.id,'pull','origin',s.review,{network:async(root,args)=>{await f.network(root,args);await writeFile(path.join(root,'main.tex'),'CONCURRENT EDIT');return '';}}),/changed during fetch/);
  assert.equal(await readFile(path.join(f.root,'main.tex'),'utf8'),'CONCURRENT EDIT');
});
test('divergent branches stop without merge commits or altered source; audited failure is retained',async()=>{
  const f=await fixture();
  for(const root of [f.root,f.author]){await writeFile(path.join(root,'main.tex'),root===f.root?'Desktop text':'Collaborator text');await checked('git',['add','.'],root);await checked('git',['commit','-m','Diverge'],root);}
  await checked('git',['push'],f.author);const s=await projectGitStatus(f.home,f.id);
  await assert.rejects(moveProjectGit(f.home,f.id,'pull','origin',s.review,{network:f.network}),/fast-forward|divergent/i);
  assert.equal((await projectGitStatus(f.home,f.id)).head,s.head);assert.equal(await readFile(path.join(f.root,'main.tex'),'utf8'),'Desktop text');
  const files=await readdir(path.join(f.home,'.paperfocus/device-sync/git',f.id));assert.ok(files.some(n=>n.endsWith('.json')));
  await checked('git',['remote','set-url','--push','origin','https://github.com/other/destination.git'],f.root);
  await assert.rejects(projectGitStatus(f.home,f.id),/push destinations/);
});
