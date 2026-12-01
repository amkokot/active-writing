import { test } from 'node:test';
import assert from 'node:assert/strict';
import { networkObservationCache } from './syncNetworkCache.ts';
import { eligibleSyncNetwork } from './syncNetwork.ts';
test('multi-home followers share one observation, but changed adapters and expiry recheck',async()=>{
 let calls=0,time=0;const read=networkObservationCache(async()=>{calls++;return {profiles:['campus'],vpnDescriptions:[]};},()=>time);
 const values=await Promise.all(Array.from({length:20},()=>read('same-adapters')));assert.equal(calls,1);
 time=29999;await read('same-adapters');assert.equal(calls,1);time=30000;await read('same-adapters');assert.equal(calls,2);
 await read('vpn-disconnected');assert.equal(calls,3);
 const base={version:1 as const,profiles:['campus'],vpnDescriptions:[],host:'example.test',port:22};
 assert.equal(eligibleSyncNetwork(base,values[0]),true);assert.equal(eligibleSyncNetwork({...base,profiles:['different']},values[0]),false);
});
test('failed OS observations are bounded too, without becoming permission to connect',async()=>{
 let calls=0;const read=networkObservationCache(async()=>{calls++;throw Error('OS unavailable');});
 await assert.rejects(read('adapters'),/unavailable/);await assert.rejects(read('adapters'),/unavailable/);assert.equal(calls,1);
});
