import {readFile,writeFile} from "node:fs/promises";
import path from "node:path";
import {exportComments,importComments,saveCommentsToRepository,commentSharingSettings,importRepositoryComments,configureCommentPaths} from "../server/commentSharing.ts";
const args=process.argv.slice(2),command=args.shift(),flags:Record<string,string>={};
for(let i=0;i<args.length;i++){
  if(args[i]==="--commit")flags.commit="yes";
  else if(args[i].startsWith("--")&&args[i+1])flags[args[i].slice(2)]=args[++i];
  else throw Error("Use export|import|save-repository --workspace HOME --project ID --root FILE [--file JSON --review HASH --commit]");
}
if(!flags.workspace||!flags.project||!flags.root)throw Error("Choose --workspace, --project and --root.");
const home=path.resolve(flags.workspace),id=flags.project;
if(command==="map-paths"){
  if(!flags.file)throw Error("Choose --file containing reviewed source-to-repository relative paths.");
  if(flags.commit&&!flags.review)throw Error("Preview the mapping first, then provide --review HASH --commit.");
  console.log(JSON.stringify(await configureCommentPaths(home,id,JSON.parse(await readFile(flags.file,"utf8")),flags.commit?flags.review:undefined)));
}else if(command==="settings")console.log(JSON.stringify(await commentSharingSettings(home,id)));
else if(command==="enable-repository"||command==="disable-repository"){
  if(!flags.commit)throw Error("Add --commit to change repository comment sharing.");
  console.log(JSON.stringify(await commentSharingSettings(home,id,command==="enable-repository")));
}else if(command==="read-repository"){
  if(!flags.commit)throw Error("Add --commit to import repository comments into Aw.");
  console.log(JSON.stringify(await importRepositoryComments(home,id)));
}else if(command==="export"){
  if(!flags.file)throw Error("Choose a new --file path for the comments JSON.");
  const bundle=await exportComments(home,id,flags.root);
  await writeFile(flags.file,JSON.stringify(bundle,null,2)+"\n",{flag:"wx"});
  console.log(JSON.stringify({file:path.resolve(flags.file),comments:bundle.comments.length}));
}else if(command==="import"){
  if(!flags.file)throw Error("Choose --file JSON.");
  const raw=await readFile(flags.file);if(raw.length>8_000_000)throw Error("Comment bundle exceeds 8 MB.");
  console.log(JSON.stringify(await importComments(home,id,JSON.parse(raw.toString("utf8")),!!flags.commit,flags.review)));
}else if(command==="save-repository"){
  if(flags.commit&&!flags.review)throw Error("Preview first, then provide --review HASH --commit.");
  console.log(JSON.stringify(await saveCommentsToRepository(home,id,flags.root,flags.commit?flags.review:undefined)));
}else throw Error("Choose export, import or save-repository.");
