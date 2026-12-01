/** Bind one browser tab to one desktop workspace. Other tabs can choose differently. */
export function initializePhoneTransport(){
 const id=new URL(location.href).searchParams.get('phoneWorkspace');
 if(!id||!/^[A-Za-z0-9_-]{1,80}$/.test(id))return;
 const original=window.fetch.bind(window);
 window.fetch=(input,init)=>{const request=new Request(input,init),url=new URL(request.url);
  if(url.origin===location.origin&&url.pathname.startsWith('/api/')){const headers=new Headers(request.headers);headers.set('X-Aw-Workspace',id);return original(new Request(request,{headers}));}
  return original(input,init);
 };
}
