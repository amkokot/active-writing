import test from "node:test";
import assert from "node:assert/strict";
import { compilationCommand, compilationOutcome } from "./buildCache.ts";

test("recoverable compile commands continue errors without enabling external commands", () => {
  for (const engine of ["pdflatex", "xelatex", "lualatex"]) for (const draft of [false, true]) {
    const {args} = compilationCommand(engine, "main.tex", "build", draft);
    assert.ok(args.includes("-interaction=nonstopmode"));
    assert.ok(!args.includes("-halt-on-error"));
    assert.ok(args.some(a => a.includes("-no-shell-escape")));
    if (!draft) assert.ok(args.includes("-norc"));
  }
});
test("a newly completed PDF survives recoverable TeX errors and retains a warning", () => {
  assert.deepEqual(compilationOutcome(12, true, true, "./main.tex:5: Missing $ inserted.\nOutput written on main.pdf (2 pages, 12000 bytes)."), {success:true,recovered:true});
});
test("old PDFs and incomplete/fatal output are never presented as recovered", () => {
  const completed = "Output written on main.pdf (1 page, 300 bytes).";
  for (const [exists,fresh,log] of [[true,false,completed],[false,true,completed],[true,true,"Emergency stop."],[true,true,completed+"\nFatal error occurred"],[true,true,"Missing file; no output"]] as const) {
    assert.equal(compilationOutcome(1,exists,fresh,log).success,false);
  }
});
test("clean unchanged builds remain usable and error-free", () => {
  assert.deepEqual(compilationOutcome(0,true,false,"Latexmk: Nothing to do"),{success:true,recovered:false});
  assert.deepEqual(compilationOutcome(0,false,false,""),{success:false,recovered:false});
});
