import assert from'node:assert/strict';import{test}from'node:test';import{mkdtemp,mkdir,writeFile,readFile}from'node:fs/promises';import{tmpdir}from'node:os';import path from'node:path';
import{checked}from'./commands.ts';import{registerProject}from'./projects.ts';import{previewGitCommit,commitReviewedGit}from'./projectGitCommit.ts';import{privateSyncPath}from'./deviceSync.ts';
async function fixture(){
 const base=await mkdtemp(path.join(tmpdir(),'aw-commit-review-')),home=path.join(base,'project'),paper=path.join(home,'paper'),repo=path.join(base,'checkout'),support=path.join(base,'desktop-github');
 await mkdir(paper,{recursive:true});await mkdir(repo);await mkdir(path.join(support,'state/plans'),{recursive:true});
 await writeFile(path.join(paper,'main.tex'),'\\documentclass{article}\n\\begin{document}\nNew wording.\n\\end{document}');await writeFile(path.join(paper,'second.tex'),'second revision');
 const p=await registerProject(home,'paper','Commit review');
 for(const name of ['main.tex','second.tex'])await writeFile(path.join(repo,name),'original');
 await checked('git',['init','-b','main'],repo);await checked('git',['config','user.name','Trial'],repo);await checked('git',['config','user.email','trial@example.invalid'],repo);await checked('git',['add','.'],repo);await checked('git',['commit','-m','Initial'],repo);await checked('git',['remote','add','origin','https://github.com/example/review.git'],repo);
 const b={project:p.id,workspace:home,checkout:repo,url:'https://github.com/example/review.git',repository:'example/review',branch:'main',allow_paths:['main.tex','second.tex']};
 await writeFile(path.join(support,'state/repositories.json'),JSON.stringify({projects:{[p.id]:b}}));await writeFile(path.join(support,'state/plans','a'.repeat(64)+'.json'),JSON.stringify({binding:b,files:['main.tex','second.tex'].map(n=>({path:n,source:path.join(paper,n)}))}));
 return{home,paper,repo,id:p.id};
}
test('commit review lists mapped edits only; publisher receives only selected reviewed bytes',async()=>{
 const f=await fixture();await writeFile(path.join(f.paper,'private.npy'),'bulk');
 const p=await previewGitCommit(f.home,f.id);assert.deepEqual(p.commitPreview.files.map(v=>v.path).sort(),['main.tex','second.tex']);
 const raw=JSON.parse(await readFile(await privateSyncPath(f.home,`git/${f.id}/commit-previews/${p.commitPreview.id}.json`),'utf8'));let calls=0;
 await commitReviewedGit(f.home,f.id,p.commitPreview.id,['main.tex'],'Explain the argument',{publish:async(_support,args)=>{
  calls++;if(args[0]==='prepare'){const spec=JSON.parse(await readFile(args[4],'utf8'));assert.deepEqual(spec.files.map((v:any)=>v.path),['main.tex']);assert.equal(spec.message,'Explain the argument');return{planned:true,review:'review',plan:'plan',expected_head:p.status.head,files:[{path:'main.tex',sha256:raw.files.find((v:any)=>v.path==='main.tex').sha256,previous_sha256:raw.files.find((v:any)=>v.path==='main.tex').previous}]};}
  return{phase:'pushed',remote_verified:true};
 }});assert.equal(calls,2);assert.equal(await readFile(path.join(f.repo,'second.tex'),'utf8'),'original');
});
test('source edits after review block publication before any publisher call',async()=>{
 const f=await fixture(),p=await previewGitCommit(f.home,f.id);await writeFile(path.join(f.paper,'main.tex'),'new human edit');let called=false;
 await assert.rejects(commitReviewedGit(f.home,f.id,p.commitPreview.id,['main.tex'],'Update',{publish:async()=>{called=true;return{};}}),/changed since review/);assert.equal(called,false);
});
test('unreviewed paths and duplicate selections are refused',async()=>{
 const f=await fixture(),p=await previewGitCommit(f.home,f.id);
 await assert.rejects(commitReviewedGit(f.home,f.id,p.commitPreview.id,['private.npy'],'Update'),/outside this review/);
 await assert.rejects(commitReviewedGit(f.home,f.id,p.commitPreview.id,['main.tex','main.tex'],'Update'),/Select/);
});
