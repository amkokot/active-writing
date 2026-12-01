import test from 'node:test';import assert from 'node:assert/strict';import {webcrypto} from 'node:crypto';import {personalGate} from './auth.mjs';
const origin='https://aw-personal.example.workers.dev',code='a-long-random-personal-passcode';
async function fixture(){
 let attempts=0;const salt=Buffer.alloc(16,3),key=await webcrypto.subtle.importKey('raw',new TextEncoder().encode(code),'PBKDF2',false,['deriveBits']);
 const hash=await webcrypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:100000},key,256);
 const DB={prepare(){return {bind(){return this;},async run(){}};},async batch(){attempts++;return [{results:[{count:attempts,until:600001}]},{results:[{count:attempts,until:600001}]}];}};
 return {env:{AW_PUBLIC_ORIGIN:origin,AW_SHARE_TOKEN:'t'.repeat(43),AW_SESSION_SECRET:'s'.repeat(43),AW_CODE_SALT:salt.toString('base64url'),AW_CODE_HASH:Buffer.from(hash).toString('base64url'),DB},attempts:()=>attempts};
}
async function form(env){const page=await personalGate(new Request(origin+'/open/'+env.AW_SHARE_TOKEN),env,1);assert.equal(page.headers.get('Referrer-Policy'),'strict-origin');const html=await page.text();return html.match(/name="link" value="([^"]+)"/)[1];}
function unlock(env,link,password=code,extra={}){return personalGate(new Request(origin+'/unlock',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded',...extra},body:new URLSearchParams({link,code:password})}),env,1);}
test('personal gate requires both private link and passcode; unauthenticated API never gets HTML',async()=>{
 const {env}=await fixture();assert.equal((await personalGate(new Request(origin),env,1)).status,401);
 const denied=await personalGate(new Request(origin+'/api/paperfocus/workbench'),env,1);assert.equal(denied.status,401);assert.match(denied.headers.get('Content-Type'),/json/);
 assert.equal((await unlock(env,'forged')).status,401);
 const link=await form(env);assert.equal((await unlock(env,link,code,{Origin:'https://evil.test'})).status,403);
 assert.equal((await unlock(env,link,'incorrect-personal-code')).status,401);
 const success=await unlock(env,link);assert.equal(success.status,303);
 const session=success.headers.getSetCookie().find(x=>x.startsWith('__Host-aw_phone=')).split(';')[0];
 assert.match(success.headers.get('Set-Cookie'),/Secure; HttpOnly; SameSite=Strict/);
 assert.equal((await personalGate(new Request(origin+'/open/'+env.AW_SHARE_TOKEN,{headers:{Cookie:session}}),env,2)).status,303);
 assert.equal(await personalGate(new Request(origin+'/api/paperfocus/workbench',{headers:{Cookie:session}}),env,2),null);
 assert.notEqual(await personalGate(new Request(origin,{headers:{Cookie:session+'tampered'}}),env,2),null);
 assert.notEqual(await personalGate(new Request(origin,{headers:{Cookie:session}}),env,8*86400000),null);
 assert.notEqual(await personalGate(new Request(origin,{headers:{Cookie:session}}),{...env,AW_SHARE_TOKEN:'x'.repeat(43)},2),null);
});
test('personal gate persistently limits guesses and rejects unconfigured access',async()=>{
 const {env}=await fixture();const link=await form(env);
 for(let i=0;i<5;i++)assert.equal((await unlock(env,link,'incorrect-personal-code')).status,401);
 assert.equal((await unlock(env,link)).status,429);
 assert.equal((await personalGate(new Request(origin),{AW_PUBLIC_ORIGIN:origin},1)).status,503);
});
