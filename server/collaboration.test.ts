import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readdir,
  symlink,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { list, make, save, encode } from "./collaboration.ts";
const input = {
  from: "alice",
  topic: "part-c",
  title: "A shorter argument",
  body: "Check the outer bound",
  at: "2026-12-19T22:05:40Z",
};
test("agent releases never enter the inbox, human notes are addressed and reviewed", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "research-notes-"));
  t.after(() => rm(root, { recursive: true }));
  const agent = make("agent", { ...input, kind: "release" });
  await Promise.all([save(root, agent), save(root, agent)]);
  assert.equal((await list(root, "agent")).rows.length, 1);
  assert.equal((await list(root, "human", "bob")).rows.length, 0);
  const note = make("human", { ...input, to: "bob", kind: "review" });
  await assert.rejects(save(root, note), /cannot save personal notes/);
  const preview = encode(note);
  await mkdir(join(root, "aw/updates/human/bob"), { recursive: true });
  await writeFile(join(root, preview.file), preview.bytes);
  assert.equal((await list(root, "human", "bob")).rows[0].body, input.body);
  assert.equal((await list(root, "human", "carol")).rows.length, 0);
  await writeFile(join(root, preview.file), JSON.stringify(agent));
  assert.equal((await list(root, "human", "bob")).invalid, 1);
  await assert.rejects(save(root, note));
});
test("reject path escapes, agent traffic marked human, and links outside the checkout", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "research-links-"));
  t.after(() => rm(root, { recursive: true }));
  assert.throws(() =>
    make("human", { ...input, to: "../bob", kind: "review" }),
  );
  assert.throws(() => make("human", { ...input, to: "bob", kind: "release" }));
  assert.throws(() =>
    make("human", {
      ...input,
      to: "bob",
      kind: "review",
      source: "javascript:alert(1)",
    }),
  );
  await mkdir(join(root, "outside"));
  await symlink(join(root, "outside"), join(root, "aw"), process.platform==="win32"?"junction":"dir");
  await assert.rejects(save(root, make("agent", { ...input, kind: "claim" })));
  assert.deepEqual(await readdir(join(root, "outside")), []);
});
test("topic reads select only recent matching updates", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "research-topics-"));
  t.after(() => rm(root, { recursive: true }));
  for (const [topic, at] of [
    ["part-c", "2026-12-19"],
    ["other", "2026-12-21"],
    ["part-c", "2026-12-20"],
  ]) {
    await save(root, make("agent", { ...input, topic, at, kind: "result" }));
  }
  const result = await list(root, "agent", "", "part-c", 1);
  assert.equal(result.total, 2);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].at, "2026-12-20T00:00:00.000Z");
});
