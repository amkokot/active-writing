import {groupAt} from "./references.ts";

/** Literal preamble declarations only. Do not execute TeX or accept definitions
 * that need optional arguments, conditionals or parameter parsing. */
export function previewMacros(preamble:string):Record<string,string>|undefined{
  const source=preamble.slice(0,256000).replace(/(?<!\\)%[^\n]*/g,"");
  const declarations=/\\(newcommand|renewcommand|DeclareMathOperator)(\*)?\s*(?:\{\s*(\\[a-zA-Z]+)\s*\}|(\\[a-zA-Z]+))\s*(?:\[([0-4])\]\s*)?(?=\{)/g;
  const macros:Record<string,string>={};
  let total=0,count=0;
  for(const match of source.matchAll(declarations)){
    if(++count>256)break;
    const name=match[3]??match[4],start=match.index!+match[0].length;
    const group=groupAt(source.slice(start,start+514),0);
    if(!group||name.length>60)continue;
    const body=group.text.trim(),arity=Number(match[5]??0);
    if(!body||/\\(?:[egx]?def|let|global|catcode|csname|input|include|write|read|html\w*|href|url|require|begin|end|if\w*|else|fi|newcommand|renewcommand|providecommand)\b|[$%]|#(?![1-4])/.test(body))continue;
    const args=Array.from(body.matchAll(/#([1-4])/g),m=>Number(m[1]));
    if(Math.max(0,...args)!==arity||args.some((n,i)=>n!==i+1))continue;
    if(match[1]==="DeclareMathOperator"&&(arity||!/^[a-zA-Z0-9 .-]+$/.test(body)))continue;
    const value=match[1]==="DeclareMathOperator"?"\\operatorname"+(match[2]??"")+"{"+body+"}":body;
    total+=value.length+name.length;
    if(total>16384)break;
    macros[name]=value;
  }
  return Object.keys(macros).length?macros:undefined;
}
