import {createContext,useContext,useMemo,useState,type ReactNode} from "react";

const key="active-writing.comparison-highlights";
const Setting=createContext({visible:true,change:(_value:boolean)=>{}});

export function ComparisonHighlights({children}:{children:ReactNode}){
  const [visible,setVisible]=useState(()=>{try{return localStorage.getItem(key)!=="off"}catch{return true}});
  const setting=useMemo(()=>({visible,change(value:boolean){
    setVisible(value);
    try{localStorage.setItem(key,value?"on":"off")}catch{/* session only */}
  }}),[visible]);
  return <Setting.Provider value={setting}>{children}</Setting.Provider>;
}
export function useComparisonHighlights(){return useContext(Setting).visible}
export function HighlightToggle(){
  const {visible,change}=useContext(Setting);
  return <label className="comparison-highlight-toggle"><input type="checkbox" checked={visible}
    onChange={event=>change(event.currentTarget.checked)}/> Highlight changes</label>;
}
