import {test} from "node:test";
import assert from "node:assert/strict";
import {desktopGitSlot} from "./desktopGitSlot.ts";
test("desktop Git waits for an occupied sync lease and runs its command once",async()=>{
 let leases=0,commands=0,waits=0;
 const result=await desktopGitSlot(async run=>{
  if(leases++<2)throw Error("A sync is already running for this project. Nothing changed; try again shortly.");
  return run();
 },async()=>{commands++;return "done"},async()=>{waits++});
 assert.equal(result,"done");assert.equal(commands,1);assert.equal(waits,2);
});
test("desktop Git never retries a command that began, even if its error resembles a busy lease",async()=>{
 let commands=0;
 await assert.rejects(desktopGitSlot(async run=>run(),async()=>{commands++;throw Error("A sync is already running for this project.")},async()=>{}));
 assert.equal(commands,1);
});
