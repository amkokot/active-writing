import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reachableSyncEntry,eligibleSyncNetwork} from './syncNetwork.ts';
test('explicit alternate entry points preserve campus eligibility and only run after primary TCP failure',async()=>{
 const policy={version:1 as const,profiles:['aalto'],vpnDescriptions:['Cisco'],host:'primary',port:22,fallbackHosts:['alternate']};let calls:string[]=[];
 assert.equal(await reachableSyncEntry(policy,async host=>{calls.push(host);return true;}),true);assert.deepEqual(calls,['primary']);calls=[];
 assert.equal(await reachableSyncEntry(policy,async host=>{calls.push(host);return host==='alternate';}),true);assert.deepEqual(calls,['primary','alternate']);
 assert.equal(eligibleSyncNetwork(policy,{profiles:['hotel'],vpnDescriptions:[]}),false);
 assert.equal(await reachableSyncEntry({...policy,fallbackHosts:[]},async()=>false),false);
});
