import {personalGate} from "./auth.mjs";
// Personal live editor. Unconfigured authentication always denies.
export async function servePhone(request,env,ctx,connect=fetch,authorize=personalGate){
 const reject=(status,text)=>new Response(text,{status,headers:{'Cache-Control':'private, no-store','Content-Type':'text/plain; charset=utf-8','Referrer-Policy':'no-referrer'}});
 if(new URL(request.url).pathname==='/_aw/connect'){
  if(request.method!=='POST'||!/^[A-Za-z0-9_-]{43}$/.test(env.AW_GATEWAY_KEY??'')||request.headers.get('Authorization')!=='Bearer '+env.AW_GATEWAY_KEY||new URL(request.url).origin!==env.AW_PUBLIC_ORIGIN)return reject(403,'Private connection only.');
  const reader=request.body?.getReader();let length=0,text='';if(reader)for(;;){const r=await reader.read();if(r.done)break;length+=r.value.length;if(length>1024){await reader.cancel();return reject(413,'Request too large.');}text+=new TextDecoder().decode(r.value);}
  let upstream;try{upstream=new URL(JSON.parse(text).upstream);}catch{return reject(400,'Invalid connection.');}
  if(upstream.protocol!=='https:'||!/^[-a-z0-9]+\.trycloudflare\.com$/.test(upstream.hostname)||upstream.pathname!=='/'||upstream.search||upstream.hash||upstream.username||upstream.password||upstream.port)return reject(400,'Invalid connection.');
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS aw_phone_connections (origin TEXT PRIMARY KEY, upstream TEXT NOT NULL)').run();
  await env.DB.prepare('INSERT INTO aw_phone_connections (origin, upstream) VALUES (?, ?) ON CONFLICT(origin) DO UPDATE SET upstream=excluded.upstream').bind(env.AW_PUBLIC_ORIGIN,upstream.origin).run();
  return new Response('{"ok":true}',{headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 }
 const denied=await authorize(request,env);if(denied)return denied;
 if(!env.AW_UPSTREAM){const row=await env.DB.prepare('SELECT upstream FROM aw_phone_connections WHERE origin = ?').bind(env.AW_PUBLIC_ORIGIN).first();env={...env,AW_UPSTREAM:row?.upstream};}
 let origin,upstream;
 try{origin=new URL(env.AW_PUBLIC_ORIGIN);upstream=new URL(env.AW_UPSTREAM);}catch{return reject(503,'Aw connection is not configured.');}
 if(origin.origin!==env.AW_PUBLIC_ORIGIN||origin.protocol!=='https:'||upstream.protocol!=='https:'||upstream.pathname!=='/'||upstream.search||upstream.hash||upstream.username||upstream.password||!/^[-a-z0-9]+\.trycloudflare\.com$/.test(upstream.hostname)||!/^[A-Za-z0-9_-]{43}$/.test(env.AW_GATEWAY_KEY??''))return reject(503,'Aw connection is not configured.');
 const url=new URL(request.url);
 if(request.method==='GET'&&url.pathname==='/'&&!url.searchParams.has('phoneWorkspace')){const id=url.searchParams.get('awProject')??env.AW_DEFAULT_WORKSPACE;if(/^[A-Za-z0-9_-]{1,80}$/.test(id??'')){url.searchParams.set('phoneWorkspace',id);if(!url.searchParams.has('awProject'))url.searchParams.set('awProject',id);return new Response(null,{status:303,headers:{Location:url.pathname+url.search,'Cache-Control':'no-store'}});}}
 if(url.origin!==origin.origin)return reject(403,'Use the private Aw address.');
 if(!['GET','HEAD','POST'].includes(request.method))return reject(405,'Unsupported method.');
 if(request.headers.get('Origin')&&request.headers.get('Origin')!==origin.origin||request.method==='POST'&&request.headers.get('Origin')!==origin.origin)return reject(403,'Use this app to save changes.');
 const headers=new Headers(request.headers);
 for(const key of [...headers.keys()])if(key.startsWith('cf-')||key.startsWith('x-aw-')||key.startsWith('tailscale-')||['cookie','authorization','host','forwarded','connection','upgrade'].includes(key)||key.startsWith('x-forwarded-'))headers.delete(key);
 const workspace=request.headers.get('x-aw-workspace');if(workspace&&/^[A-Za-z0-9_-]{1,80}$/.test(workspace))headers.set('x-aw-workspace',workspace);
 headers.set('x-aw-gateway-key',env.AW_GATEWAY_KEY);headers.set('x-aw-public-origin',origin.origin);
 const target=new URL(upstream.origin);target.pathname=url.pathname;target.search=url.search;
 try{
  const response=await connect(target,{method:request.method,headers,body:request.body,redirect:'manual',duplex:'half'});
  const outgoing=new Headers(response.headers);outgoing.set('Cache-Control','private, no-store');outgoing.set('Referrer-Policy','no-referrer');outgoing.set('X-Robots-Tag','noindex, nofollow, noarchive');
  if(/^\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.(?:js|mjs|css|woff2?|ttf)$/.test(url.pathname))outgoing.set('Cache-Control','private, max-age=31536000, immutable');outgoing.delete('Access-Control-Allow-Origin');outgoing.delete('Set-Cookie');
  const location=outgoing.get('Location');if(location){try{const redirect=new URL(location,target);if(redirect.origin===upstream.origin)outgoing.set('Location',origin.origin+redirect.pathname+redirect.search);else if(redirect.origin!==origin.origin)outgoing.delete('Location');}catch{outgoing.delete('Location');}}
  return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers:outgoing});
 }catch{return reject(502,'The desktop is unavailable. Keep your text and try again.');}
}
export default {async fetch(request,env,ctx){try{return await servePhone(request,env,ctx);}catch{return new Response("Aw is temporarily unavailable.",{status:503,headers:{"Cache-Control":"no-store"}});}}};
