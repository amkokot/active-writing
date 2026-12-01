import test from 'node:test';
import assert from 'node:assert/strict';
import {servePhone} from './worker.mjs';
const origin='https://aw-mobile.example.workers.dev';
const env={AW_PUBLIC_ORIGIN:origin,AW_OWNER_EMAIL:'owner@example.com',AW_UPSTREAM:'https://private-trial.trycloudflare.com',AW_GATEWAY_KEY:'k'.repeat(43)};
const owner={access:{getIdentity:async()=>({email:'owner@example.com'})}};
test('Cloudflare phone worker pins its origin and upstream and never trusts browser identity headers',async()=>{
 let calls=[];const connect=async(url,init)=>{calls.push({url:String(url),init});return new Response('ok');};
 assert.equal((await servePhone(new Request(origin+'/api/save',{method:'POST',headers:{Origin:'https://evil.test'}}),env,owner,connect,async()=>null)).status,403);
 assert.equal((await servePhone(new Request(origin),{...env,AW_UPSTREAM:'http://127.0.0.1/'},owner,connect,async()=>null)).status,503);
 assert.equal(calls.length,0);
 const response=await servePhone(new Request(origin+'/api/paperfocus/workbench?project=example',{method:'POST',headers:{Origin:origin,'X-Aw-Gateway-Key':'spoof',Cookie:'CF_Authorization=private','Cf-Access-Jwt-Assertion':'private'},body:'{}'}),env,owner,connect,async()=>null);
 assert.equal(response.status,200);assert.equal(calls.length,1);
 assert.equal(calls[0].url,env.AW_UPSTREAM+'/api/paperfocus/workbench?project=example');
 assert.equal(calls[0].init.headers.get('x-aw-gateway-key'),env.AW_GATEWAY_KEY);
 assert.equal(calls[0].init.headers.get('cookie'),null);assert.equal(calls[0].init.headers.get('cf-access-jwt-assertion'),null);
 assert.equal(calls[0].init.headers.get('origin'),origin);
});
