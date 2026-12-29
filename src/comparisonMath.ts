// TeX and PDF text have different alphabets. Keep these conversions local
// to visual comparison. They must never change source or comment offsets.
const symbols=new Map<string,string>();
const names="alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega";
names.split(" ").forEach((name,i)=>{
  const glyph="αβγδεζηθικλμνξοπρστυφχψω"[i];
  symbols.set(name,glyph);
  symbols.set(name[0].toUpperCase()+name.slice(1),glyph.toUpperCase());
});
for(const name of ["epsilon","theta","rho","phi","pi","kappa"])symbols.set("var"+name,symbols.get(name)!);
for(const entry of [
  "≤ le leq leqslant","≥ ge geq geqslant","≠ ne neq","≈ approx","≡ equiv","∼ sim","≃ simeq",
  "± pm","∓ mp","× times","· cdot","÷ div","∗ ast","∞ infty","∂ partial","∇ nabla","√ sqrt",
  "∈ in","∉ notin","⊂ subset","⊆ subseteq","⊃ supset","⊇ supseteq","∪ cup","∩ cap","∅ emptyset varnothing",
  "→ to rightarrow","← gets leftarrow","↦ mapsto","⇒ Rightarrow implies","⇔ Leftrightarrow iff",
  "∀ forall","∃ exists","∧ land wedge","∨ lor vee","∑ sum","∏ prod","∫ int","⊗ otimes","⊕ oplus",
  "∝ propto","⊥ perp","≪ ll","≫ gg","∥ Vert lVert rVert","ℓ ell","ς varsigma",
]){
  const [glyph,...commands]=entry.split(" ");
  for(const name of commands)symbols.set(name,glyph);
}
for(const name of "sin cos tan log exp ln lim max min sup inf det dim ker arg".split(" "))symbols.set(name,name);

const glyphs=/[\p{L}\p{N}\p{Sm}·∞∂∇∅]/u;
export function comparisonText(text:string,offsets?:number[]){
  let out="",offset=0;
  for(const ch of text){
    const normalized=/\p{Sm}/u.test(ch)?ch:ch.normalize("NFKD");
    for(const unit of normalized)if(glyphs.test(unit)){
      out+=unit;
      if(offsets)for(let j=0;j<unit.length;j++)offsets.push(offset);
    }
    offset+=ch.length;
  }
  return out;
}

export type ComparisonWord={value:string;start:number;end:number;math:boolean;script?:string};
// One scanner per copy so a display or align environment can span lines.
export function comparisonScanner(pdf:boolean){
  let math=false;
  return (line:string,emit:(w:ComparisonWord)=>void)=>{
    let script="";
    const pattern=/\\(?:begin|end)\s*\{(?:math|displaymath|equation|alignat|align|gather|multline|flalign|eqnarray)\*?\}|\\[\[\]() ]|\${1,2}|\\[a-zA-Z@]+|\\.|[\p{L}\p{M}\p{N}]+|[^\s]/gu;
    const input=pdf?line.replace(/\\(?:label|index|href|includegraphics|[aA]utoref|[cC]ref|[eE]qref|[pP]ageref|ref|[cC]ite\w*|documentclass|usepackage)\*?(?:\s*\[[^\]]*\]){0,2}\s*\{[^{}]*\}|\\(?:begin|end)\s*\{(?!(?:math|displaymath|equation|alignat|align|gather|multline|flalign|eqnarray)\*?\})[^{}]*\}/g,token=>" ".repeat(token.length)):line;
    let comment=false;
    for(const m of input.matchAll(pattern)){
      const raw=m[0],start=m.index;
      if(raw==="%"){if(pdf)break;comment=true;}
      const delimiter=!comment&&/^(?:\$|\\(?:begin|end|[\[\]()]))/.test(raw);
      if(delimiter){
        math=raw.startsWith("$")?!math:/^\\(?:begin|[\[(])/.test(raw);
        if(pdf)continue;
      }
      const formula=math&&!comment;
      if(pdf&&formula&&(raw==="^"||raw==="_")){script=raw;continue;}
      const value=pdf?raw.startsWith("\\")?symbols.get(raw.slice(1))??"":formula&&raw==="-"?"−":raw:raw;
      if(!value)continue;
      const parts=formula&&!delimiter&&!raw.startsWith("\\")?Array.from(value):[value];
      let pos=start;
      for(const part of parts){
        const end=pos+part.length;
        if(!pdf||comparisonText(part)){
          emit({value:part,start:pos,end,math:formula,script});
          script="";
        }
        pos=end;
      }
    }
  };
}
