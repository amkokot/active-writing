// Local, transient and bounded. Never retain client-supplied messages or paths.
const channels = ["browser","indexed","source","plain","comments","notebook","refresh","monitor","conflict"] as const;
const reasons = new Set(["quota","blocked","timeout","revision","network","storage","conflict","other"]);
export function createEditorHealth() {
  const tabs = new Map<string, {at:number; lastIssue?:object; current:object}>();
  return {
    report(data:Record<string,unknown>,now=Date.now()){
      const {tab,project,backend,area}=data;
      if(typeof tab!=="string"||!/^[a-f0-9-]{36}$/.test(tab)||typeof project!=="string"||!/^[\w-]{1,100}$/.test(project))throw Error("Invalid tab");
      const issues=Object.fromEntries(channels.filter(key=>typeof data[key]==="string" && reasons.has(data[key] as string)).map(key=>[key,data[key]]));
      const counts=Object.fromEntries(["sessionKB","localKB","writeKB","pending","conflicts"].filter(k=>Number.isSafeInteger(data[k]) && Number(data[k])>=0).map(k=>[k,data[k]]));
      const current={project,tab,backend:backend==="indexeddb"?"indexeddb":"web-storage",
        area:area==="session"||area==="shared"?area:undefined,issues,...counts};
      const lastIssue=Object.keys(issues).length?{at:now,...current}:tabs.get(tab)?.lastIssue;
      tabs.delete(tab);
      tabs.set(tab,{at:now,current,lastIssue});
      if(tabs.size>64)tabs.delete(tabs.keys().next().value!);
    },
    list(now=Date.now()){
      return [...tabs.values()].filter(row=>now-row.at<3600000).reverse();
    }
  };
}
