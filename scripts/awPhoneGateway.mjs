// Private Tailscale Serve adapter. Never bind this gateway or Aw to a public interface.
import {createServer,request as upstreamRequest} from 'node:http';
import {readFile} from 'node:fs/promises';
import {timingSafeEqual} from 'node:crypto';
import {pathToFileURL} from 'node:url';
export function phoneGateway(config) {
 const origin=new URL(config.origin);
 const cloudflare=config.mode==='cloudflare';
 if(origin.protocol!=='https:'||!(cloudflare ? /^[-a-z0-9]+\.[-a-z0-9]+\.workers\.dev$/ : /^[-a-z0-9]+\.[-a-z0-9]+\.ts\.net$/).test(origin.hostname)||origin.origin!==config.origin||origin.port)throw Error('Use the exact private HTTPS app origin.');
 if(cloudflare && !/^[A-Za-z0-9_-]{43}$/.test(config.gatewayKey??''))throw Error('Configure a fresh 256-bit gateway key.');
 if(!cloudflare && (!Array.isArray(config.users)||!config.users.length||config.users.length>8||config.users.some(x=>typeof x!=='string'||!x.includes('@')||/[\r\n]/.test(x))))throw Error('Name the permitted Tailscale login(s).');
 if(!Number.isInteger(config.appPort)||config.appPort<1024||config.appPort>65535)throw Error('Choose the local Aw port.');
 return createServer((req,res)=>{
  const fail=(code,text)=>{res.writeHead(code,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end(text);};
  // Serve strips client-supplied identity headers and supplies the authenticated
  // login. This adapter trusts ONLY its loopback Serve connection, never a LAN.
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return fail(403,'Private gateway only.');
  if(cloudflare){
   const key=req.headers['x-aw-gateway-key'];
   if(typeof key!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(key)||key.length!==config.gatewayKey.length||!timingSafeEqual(Buffer.from(key),Buffer.from(config.gatewayKey))||req.headers['x-aw-public-origin']!==origin.origin)return fail(403,'Private gateway only.');
  }else if(!config.users.includes(req.headers['tailscale-user-login'])||req.headers.host!==origin.host)return fail(403,'Open Aw through your private Tailscale address.');
  if(!['GET','HEAD','POST'].includes(req.method))return fail(405,'Unsupported method.');
  if(req.headers.origin && req.headers.origin!==origin.origin || req.method==='POST'&&req.headers.origin!==origin.origin)return fail(403,'Use this app to save changes.');
  if(!req.url?.startsWith('/')||req.url.startsWith('//')||/[\r\n]/.test(req.url))return fail(400,'Invalid path.');
  const projects=config.projects??[],id=req.headers['x-aw-workspace']??new URL(req.url,'http://localhost').searchParams.get('projectId');
  if(req.url==='/phone/projects'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({projects:projects.map(({id,name})=>({id,name}))}));}
  const chosen=id ? projects.find(p=>p.id===id):undefined;
  if(id&&!chosen)return fail(404,'This desktop project is not configured for phone access.');
  const appPort=chosen?.appPort??config.appPort;
  if(!Number.isInteger(appPort)||appPort<1024||appPort>65535)return fail(503,'Invalid local project.');
  const headers={...req.headers,host:`127.0.0.1:${appPort}`};
  for(const key of Object.keys(headers))if(key.startsWith('tailscale-')||key.startsWith('x-aw-')||key.startsWith('x-forwarded-')||['forwarded','connection','upgrade','proxy-authorization'].includes(key))delete headers[key];
  if(req.headers.origin)headers.origin=`http://127.0.0.1:${appPort}`;
  const upstream=upstreamRequest({hostname:'127.0.0.1',port:appPort,path:req.url,method:req.method,headers},response=>{
   const outgoing={...response.headers,'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
   delete outgoing['access-control-allow-origin'];
   if(outgoing.location?.startsWith(`http://127.0.0.1:${appPort}/`))outgoing.location=origin.origin+outgoing.location.slice(`http://127.0.0.1:${appPort}`.length);
   res.writeHead(response.statusCode??502,outgoing);response.pipe(res);
  });
  upstream.setTimeout(180000,()=>upstream.destroy(Error('Aw request timed out.')));
  upstream.on('error',()=>{if(!res.headersSent)fail(502,'Aw is unavailable. Keep your text and try again.');else res.destroy();});
  req.on('aborted',()=>upstream.destroy());res.on('close',()=>{if(!res.writableFinished)upstream.destroy();});req.pipe(upstream);
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const config=JSON.parse(await readFile(process.argv[2],'utf8'));
 if(!Number.isInteger(config.gatewayPort)||config.gatewayPort<1024||config.gatewayPort>65535||config.gatewayPort===config.appPort)throw Error('Choose a different local gateway port.');
 const server=phoneGateway(config);server.listen(config.gatewayPort,'127.0.0.1',()=>console.log('Private Aw phone gateway ready on loopback.'));
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close(()=>process.exit(0)));
}
