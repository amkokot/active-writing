import {test} from "node:test";
import assert from "node:assert/strict";
import {mathPreview} from "../src/mathPreview.ts";
import {previewMacros} from "../src/previewMacros.ts";

test("the same source follows preamble changes and does not leak macros to other papers",()=>{
  const definitions=previewMacros("\\newcommand{\\awField}{\\mathbb{R}}\n\\newcommand{\\awNorm}[1]{\\lVert #1\\rVert}\n\\DeclareMathOperator*{\\awArgmax}{arg max}");
  const source="\\awNorm{\\awField}+\\awArgmax_{i} x_i";
  assert.equal(mathPreview(source,true),null);
  const first=mathPreview(source,true,definitions);
  assert.ok(first?.includes("katex-display"));
  assert.equal(mathPreview(source,true,{...definitions}),first);
  assert.notEqual(mathPreview(source,true,{...definitions,"\\awField":"\\mathbb{C}"}),first);
  assert.equal(mathPreview(source,true),null);
  assert.ok(!mathPreview(source,false,definitions)?.includes("katex-display"));
});

test("unsupported declarations and incomplete math stay local to their expressions",()=>{
  const macros=previewMacros("% \\newcommand{\\awHidden}{1}\n\\newcommand{\\awOpt}[1][2]{#1}\n\\newcommand{\\awIO}{\\input{x}}\n\\newcommand{\\awLoop}{\\awLoop}");
  assert.deepEqual(Object.keys(macros??{}),["\\awLoop"]);
  for(const formula of ["\\awLoop","\\frac{","\\awHidden","\\awOpt"])assert.equal(mathPreview(formula,true,macros),null);
  assert.ok(mathPreview("\\frac{1}{2}",true,macros));
  assert.ok(!mathPreview("\\href{javascript:alert(1)}{link}",false)?.includes("<a "));
});
