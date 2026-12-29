import {test} from "node:test";
import assert from "node:assert/strict";
import {readPollBody} from "../src/readPollBody.ts";

test("superseded and failed editor polls release unread bodies", async () => {
  let released = 0;
  const response = (status: number) => new Response(new ReadableStream({
    cancel() { released++; },
  }), { status });
  for (let i=0; i<6; i++) assert.equal(await readPollBody(response(200), () => false), undefined);
  await assert.rejects(readPollBody(response(500), () => true));
  assert.equal(released, 7);
});

test("polls ignore stale revisions during body read and accept current data", async () => {
  let current = true;
  const read = readPollBody(Response.json({revision:1}), () => current);
  current = false;
  assert.equal(await read, undefined);
  assert.equal(await readPollBody(new Response(null,{status:304}), () => true), undefined);
  assert.deepEqual(await readPollBody(Response.json({revision:2}), () => true), {revision:2});
});
