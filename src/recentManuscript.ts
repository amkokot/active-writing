import type {AppState,ProjectDocument} from './types.ts';

export interface RecentChange {file:string;changedFile:string;changedAt:string}
export interface RecentManuscript extends RecentChange {alternatives?:RecentChange[]}
export const recentPreferenceKey=(id:string)=>`paperfocus:follow-recent:${id}`;
export function followsRecent(storage:Pick<Storage,'getItem'>,id:string){
 try{return storage.getItem(recentPreferenceKey(id))!=='off';}catch{return true;}
}
/** Startup convenience never takes precedence over explicit links or drafts. */
export function recentRefreshTarget(recent:RecentManuscript|undefined,document:ProjectDocument,
 state:Pick<AppState,'paragraphEdits'|'sourceSaveContinuation'>&Partial<Pick<AppState,'destination'>>,
 options:{follow:boolean;linked:boolean;editing:boolean}) {
 if(!options.follow||options.linked||options.editing||state.destination==='notebook'||state.sourceSaveContinuation||Object.keys(state.paragraphEdits).length
  ||!recent||recent.file===document.project.mainFile||!document.rootFiles.includes(recent.file))return;
 return recent.file;
}
