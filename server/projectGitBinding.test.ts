import {test}from'node:test';import assert from'node:assert/strict';import{mkdtemp,mkdir,writeFile,readFile,realpath}from'node:fs/promises';import{tmpdir}from'node:os';import path from'node:path';
import{allowedGitFile,savedGitBinding,receiveGitReading,gitReadingMappings}from'./projectGitBinding.ts';
test('publication mappings resolve source aliases before comparing paper containment',async()=>{
 const base=await mkdtemp(path.join(tmpdir(),'aw-map-alias-')),paper=path.join(base,'paper'),alias=path.join(base,'alias'),support=path.join(base,'support');await mkdir(paper);await mkdir(support+'/state/plans',{recursive:true});await writeFile(paper+'/main.tex','source');await(await import('node:fs/promises')).symlink(paper,alias,process.platform==='win32'?'junction':'dir');
 const binding={project:'p',workspace:base,checkout:base,url:'https://github.com/example/paper.git',branch:'main',allow_paths:['main.tex'],support};await writeFile(support+'/state/plans/'+'a'.repeat(64)+'.json',JSON.stringify({binding:{...binding,repository:'example/paper'},files:[{path:'main.tex',source:alias+'/main.tex'}]}));
 assert.deepEqual([...(await gitReadingMappings(binding,paper))],[['main.tex','main.tex']]);
});
test('saved catalogue binds exact project/home and excludes bulk/private paths',async()=>{
 const base=await mkdtemp(path.join(tmpdir(),'aw-git-binding-')),home=path.join(base,'research'),checkout=path.join(base,'checkout'),support=path.join(base,'desktop-github/state');
 await mkdir(home);await mkdir(checkout);await mkdir(support,{recursive:true});
 await writeFile(path.join(support,'repositories.json'),JSON.stringify({projects:{sample:{project:'sample',workspace:home,checkout,url:'https://github.com/example/paper.git',branch:'main',allow_paths:['paper','.gitignore']}}}));
 assert.equal((await savedGitBinding(home,'sample'))?.checkout,await realpath(checkout));assert.equal(await savedGitBinding(home,'other'),undefined);
 for(const f of ['paper/a.npz','paper/checkpoints/model.pt','.paperfocus/notes.json','paper/data.zip','paper/../secret','README.md'])assert.equal(allowedGitFile(f,['paper']),false,f);
 assert.equal(allowedGitFile('paper/figure.pdf',['paper']),true);assert.equal(allowedGitFile('.gitignore',['.gitignore']),true);
});
test('mapped Git reading updates exact old bytes and holds independently edited passages',async()=>{
 const paper=await mkdtemp(path.join(tmpdir(),'aw-git-reading-'));await writeFile(path.join(paper,'one.tex'),'old');await writeFile(path.join(paper,'two.tex'),'human edits');
 const b=(s:string)=>Buffer.from(s),r=await receiveGitReading(paper,new Map([['manuscript/a.tex','one.tex'],['manuscript/b.tex','two.tex']]),[{file:'manuscript/a.tex',before:b('old'),after:b('new')},{file:'manuscript/b.tex',before:b('old'),after:b('remote')},{file:'unmapped.tex',before:b('old'),after:b('new')}]);
 assert.deepEqual(r.received,['manuscript/a.tex']);assert.deepEqual(r.held,['manuscript/b.tex','unmapped.tex']);assert.equal(await readFile(path.join(paper,'one.tex'),'utf8'),'new');assert.equal(await readFile(path.join(paper,'two.tex'),'utf8'),'human edits');
});
