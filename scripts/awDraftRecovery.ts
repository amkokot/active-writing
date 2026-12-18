import path from "node:path";
import {recoveryRequest} from "../server/internalDraftRecovery.ts";
const args=process.argv.slice(2),command=args.shift(),flags:Record<string,string>={};
for(let i=0;i<args.length;i++){
  if(args[i]==="--commit")flags.commit="yes";
  else if(args[i].startsWith("--")&&args[i+1])flags[args[i].slice(2)]=args[++i];
  else throw Error("Use status|settle-identical --workspace HOME --project ID --root FILE [--commit]");
}
if(!["status","settle-identical"].includes(command??"")||!flags.workspace||!flags.project||!flags.root)
  throw Error("Use status|settle-identical --workspace HOME --project ID --root FILE [--commit]");
console.log(JSON.stringify(await recoveryRequest(path.resolve(flags.workspace),flags.project,flags.root,command==="settle-identical"&&!!flags.commit),null,2));
