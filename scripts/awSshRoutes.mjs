import {readFile} from 'node:fs/promises';
import path from 'node:path';
const args=process.argv.slice(2);
if(args.length===1&&args[0]==='--help'){
 console.log('node scripts/awSshRoutes.mjs status|check --workspace AW_HOME\nOptional, local-only trusted SSH gateway recovery. Configure docs/SSH_ROUTES.md first. The shared reading worker runs checks automatically.');
}else{
 if(args.length!==3||!['status','check'].includes(args[0])||args[1]!=='--workspace')throw Error('Use status|check --workspace AW_HOME');
 const home=path.resolve(args[2]);
 if(args[0]==='status'){
  const file=path.join(home,'.paperfocus/device-sync/auto/ssh-routes.json');
  const config=JSON.parse(await readFile(file,'utf8'));let status;try{status=JSON.parse(await readFile(file+'.status.json','utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  console.log(JSON.stringify({enabled:config.enabled,target:config.target,routes:config.routes,status},null,2));
 }else console.log(JSON.stringify(await (await import('../server/sshRouteGuard.mjs')).checkRoutes(home),null,2));
}
