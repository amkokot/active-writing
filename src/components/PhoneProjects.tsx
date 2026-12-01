import {FolderOpen} from "lucide-react";
import {useRef,useState} from 'react';
import {useDismissibleLayer} from '../useDismissibleLayer';
export function PhoneProjects(){
 const [projects,setProjects]=useState<Array<{id:string;name:string}>>([]),[error,setError]=useState(''),[open,setOpen]=useState(false);const root=useRef<HTMLDetailsElement>(null);
 useDismissibleLayer(open,root,()=>setOpen(false),'summary');
 async function load(){try{const response=await fetch('/phone/projects');if(!response.ok)throw Error('Project list unavailable.');const value=await response.json();if(!Array.isArray(value.projects))throw Error('Project list unavailable.');setProjects(value.projects);setError('');}catch{setError('The desktop project list is unavailable.');}}
 return <details ref={root} className="phone-projects" open={open} onToggle={event=>{if(event.target!==event.currentTarget)return;setOpen(event.currentTarget.open);if(event.currentTarget.open)void load();}}><summary aria-label="Choose desktop project" title="Choose desktop project"><FolderOpen size={15}/><span>Projects</span></summary><nav aria-label="Desktop research projects">{projects.map(p=><a key={p.id} href={`/?phoneWorkspace=${encodeURIComponent(p.id)}&awProject=${encodeURIComponent(p.id)}`}>{p.name}</a>)}{error&&<small role="status">{error}</small>}</nav></details>;
}
