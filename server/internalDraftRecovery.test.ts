import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {registerProject,parseProject} from "./projects.ts";
import {exchangeDraftRecovery,recoveryRequest,identicalRecovery} from "./internalDraftRecovery.ts";
import type {SourceDraftCopy} from "../src/sourceRefresh.ts";
import {saveSourceDraftCopy} from "./sourceDrafts.ts";

test("internal recovery archives exact drafts and only settles explicit, same-root, unique matches",async()=>{
  const home=await mkdtemp(path.join(tmpdir(),"aw-draft-"));
  try{
    await mkdir(path.join(home,"paper"));
    const file=path.join(home,"paper","main.tex"),source="\\documentclass{article}\n\\begin{document}\nA unique saved paragraph.\n\\end{document}\n";
    await writeFile(file,source);
    const project=await registerProject(home,"paper","Recovery test");
    const doc=await parseProject(home,project.id,true);
    const p=doc.paragraphs.find(p=>p.text.includes("unique saved"))!;
    const copy={version:1,projectId:project.id,rootFile:doc.project.mainFile,baseRevision:"unknown",incomingRevision:doc.revision,
      drafts:[{paragraphId:"old-id",file:p.file,draftText:p.text,reason:"unknown-base"}]} as SourceDraftCopy;
    const first=await exchangeDraftRecovery(home,copy);
    assert.equal(first.settle,false);
    assert.equal((await exchangeDraftRecovery(home,copy)).copyId,first.copyId);
    await recoveryRequest(home,project.id,doc.project.mainFile,true);
    assert.equal((await exchangeDraftRecovery(home,copy)).settle,true);
    // The existing refresh flow creates another preserved copy while the
    // browser is applying the acknowledgment from the initial capture.
    await saveSourceDraftCopy(home,project.id,copy);
    await exchangeDraftRecovery(home,{...copy,acknowledgment:{copyId:first.copyId,revision:doc.revision}});
    assert.equal((await recoveryRequest(home,project.id,doc.project.mainFile)).request.copyId,first.copyId);
    const changed={...copy,drafts:[{...copy.drafts[0],draftText:p.text+" New human words."}]};
    assert.equal((await exchangeDraftRecovery(home,changed)).settle,false);
    assert.equal(identicalRecovery(copy,{...doc,paragraphs:[p,p]}),false);
    const noFile={...copy,drafts:[{...copy.drafts[0],file:undefined}]};
    assert.equal(identicalRecovery(noFile,doc),true);
    assert.equal(identicalRecovery(noFile,{...doc,paragraphs:[p,{...p,file:"appendix.tex"}]}),false);
    assert.equal(identicalRecovery({...copy,rootFile:"other.tex"},doc),false);
    assert.equal(identicalRecovery({...copy,drafts:[{...copy.drafts[0],draftText:""}]},doc),false);
    const status=await recoveryRequest(home,project.id,doc.project.mainFile);
    assert.equal(status.copies.length,3);
    assert.equal(await readFile(file,"utf8"),source);
    await writeFile(file,source.replace("unique saved","newer collaborator"));
    assert.equal((await exchangeDraftRecovery(home,copy)).settle,false);
  }finally{await rm(home,{recursive:true,force:true})}
});
