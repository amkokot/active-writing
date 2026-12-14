import path from 'node:path';
import {lstat} from 'node:fs/promises';
import {getProject} from './projects.ts';
import {privateSyncPath,readSyncBytes} from './deviceSync.ts';
import {validateReadingSelection} from './syncReading.ts';
import {canonical,syncHash} from './syncProtocol.ts';
import {guardedTarget,saveGuardedFile} from './guardedFile.ts';
import {saveImmutableSyncArtifact} from './syncStaging.ts';

export interface ReadingPromotion {version:1;files:string[];roots:string[]}
export function validateReadingPromotion(value:unknown):ReadingPromotion {
 const v=value as ReadingPromotion;
 if(!v||Object.keys(v).some(k=>!['version','files','roots'].includes(k))||!Array.isArray(v.files)||!v.files.length||v.files.length>32||!Array.isArray(v.roots)||v.roots.length>16)throw Error('Choose up to 32 reading files and 16 TeX roots. Notebook scope cannot be promoted.');
 validateReadingSelection({...v,notebooks:[]});
 if(v.files.some(f=>! /\.(tex|pdf|bib|sty|cls|def|bst|png|jpe?g|svg|webp|md|txt)$/i.test(f)))throw Error('Only reading documents and their small dependencies can be promoted.');
 return {version:1,files:[...v.files].sort(),roots:[...new Set(v.roots)].sort()};
}
/** Additive only: reread current bytes, preserve notebook choices, archive, guard. */
export async function extendReadingSelection(home:string,id:string,value:unknown,requireFiles=false){
 const plan=validateReadingPromotion(value),{root}=await getProject(home,id);
 for(const file of plan.files){const target=await guardedTarget(root,file);if(requireFiles){const st=await lstat(target);if(!st.isFile()||st.size>24*1024**2)throw Error('Reading file is missing, nonordinary or too large.');}}
 const target=await privateSyncPath(home,`reading/${id}/selection.json`,true);
 let raw:Buffer|undefined;try{raw=await readSyncBytes(target,100000);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 if(!raw)return {changed:false,unrestricted:true,filesAdded:[],rootsAdded:[]};
 const before=JSON.parse(raw.toString());validateReadingSelection(before);
 const roots=before.roots??before.files.filter(f=>f.endsWith('.tex'));
 const filesAdded=plan.files.filter(f=>!before.files.includes(f)),rootsAdded=plan.roots.filter(f=>!roots.includes(f));
 if(!filesAdded.length&&!rootsAdded.length)return {changed:false,unrestricted:false,filesAdded,rootsAdded};
 const after={...before,files:[...before.files,...filesAdded],roots:[...roots,...rootsAdded]};validateReadingSelection(after);
 const expected=syncHash(raw),review=syncHash(canonical({projectId:id,expected,selection:after}));
 await saveImmutableSyncArtifact(await privateSyncPath(home,`reading/${id}/selection-history/${review}.json`,true),Buffer.from(JSON.stringify({projectId:id,before:raw.toString(),after})),200000);
 await saveGuardedFile(path.dirname(target),path.basename(target),expected,Buffer.from(JSON.stringify(after,null,2)),100000);
 return {changed:true,unrestricted:false,filesAdded,rootsAdded,review};
}
