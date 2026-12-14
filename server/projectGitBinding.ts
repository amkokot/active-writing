import path from 'node:path';
import {readFile,realpath,readdir,stat} from 'node:fs/promises';
import {inside} from './projects.ts';
import {guardedTarget,saveGuardedFile} from './guardedFile.ts';
import {syncHash} from './syncProtocol.ts';

export interface GitBinding {project:string;workspace:string;checkout:string;url:string;branch:string;allow_paths:string[];support:string}
async function json(file:string,max=2*1024**2){const s=await stat(file);if(s.size>max)throw Error('Git binding record exceeds its budget.');return JSON.parse(await readFile(file,'utf8'));}
/** Reuse the desktop's existing reviewed catalogue, never guess a repo by name. */
export async function savedGitBinding(home:string,id:string):Promise<GitBinding|undefined>{
  let parent=path.resolve(home);
  for(let depth=0;depth<5;depth++){
    const support=path.join(parent,'desktop-github');
    try{
      const b=(await json(path.join(support,'state/repositories.json'))).projects?.[id];
      if(b){
        if(b.project!==id||await realpath(b.workspace)!==await realpath(home)||!Array.isArray(b.allow_paths)||typeof b.url!=='string'||typeof b.branch!=='string')throw Error('Saved GitHub binding does not match this Aw home.');
        return {...b,checkout:await realpath(b.checkout),support};
      }
    }catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
    const next=path.dirname(parent);if(next===parent)break;parent=next;
  }
}
export function allowedGitFile(file:string,allow?:string[]){
  const parts=file.split('/');
  return !/[\x00-\x1f\\]/.test(file)&&!parts.some(p=>!p||p==='..'||p.startsWith('.')&&!['.gitignore','.latexmkrc'].includes(p)||['node_modules','__pycache__','checkpoints','raw-data','datasets'].includes(p))&&
    !/\.(?:npy|npz|pt|pth|ckpt|safetensors|h5|hdf5|parquet|arrow|sqlite|db|zip|tar|gz|7z|pkl|pickle)$/i.test(file)&&
    (!allow||allow.some(p=>file===p||file.startsWith(p+'/')));
}
/** Latest explicit publication mappings. No folder copy or guessed basename. */
export async function gitReadingMappings(binding:GitBinding,paper:string){
  paper=await realpath(paper);
  const folder=path.join(binding.support,'state/plans'),entries=await readdir(folder);
  if(entries.length>2000)throw Error('Publication mapping index needs compaction before import.');
  const files=await Promise.all(entries.filter(n=>/^[a-f0-9]{64}\.json$/.test(n)).map(async n=>({n,at:(await stat(path.join(folder,n))).mtimeMs})));
  const mappings=new Map<string,string>();
  for(const {n}of files.sort((a,b)=>b.at-a.at).slice(0,300)){
    const p=await json(path.join(folder,n));
    if(p.binding?.project!==binding.project||p.binding?.repository===undefined||p.binding?.url!==binding.url||!Array.isArray(p.files))continue;
    for(const f of p.files){
      if(typeof f.path!=='string'||typeof f.source!=='string'||mappings.has(f.path)||!allowedGitFile(f.path,binding.allow_paths))continue;
      let source:string;try{source=await realpath(f.source);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')continue;throw e;}
      const relative=path.relative(paper,source);
      if(!inside(paper,source)||!relative||relative.split(path.sep).some(v=>v.startsWith('.')))continue;
      mappings.set(f.path,relative.replaceAll(path.sep,'/'));
    }
  }
  return mappings;
}
export async function receiveGitReading(paper:string,mapping:Map<string,string>,files:Array<{file:string;before:Buffer;after:Buffer}>){
  const received:string[]=[],held:string[]=[];
  for(const f of files){
    const relative=mapping.get(f.file);if(!relative){held.push(f.file);continue;}
    let local:Buffer;
    try{local=await readFile(await guardedTarget(paper,relative));}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT'){held.push(f.file);continue;}throw e;}
    if(local.equals(f.after))continue;
    if(!local.equals(f.before)){held.push(f.file);continue;}
    await saveGuardedFile(paper,relative,syncHash(local),f.after,10*1024**2);received.push(f.file);
  }
  return {received,held};
}
