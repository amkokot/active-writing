import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { registerProject } from './projects.ts';
import { projectBuildFolder } from './projectStorage.ts';
import { latexMiddleware } from './latexPlugin.ts';

test('startup checks the saved PDF against the returned manuscript and omits private build data', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'aw-startup-'));
  const api = latexMiddleware(home);
  const server = createServer((req,res) => void api(req,res,()=>res.end()));
  try {
    await mkdir(path.join(home,'paper'));
    const file = path.join(home,'paper','main.tex');
    const source = String.raw`\documentclass{article}\begin{document}Hello\end{document}`;
    await writeFile(file, source);
    const project = await registerProject(home,'paper');
    await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const read = async () => (await fetch(`http://127.0.0.1:${addr.port}/api/paperfocus/document?startup=1&projectId=${project.id}`)).json();
    const paper = await read();
    assert.equal(paper.startupStatus,null);
    const folder = await projectBuildFolder(home,project.id);
    const record = {mainFile:project.mainFile, engine:paper.project.engine, mode:'full', success:true, sourceRevision:paper.revision, compiledAt:new Date().toISOString(), dependencies:['private'],sourceRanges:['private']};
    for (const name of ['last-compile.json','full-compile.json']) await writeFile(path.join(folder,name), JSON.stringify(record));
    const current = (await read()).startupStatus;
    assert.equal(current.fullVerified,true);
    assert.equal(current.stale,false);
    assert.ok(current.pdfUrl.includes(project.id));
    assert.ok(!JSON.stringify(current).includes('private'));
    await writeFile(file,source.replace('Hello','Changed'));
    const changed = (await read()).startupStatus;
    assert.equal(changed.stale,true);
    assert.equal(changed.fullVerified,false);
  } finally {
    server.close();
    await rm(home,{recursive:true,force:true});
  }
});


