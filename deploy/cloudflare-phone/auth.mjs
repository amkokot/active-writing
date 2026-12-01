// Private link + strong personal passcode. No Access subscription or external scripts.
const enc=new TextEncoder();const ttl=7*86400;
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const bytes=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const equal=(a,b)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a[i]^b[i];return d===0;};
const token=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s);
export async function personalGate(request,env,now=Date.now()){
 const headers={'Cache-Control':'private, no-store','Referrer-Policy':'strict-origin','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
 const response=(status,text,type='text/plain; charset=utf-8')=>new Response(request.method==='HEAD'?null:text,{status,headers:{...headers,'Content-Type':type}});
 const url=new URL(request.url);
 if(url.origin!==env.AW_PUBLIC_ORIGIN)return response(403,'Use the private Aw link.');
 if(!token(env.AW_SHARE_TOKEN)||!token(env.AW_SESSION_SECRET)||!token(env.AW_CODE_HASH)||!/^[A-Za-z0-9_-]{22}$/.test(env.AW_CODE_SALT??'')||!env.DB)return response(503,'Private access is not configured.');
 const key=await crypto.subtle.importKey('raw',bytes(env.AW_SESSION_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const scope=env.AW_SHARE_TOKEN+':'+env.AW_CODE_HASH;
 const sign=async text=>b64(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(scope+':'+text))));
 const proof=await sign('private-link');
 const cookie=(name,value,age)=>`${name}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Strict`;
 const cookies=Object.fromEntries((request.headers.get('Cookie')??'').split(';').map(x=>x.trim().split(/=(.*)/s).slice(0,2)).filter(x=>x.length===2));
 let authenticated=false;
 const session=cookies['__Host-aw_phone'];
 if(session?.length<400&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(session))try{
  const [payload,signature]=session.split('.');
  if(await crypto.subtle.verify('HMAC',key,bytes(signature),enc.encode(scope+':'+payload))){const claims=JSON.parse(new TextDecoder().decode(bytes(payload)));if(Number.isFinite(claims.expires)&&claims.expires>now&&claims.expires<=now+ttl*1000)authenticated=true;}
 }catch{/* Invalid cookies do not authorize or reach the desktop. */}
 const login=(status=200,message='')=>response(status,`<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Aw · private workspace</title><style>body{font:16px/1.5 system-ui;background:#f4f3ef;color:#26343b;margin:0}main{max-width:340px;margin:12vh auto;padding:24px}input,button{box-sizing:border-box;width:100%;font:inherit;padding:12px;margin:8px 0;border:1px solid #aab8bd;border-radius:8px}button{background:#365b68;color:white}small{color:#65757d}</style><main><h1>Active Writing</h1><p>Your private research workspace.</p><form action="/unlock" method="post"><input type="hidden" name="username" autocomplete="username" value="Aw"><input type="hidden" name="link" value="${proof}"><label>Personal passcode<input name="code" type="password" minlength="16" maxlength="128" autocomplete="current-password" required autofocus></label><button>Open Aw</button></form><p role="status">${message}</p><small>Sign-in stays on this device for seven days. The desktop must be online.</small></main></html>`,'text/html; charset=utf-8');
 if(url.pathname==='/open/'+env.AW_SHARE_TOKEN&&['GET','HEAD'].includes(request.method)){
  if(authenticated){const r=response(303,'Open Aw.');r.headers.set('Location','/');return r;}
  const r=login();r.headers.append('Set-Cookie',cookie('__Host-aw_phone_link',proof,180*86400));return r;
 }
 if(url.pathname==='/unlock'&&request.method==='POST'){
  if(request.headers.get('Origin')!==url.origin||!/^application\/x-www-form-urlencoded(?:;.*)?$/.test(request.headers.get('Content-Type')??''))return response(403,'Use the private sign-in form.');
  const reader=request.body?.getReader();let size=0,body='';if(reader)for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>1024){await reader.cancel();return response(413,'Form too large.');}body+=new TextDecoder().decode(r.value);}
  const form=new URLSearchParams(body),code=form.get('code')??'',given=form.get('link')??'';
  if(given!==proof||code.length<16||code.length>128)return response(401,'Use the private link and personal passcode.');
  const ip=request.cf?request.headers.get('CF-Connecting-IP'):null;
  const keys=[`phone:${await sign('limits')}:global`,`phone:${await sign('limits')}:ip:${ip?await sign(ip):'shared'}`];const until=now+600000;
  await env.DB.prepare('DELETE FROM aw_reader_attempts WHERE until < ?').bind(now-86400000).run();
  const results=await env.DB.batch(keys.map(k=>env.DB.prepare('INSERT INTO aw_reader_attempts (key, count, until) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN until <= ? THEN 1 ELSE count + 1 END, until = CASE WHEN until <= ? THEN ? ELSE until END RETURNING count, until').bind(k,until,now,now,until)));
  const rows=results.map(r=>r.results?.[0]);if(rows.some(x=>!x)||rows[0].count>30||rows[1].count>5){const r=login(429,'Too many attempts. Try again in ten minutes.');r.headers.set('Retry-After','600');return r;}
  const password=await crypto.subtle.importKey('raw',enc.encode(code),'PBKDF2',false,['deriveBits']);
  const derived=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(env.AW_CODE_SALT),iterations:100000},password,256));
  if(!equal(derived,bytes(env.AW_CODE_HASH)))return login(401,'That passcode did not open the workspace.');
  const payload=b64(enc.encode(JSON.stringify({expires:now+ttl*1000,nonce:b64(crypto.getRandomValues(new Uint8Array(16)))})));
  const r=response(303,'Open Aw.');r.headers.set('Location','/');r.headers.append('Set-Cookie',cookie('__Host-aw_phone',payload+'.'+await sign(payload),ttl));r.headers.append('Set-Cookie',cookie('__Host-aw_phone_link',proof,180*86400));return r;
 }
 if(authenticated)return null;
 if(url.pathname.startsWith('/api/'))return response(401,JSON.stringify({error:'Sign-in expired. Keep your text; open the private link in another tab to sign in again.'}),'application/json');
 if(url.pathname==='/'&&cookies['__Host-aw_phone_link']===proof&&['GET','HEAD'].includes(request.method))return login();
 return response(401,'Open your private Aw link to sign in.');
}
