// Pass labels are declarations or evidence of coordination, never authorization.
// A GitHub pusher, commit author or a missing handoff cannot prove authorship.
export type Origin="agent"|"human"|"mixed"|"agent-linked"|"unknown";
export function passOrigin(message:unknown, added:string[], single=true):Origin{
  const topics=added.flatMap(p=>{
    const match=/^aw\/updates\/agent\/\d{8}T\d{9}Z\.([a-z0-9_-]+)\.[a-f0-9]{64}\.json$/.exec(p);
    return match?[match[1]]:[];
  });
  if(!single)return topics.length?"agent-linked":"unknown";
  const tags=typeof message==="string"?Array.from(message.matchAll(/^Aw-Pass:[ \t]*(agent|human|mixed)[ \t]*\r?$/gim),m=>m[1].toLowerCase() as Origin):[];
  if(topics.includes("agent-pass"))tags.push("agent");
  if(topics.includes("mixed-pass"))tags.push("mixed");
  if(new Set(tags).size>1||tags.includes("human")&&topics.length)return "mixed";
  return tags[0]??(topics.length?"agent-linked":"unknown");
}

