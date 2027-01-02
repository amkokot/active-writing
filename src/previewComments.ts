import type { AttentionTask, TaskSourceSnapshot } from "./types.ts";

// Visual hints only. These matches must never become edit or save locations.
export interface PreviewComment {
  id: string; paragraphId: string; heading?: string; active: boolean;
  quote: string; before: string; after: string; typeset: boolean;
  printed?:string;
  pdf?:TaskSourceSnapshot["pdfSelection"];
  location?:GlyphAnchor;
  pieces?: string[];
  citations?: boolean[];
  punctuation?: string;
}

const letters = /[\p{L}\p{N}]/u;
export function compactText(text: string, offsets?: number[]) {
  let value = "", offset = 0;
  for (const char of text) {
    const folded = char.normalize("NFKD").toLowerCase();
    for (const unit of folded) if (letters.test(unit)) {
      value += unit;
      if (offsets) for (let i = 0; i < unit.length; i++) offsets.push(offset);
    }
    offset += char.length;
  }
  return value;
}

const greek = new Map("alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega"
  .split(" ").map((name,i)=>[name,"αβγδεζηθικλμνξοπρστυφχψω"[i]]));
function visibleText(text: string) {
  return compactText(text.replace(/\\\\/g," ").replace(/\\(?:label|index|urlstyle)\s*\{[^{}]*\}|\\href\s*\{[^{}]*\}/g, "")
    .replace(/\\(?:begin|end)\s*\{[^{}]*\}/g, "")
    .replace(/\\([a-zA-Z@]+)\*?/g, (_,command:string)=>greek.get(command.toLowerCase().replace(/^var/,"")) ?? ""));
}

// Generated numbers and citations replace the source key, sometimes right
// next to the selection. Don't count those keys as surrounding prose either.
const reference = /\\(?:[cC]ite\w*|[aA]utoref|[cC]ref|[eE]qref|[pP]ageref|ref)\*?(?:\s*\[[^\]]*\]){0,2}\s*\{[^{}]*\}/g;

export function previewComments(tasks: AttentionTask[], drafts: AttentionTask[], project: string,
  root: string, selected?: string, blocks?: Record<string, AttentionTask[]>) {
  const locations = new Map<string,string>();
  if (blocks) for (const [id, comments] of Object.entries(blocks)) {
    for (const task of comments) locations.set(task.id, id);
  }
  const result: PreviewComment[] = [];
  let activeId=selected, locationsById:Map<string,GlyphAnchor>|undefined;
  const visited=new Set<string>();
  while(activeId&&!visited.has(activeId)){
    visited.add(activeId);
    const review=tasks.find(t=>t.id===activeId)?.review;
    if(review?.kind!=="comment"||!review.replyTo)break;
    activeId=review.replyTo;
  }
  for (const task of [...tasks,...drafts]) {
    const review = task.review, snapshot = task.sourceSnapshot;
    if (review?.kind !== "comment" || review.replyTo || task.status === "reviewed" ||
      !snapshot || snapshot.projectId !== project || snapshot.rootFile !== root || snapshot.locationUnverified) continue;
    const original = snapshot.paragraphs.find(p => p.id === snapshot.focusParagraphId) ?? snapshot.paragraphs[0];
    if (!original || original.locationUnverified) continue;
    const draft = drafts.includes(task);
    const paragraphId = blocks && !draft ? locations.get(task.id) : original.id;
    if (!paragraphId) continue;
    const anchored = original.text.slice(review.start,review.end) === review.quote;
    const spans=snapshot.commentSpans;
    for(const span of spans??[review]){
    const pieces = span.quote.split(reference).map(visibleText);
    result.push({ id: task.id, paragraphId:"paragraphId" in span?span.paragraphId:paragraphId, heading: original.command ? original.nodeId : undefined,
      active: draft || task.id === activeId, quote: visibleText(span.quote), typeset: /[\\$]/.test(span.quote),
      pdf:spans&&span!==spans[0]?undefined:snapshot.pdfSelection,
      location:snapshot.pdfSelection?(locationsById??=readLocations()).get(task.id):undefined,
      printed:pieces.length===1?glyphs(printed(span.quote)):undefined,
      citations: pieces.length > 1 ? Array.from(span.quote.matchAll(reference),m=>/^\\cite/i.test(m[0])) : undefined,
      pieces: pieces.length > 1 ? pieces : undefined,
      punctuation: span.quote.trimEnd().match(/[.,;:!?]+$/)?.[0],
      before: anchored ? visibleText(original.text.slice(Math.max(0, review.start - 110), review.start).split(reference).at(-1)!).slice(-32) : "",
      after: anchored ? visibleText(original.text.slice(review.end, review.end + 110).split(reference)[0]).slice(0,32) : "" });
    }
  }
  return result;
}


// Coordinates are only a display hint for an unchanged text layer. Keep a
// bounded local index, with no manuscript text or changes to synced comments.
export type GlyphAnchor = {key:number; start:number; end:number;parts?:{page:number;key:number;start:number;end:number;text:string}[]};
export function pageKey(text:string) {
  let key=2166136261;
  for(let i=0;i<text.length;i++) key=Math.imul(key^text.charCodeAt(i),16777619);
  return key;
}
const indexName="aw.pdf.locations.v1";
function readLocations():Map<string,GlyphAnchor> {
  try {return new Map(JSON.parse(localStorage.getItem(indexName)??"[]"))}
  catch {return new Map()}
}
export function rememberLocation(id:string,anchor?:GlyphAnchor){
  if(!anchor)return;
  const locations=readLocations();
  locations.set(id,anchor);
  try {localStorage.setItem(indexName,JSON.stringify([...locations].slice(-400)))} catch { /* optional */ }
}

const symbols:Record<string,string>={le:"≤",leq:"≤",ge:"≥",geq:"≥",neq:"≠",ne:"≠",times:"×",pm:"±",
  cdot:"·",infty:"∞",to:"→",rightarrow:"→",in:"∈",sum:"∑",prod:"∏",approx:"≈",partial:"∂",int:"∫"};
function printed(source:string) {
  return source.replace(/\\\\/g," ").replace(/\\(?:label|index|begin|end|href)\s*\{[^{}]*\}/g,"")
    .replace(/\\([a-zA-Z@]+)/g,(_,name:string)=>greek.get(name.toLowerCase().replace(/^var/,""))??
      (Object.hasOwn(symbols,name)?symbols[name]:""))
    .replace(/\\[()[\],;! :]|[{}$^_~]/g,"").replace(/\\([%&#])/g,"$1");
}
function glyphs(raw:string,offsets?:number[]) {
  let text="",pos=0;
  for(const char of raw){
    const value=char.normalize("NFKC").replace(/[\s\u00ad\u200b]/g,"").replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/−/g,"-");
    text+=value;
    if(offsets)for(let i=0;i<value.length;i++) offsets.push(pos);
    pos+=char.length;
  }
  return text;
}

// Keep punctuation and operators. PDF.js can split a single expression
// across many spans. Index once per mounted page, independent of span edges.
export function pdfRanges(raw:string,page:number,copy:"current"|"earlier"|"comparison", folded=compactText(raw), positions?:number[]){
  const offsets:number[]=[], text=glyphs(raw,offsets),key=pageKey(raw);
  if(!positions){positions=[];compactText(raw,positions)}
  const chars=positions;
  function index(at:number){
    let lo=0,hi=chars.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(chars[mid]<at)lo=mid+1;else hi=mid}
    return lo;
  }
  return (mark:PreviewComment)=>{
    const original=mark.pdf?.copy===copy?mark.pdf:undefined;
    const anchored=original?.page===page;
    const part=original&&mark.location?.parts?.find(p=>p.page===page);
    if(part&&part.key===key&&part.start>=0&&part.end<=raw.length&&part.end>part.start&&raw.slice(part.start,part.end)===part.text)
      return {start:part.start,end:part.end};
    const pos=mark.location;
    if(original&&anchored&&pos?.key===key&&Number.isInteger(pos.start)&&Number.isInteger(pos.end)&&
      pos.start>=0&&pos.end>pos.start&&pos.end<=raw.length&&
      glyphs(raw.slice(pos.start,pos.end))===glyphs(original.text))return {start:pos.start,end:pos.end};
    const needle=original?glyphs(original.text):mark.printed;
    if(!needle){
      if(mark.pieces && !original)return referencePage(raw,folded,chars,mark.pieces,mark.citations,mark.punctuation);
      return;
    }
    let best=-1,tied=false,start=0,end=0;
    for(let i=text.indexOf(needle);i>=0;i=text.indexOf(needle,i+1)){
      const a=offsets[i],last=offsets[i+needle.length-1],b=last+(raw.codePointAt(last)!>65535?2:1);
      const left=index(a),right=index(b);
      let l=0,r=0;
      while(l<mark.before.length&&folded[left-1-l]===mark.before.at(-1-l))l++;
      while(r<mark.after.length&&folded[right+r]===mark.after[r])r++;
      if(l+r>best){best=l+r;tied=false;start=a;end=b}
      else if(l+r===best)tied=true;
    }
    if(!tied&&best>=0&&((anchored&&(!mark.location||best>=3||needle.length>=6))||best+needle.length>=16||(needle.length>=3&&best>=6)))return {start,end};
  };
}

// A page may start or end inside a cited passage. Only extend from unique
// prose, across bounded reference gaps, and never into a header or folio.
function referencePage(raw:string, text:string, offsets:number[], parts:string[], citations?:boolean[], punctuation?:string) {
  const span=22;
  let first=-1,last=-1,a=-1,b=-1,matched=0;
  for(let i=0;i<parts.length;i++){
    const piece=parts[i];
    if(!piece)continue;
    let start=text.indexOf(piece),end=start+piece.length;
    if(start>=0){
      if(start!==text.lastIndexOf(piece))continue;
    }else{
      if(piece.length<span)continue;
      const head=piece.slice(0,span),tail=piece.slice(-span);
      const left=text.indexOf(head),right=text.indexOf(tail);
      if(left>=0 && left===text.lastIndexOf(head) && right<0){
        start=left;end=start+span;
        while(end-start<piece.length && text[end]===piece[end-start])end++;
        if(text.length-end>12)continue;
      }else if(right>=0 && right===text.lastIndexOf(tail) && left<0){
        start=right;end=right+span;
        while(start>0 && end-start<piece.length && text[start-1]===piece[piece.length-(end-start)-1])start--;
        if(start>96)continue;
      }else continue;
    }
    if(first<0){first=i;a=start}
    else if(i!==last+1||start<b||start-b>80)return;
    matched+=end-start;
    last=i;b=end;
  }
  const trailingCitation=last===parts.length-2 && parts.at(-1)==="" && citations?.[last];
  const trailingRef=last===parts.length-2&&parts.at(-1)===""&&!citations?.[last];
  if(a<0||matched<(text.length-b<=12?22:32)||(first>0&&a>96)||(last<parts.length-1&&!trailingCitation&&!trailingRef&&text.length-b>24))return;
  if(first>0&&last<parts.length-1)return;
  let start=offsets[a];
  const final=offsets[b-1];
  let end=final+(raw.codePointAt(final)!>65535?2:1);
  if(trailingRef&&/^(?:theorem|proposition|lemma|corollary|section|figure|table|equation|appendix)$/i.test(raw.slice(start,end).match(/[a-z]+$/i)?.[0]??"")){
    const number=/^\s*(?:[A-Z]\.)?\d+(?:\.\d+)*[a-z]?\)?/.exec(raw.slice(end));
    if(number)end+=number[0].length;
  }
  if(citations?.[last]){
    const rest=raw.slice(end,end+200);
    const citation=/^\s*(?:\([^()]{1,170}\)|\[[^\[\]]{1,170}\])/.exec(rest);
    if(citation)end+=citation[0].length;
    else if(last<parts.length-1 && text.length-b<=24){
      const partial=/^\s*\(\p{Lu}[\p{L} .'-]{1,40}(?=\d+$)/u.exec(rest);
      if(partial)end+=partial[0].length;
    }
  }
  if(first>0&&citations?.[first-1]){
    const continuation=/(?:et\s*al\.,?\s*|\b)(?:19|20)\d{2}[a-z]?\)[.,;:]?\s*$/i.exec(raw.slice(0,start));
    if(continuation)start-=continuation[0].length;
  }
  if(punctuation&&raw.startsWith(punctuation,end))end+=punctuation.length;
  return {start,end};
}

function referenceMatch(text:string, parts:string[], before:string, after:string) {
  // Match literal islands in order, never run a backtracking expression
  // assembled from manuscript text. Require unique, bounded bookends.
  const prefix=before.slice(-16), suffix=after.slice(0,16);
  const first=prefix+parts[0], last=parts.at(-1)!+suffix;
  if (first.length < 5 || last.length < 5 || first.length+last.length < 16) return;
  const a=text.indexOf(first), b=text.indexOf(last);
  if (a<0 || b<a+first.length || a!==text.lastIndexOf(first) || b!==text.lastIndexOf(last)) return;
  let cursor=a+first.length;
  for (const piece of parts.slice(1,-1)) {
    const index=text.indexOf(piece,cursor);
    if(index<cursor || index-cursor>80 || index+piece.length>b) return;
    cursor=index+piece.length;
  }
  const start=a+prefix.length, end=b+last.length-suffix.length;
  if(b-cursor<=80 && end>start) return {start,end};
}

// PDF.js splits words across spans and lines. Ignore spacing, discretionary
// hyphens and ligatures, then use neighboring words to distinguish short quotes.
export function commentMatch(text: string, mark: PreviewComment, scoped: boolean) {
  const {quote, before, after} = mark;
  if(mark.pieces) {
    const found=referenceMatch(text,mark.pieces,before,after);
    if(found) return found;
  }
  let start = -1, best = -1, tied = false;
  if (quote) {
    for (let at = text.indexOf(quote); at >= 0; at = text.indexOf(quote, at + 1)) {
      let left = 0, right = 0;
      while (left < before.length && before[before.length - 1 - left] === text[at - 1 - left]) left++;
      while (right < after.length && after[right] === text[at + quote.length + right]) right++;
      const score = left + right;
      if (score > best) { start = at; best = score; tied = false; }
      else if (score === best) tied = true;
    }
  }
  // Equations, citations and reference commands can yield different glyphs.
  // Only bridge a bounded gap with unique matching prose on both sides.
  const left = before.slice(-14), right = after.slice(0,14);
  if (mark.typeset && left.length >= 10 && right.length >= 10) {
    const a = text.indexOf(left), b = text.indexOf(right);
    if (a >= 0 && b > a + left.length && b - a - left.length <= quote.length + 64 &&
      a === text.lastIndexOf(left) && b === text.lastIndexOf(right)) return {start:a+left.length,end:b};
  }
  if (start >= 0 && !tied && (scoped || quote.length + best >= 16 || (quote.length>=4 && best>=6))) {
    return {start, end: start + quote.length};
  }
  // A long block can contain several equations. Anchor its two ends instead
  // of painting every occurrence of a few unrelated words.
  if (quote.length >= 48 && !tied) {
    const head = quote.slice(0,22), tail = quote.slice(-22);
    const a = text.indexOf(head), b = text.indexOf(tail);
    if (a >= 0 && b >= a + 22 && b-a <= quote.length * 1.4 + 30 &&
      a === text.lastIndexOf(head) && b === text.lastIndexOf(tail)) return {start:a,end:b+22};
    // At a page break either end may be on a different, unmounted page.
    // Extend only contiguous matches, keeping running heads and folios out.
    if (!scoped && a >= 0 && b < 0 && a === text.lastIndexOf(head)) {
      let n = 22;
      while (n < quote.length && text[a+n] === quote[n]) n++;
      if (text.length-a-n <= 32) return {start:a,end:a+n};
    }
    if (!scoped && b >= 0 && a < 0 && b === text.lastIndexOf(tail)) {
      let n = 22;
      while (n < quote.length && text[b+21-n] === quote[quote.length-1-n]) n++;
      if (b+22-n <= 96) return {start:b+22-n,end:b+22};
    }
  }
  return undefined;
}
