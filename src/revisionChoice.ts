import type {AttentionTask} from "./types";

type Version={key:string;file:string;at:number;author?:string;commit?:string;origin?:string;pass?:string;digest?:string;edits?:number;comments?:number;replies?:number};
export type History={incoming:Version[];github?:Version[];passes:Version[];sync:Version[];saves:Version[];reviews?:Version[]};
export function revisionChoices(h:History,file:string,projectId:string,digest:string|undefined,tasks:AttentionTask[]){
  const sync=h.sync.filter(v=>v.file===file);
  const reviews=h.reviews??[];
  const groups=[
    {name:"Aw review",items:reviews},
    {name:"Git originals",items:h.incoming.filter(v=>v.commit)},
    {name:"GitHub · fetched",items:h.github??[]},
    {name:"Imported",items:h.incoming.filter(v=>!v.commit)},
    {name:"Writing passes",items:h.passes??[]},
    {name:"Before sync",items:sync},
    {name:"Before save",items:h.saves}
  ];
  const previous=reviews.filter(v=>v.digest!==digest);
  const substantial=previous.find(v=>{
    const discussion=(v.comments??0)+(v.replies??0);
    return discussion>=2||(v.edits??0)>=3||!!v.edits&&discussion>0;
  });
  const pass=h.passes?.find(v=>v.key.endsWith("-before"));
  const counts=new Map<string,number>();
  const backups=[...sync,...h.saves].sort((a,b)=>a.at-b.at);
  const seen=new Set<string>();
  for(const t of tasks){
    if(t.review?.kind!=="comment"||t.review.author!=="human"||t.review.externalId||!t.review.body.trim()||
       t.sourceSnapshot?.rootFile!==file||t.sourceSnapshot.projectId!==projectId)continue;
    const event=JSON.stringify([t.createdAt,t.review.body,t.review.replyTo]);
    if(seen.has(event))continue;
    seen.add(event);
    const when=Date.parse(t.createdAt);
    const next=backups.find(b=>b.at>=when&&b.at-when<86400000);
    if(next)counts.set(next.key,(counts.get(next.key)??0)+1);
  }
  const likely=backups.reverse().find(v=>(counts.get(v.key)??0)>=2);
  // A new collaborator copy can supersede an older review. A push under
  // the local identity is still comparable, but isn't proof of supervision.
  const different=(v:Version)=>!v.digest||v.digest!==digest;
  const declared=[...h.incoming,...h.github??[]].filter(v=>v.origin==="human"&&different(v)).sort((a,b)=>b.at-a.at)[0];
  const incoming=h.incoming.find(v=>(!v.origin||v.origin==="unknown")&&different(v));
  const github=h.github?.find(different);
  const preferred=[substantial,pass,declared].filter((v):v is Version=>!!v).sort((a,b)=>b.at-a.at)[0];
  const base=preferred??incoming??likely??previous[0]??sync[0]??h.saves[0]??github??h.incoming[0]??h.github?.[0]??reviews[0];
  return {groups,counts,base};
}
