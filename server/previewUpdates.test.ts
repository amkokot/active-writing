import assert from 'node:assert/strict';
import {test} from 'node:test';
import {samePreviewContent} from '../src/previewUpdates.ts';
type PreviewProps = Parameters<typeof samePreviewContent>[0] & {paragraphEdits?: Record<string,string>; paragraphs?: unknown[]; nodes?: unknown[]; recoveryIdentity?: {key:string;revision:string}};

const pdf = () => ({format:'pdf', compileResult:{success:true,pdfUrl:'/saved.pdf',stale:true},
  paragraphEdits:{}, paragraphs:[], nodes:[], hiddenNodeIds:[], lens:'paper', compiling:false,
  controlsTarget:null} as unknown as PreviewProps);

test('saved PDF skips prose and reading-position changes, including cloned build status',()=>{
  const a=pdf();
  assert.equal(samePreviewContent(a,{...a,paragraphEdits:{p:'new wording'},
    recoveryIdentity:{key:'same paper',revision:'new revision'},nodes:[],paragraphs:[],
    compileResult:{...a.compileResult!}}),true);
});

test('PDF navigation, compile status, controls, callbacks and new builds remain immediate',()=>{
  const a=pdf();
  for(const change of [{jumpTarget:{page:3,sequence:1}}, {compiling:true}, {darkPdf:true},
    {compileResult:{...a.compileResult!,stale:false}}, {compileResult:{...a.compileResult!,pdfUrl:'/new.pdf'}},
    {onPdfSourcePosition:()=>{}}, {paragraphIds:['next']}, {controlsTarget:{}}, {active:false}]) {
    assert.equal(samePreviewContent(a,{...a,...change} as PreviewProps),false);
  }
});

test('reading view and failed/missing PDFs still respond to live edits',()=>{
  for(const a of [ {...pdf(),format:'reading' as const}, {...pdf(),compileResult:undefined},
    {...pdf(),compileResult:{...pdf().compileResult!,success:false}}]) {
    assert.equal(samePreviewContent(a,{...a,paragraphEdits:{p:'latest'}}),false);
    assert.equal(samePreviewContent(a,a),true);
  }
});
