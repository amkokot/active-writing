import {searchSources} from "./sourceTools";
self.onmessage=({data})=>{
  try{self.postMessage({hits:searchSources(data.pages,data.query)})}
  catch(error){self.postMessage({error:(error as Error).message})}
};
