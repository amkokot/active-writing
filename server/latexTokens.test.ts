import {test} from "node:test";
import assert from "node:assert/strict";
import {latexTokens} from "../src/latexTokens.ts";
function tokens(text:string) {
  return latexTokens(text).map(({start,end,tone})=>[tone,text.slice(start,end)]);
}
test("literal escapes, real comments and reference arguments",()=>{
  assert.deepEqual(tokens("50\\% % $ignored$\n\\cite[p. 2]{ref}"),[
    ["command","\\%"],["comment","% $ignored$"],["command","\\cite"],["reference","[p. 2]{ref}"]]);
});
test("math command colors and recovery after unfinished inline math",()=>{
  assert.deepEqual(tokens("$x+\\alpha$ and $y\n\nNext"),[
    ["math","$x+"],["command","\\alpha"],["math","$"],["math","$y"]]);
  assert.deepEqual(tokens("\\begin{align*}x=y\\end{align*}"),[
    ["structure","\\begin{align*}"],["math","x=y"],["structure","\\end{align*}"]]);
});
test("verbatim content is inert",()=>{
  assert.deepEqual(tokens("\\verb|$%| \\section{Intro}"),[["command","\\verb"],["structure","\\section"]]);
});
