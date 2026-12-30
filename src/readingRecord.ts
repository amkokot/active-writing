import type {Snapshot} from "./manuscriptStudy";
import type {Place} from "./readingContext";
export type RecordData={at:number;baseline?:Snapshot[];places:Place[]};
export const readingKey=(project:string,root:string)=>JSON.stringify([project,root]);
export const flagKey=(key:string)=>"aw-checkpoint:"+key;
export async function recordFor(key:string,update?:(record:RecordData)=>RecordData){
  const db=await new Promise<IDBDatabase>((ok,no)=>{
    const req=indexedDB.open("aw-reading-places",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("roots");
    req.onerror=()=>no(req.error);req.onsuccess=()=>ok(req.result);
  });
  try{return await new Promise<RecordData>((ok,no)=>{
    const tx=db.transaction("roots",update?"readwrite":"readonly"),store=tx.objectStore("roots"),get=store.get(key);
    let value:RecordData;
    get.onsuccess=()=>{
      value=get.result??{at:0,places:[]};
      if(update){try{value=update(value);store.put(value,key)}catch(e){tx.abort();no(e)}}
    };
    tx.oncomplete=()=>{
      if(update){
        try{if(value.baseline)localStorage.setItem(flagKey(key),String(value.at));else localStorage.removeItem(flagKey(key))}catch{/* The checkpoint is still available in the panel. */}
        window.dispatchEvent(new CustomEvent("aw-checkpoint",{detail:key}));
      }
      ok(value);
    };tx.onabort=()=>no(tx.error??Error("Reading history unavailable."));
  })}finally{db.close()}
}
