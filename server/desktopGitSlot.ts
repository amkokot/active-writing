/** Retry only a lease refusal before the command callback has started.
 * Transport/remote failures are never replayed, including after a timeout. */
export async function desktopGitSlot<T>(acquire:(run:()=>Promise<T>)=>Promise<T>,work:()=>Promise<T>,
  wait=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms))){
  for(let n=0;;n++){
    let entered=false;
    try{return await acquire(async()=>{entered=true;return work()})}
    catch(error){
      if(entered||n>=15||!/^A sync is already running for this project\./.test((error as Error).message))throw error;
      await wait(1000);
    }
  }
}
