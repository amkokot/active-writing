import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request} from 'node:http';
import {phoneGateway} from './awPhoneGateway.mjs';
const listen=s=>new Promise(r=>s.listen(0,'127.0.0.1',r));
const close=s=>new Promise(r=>s.close(r));
test('private phone gateway authenticates Serve identity and exact origin before proxying',async()=>{
 let received=[];const app=createServer((req,res)=>{received.push({url:req.url,headers:req.headers});res.end('saved');});await listen(app);
 const origin='https://research.example.ts.net';const gateway=phoneGateway({origin,users:['reader@example.com'],appPort:app.address().port});await listen(gateway);
 const call=(headers={},method='GET')=>new Promise((resolve,reject)=>{const r=request({hostname:'127.0.0.1',port:gateway.address().port,path:'/api/paperfocus/workbench',method,headers:{host:'research.example.ts.net',...headers}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});r.on('error',reject);r.end();});
 try{
 assert.equal(await call(),403);
 assert.equal(await call({'tailscale-user-login':'other@example.com'}),403);
 const headers={'tailscale-user-login':'reader@example.com'};
 assert.equal(await call({...headers,host:'evil.test'}),403);
 assert.equal(await call(headers,'POST'),403);
 assert.equal(await call({...headers,origin:'https://evil.test'},'POST'),403);
 assert.equal(received.length,0);
 assert.equal(await call({...headers,origin},'POST'),200);
 assert.equal(received[0].headers.host,`127.0.0.1:${app.address().port}`);
 assert.equal(received[0].headers.origin,`http://127.0.0.1:${app.address().port}`);
 assert.equal(received[0].headers['tailscale-user-login'],undefined);
 assert.equal(await call(headers),200);
 }finally{await close(gateway);await close(app);}
});
test('private phone gateway refuses public origins and unbounded destinations',()=>{
 for(const origin of ['http://research.example.ts.net','https://evil.test','https://research.example.ts.net/path'])assert.throws(()=>phoneGateway({origin,users:['a@b.com'],appPort:4173}));
 assert.throws(()=>phoneGateway({origin:'https://research.example.ts.net',users:[],appPort:4173}));
});

test('Cloudflare gateway keeps project tabs separate and rejects forged keys or unknown workspaces',async()=>{
 const a=createServer((req,res)=>res.end('first')),b=createServer((req,res)=>res.end('second'));await listen(a);await listen(b);
 const origin='https://aw-personal.example.workers.dev',gatewayKey='k'.repeat(43),projects=[{id:'one',name:'One',appPort:a.address().port},{id:'two',name:'Two',appPort:b.address().port}];
 const gateway=phoneGateway({mode:'cloudflare',origin,gatewayKey,appPort:a.address().port,projects});await listen(gateway);
 const call=(id,key=gatewayKey,url='/api/paperfocus/workbench')=>new Promise((resolve,reject)=>{const r=request({hostname:'127.0.0.1',port:gateway.address().port,path:url,headers:{'x-aw-gateway-key':key,'x-aw-public-origin':origin,...(id?{'x-aw-workspace':id}:{})}},res=>{let body='';res.on('data',x=>body+=x);res.on('end',()=>resolve({status:res.statusCode,body}));});r.on('error',reject);r.end();});
 try{
 assert.deepEqual(await call('one'),{status:200,body:'first'});assert.deepEqual(await call('two'),{status:200,body:'second'});assert.deepEqual(await call('one'),{status:200,body:'first'});
 assert.equal((await call('unknown')).status,404);assert.equal((await call('one','wrong')).status,403);
 assert.deepEqual(await call(undefined,gatewayKey,'/api/paperfocus/pdf/full?projectId=two'),{status:200,body:'second'});
 assert.equal(JSON.parse((await call(undefined,gatewayKey,'/phone/projects')).body).projects.length,2);
 }finally{await close(gateway);await close(a);await close(b);}
});
