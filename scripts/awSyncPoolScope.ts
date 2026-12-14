/** Enroll/remove an already configured reading pair in an installed shared pool.
 * No new pairing, connection, source write or research execution.
 */
import path from 'node:path';
import {readFile,lstat} from 'node:fs/promises';
import {readReadingPool,updateReadingPool,type ReadingPoolScope} from '../server/sharedReadingPool.ts';
import {readAutoSyncConfig} from '../server/syncAuto.ts';
import {getProject} from '../server/projects.ts';
import {saveGuardedFile} from '../server/guardedFile.ts';
import {syncHash} from '../server/syncProtocol.ts';
const args=process.argv.slice(2),remove=args[0]==='remove';if(remove)args.shift();
const notebooks=args.at(-1)==='--notebooks';if(notebooks)args.pop();
if(args.length!==4||args[0]!=='--workspace'||args[2]!=='--project'||!/^[A-Za-z0-9_-]{1,100}$/.test(args[3]))throw Error('Use [remove] --workspace HOME --project ID [--notebooks]');
const home=path.resolve(args[1]),projectId=args[3];
let control=home,file:string|undefined;
for(let depth=0;depth<8;depth++){
 const candidate=path.join(control,'.paperfocus/device-sync/auto/shared-reading-pool.json'),marker=candidate+'.enabled.json';
 try{
  const stat=await lstat(marker);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>1000)throw Error('Invalid shared reader marker.');
  const value=JSON.parse(await readFile(marker,'utf8'));if(value.version!==1||value.enabled!==true||!['Aw shared reading pool','Aw fast reading pool'].includes(value.task))throw Error('Invalid shared reader marker.');
  file=candidate;break;
 }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
 const parent=path.dirname(control);if(parent===control)break;control=parent;
}
if(!file)process.exit(3); // Optional feature absent: retain standalone setup.
await getProject(home,projectId);
const config=await readAutoSyncConfig(home,projectId);
if(!remove&&(!config?.enabled||!config.readingOnly||config.mode!=='safe'))throw Error('Shared readers require an enabled safe reading pair.');
const before=await readFile(file),scopes=await readReadingPool(file),wanted:ReadingPoolScope={workspace:home,projectId,fastOnly:false};
const next=updateReadingPool(scopes,wanted,remove,notebooks);
if(JSON.stringify(next)!==JSON.stringify(scopes))await saveGuardedFile(control,path.relative(control,file).replaceAll('\\','/'),syncHash(before),Buffer.from(JSON.stringify({version:1,scopes:next})),100000);
console.log(JSON.stringify({sharedPool:true,removed:remove,enrolled:!remove,projectId,notebookLane:!next.find(scope=>scope.projectId===projectId&&path.resolve(scope.workspace)===home)?.fastOnly,note:'Existing shared reader adopts this scope within 30 seconds; no extra worker.'}));
