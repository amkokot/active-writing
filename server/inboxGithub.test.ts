import test from "node:test";
import assert from "node:assert/strict";
import { exchange, inboxEndpoint, watchActivity } from "./inboxGithub.ts";
import { make } from "./collaboration.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
const repo = "team/paper",
  base = "repos/" + repo;
const note = make("human", {
  topic: "boundary",
  title: "A shorter argument",
  body: "Check the endpoint",
  from: "alice",
  to: "bob",
  kind: "review",
  at: "2026-01-01",
});
const head = "1".repeat(40),
  tree = "2".repeat(40),
  blob = "3".repeat(40);
function fixture() {
  const state = {
    who: "alice",
    published: false,
    loseReply: false,
    conflict: false,
    private: true,
    recipient: "bob",
    writes: [] as string[],
    file: "",
    content: "",
    blobs: 0,
  };
  async function api(
    endpoint: string,
    method = "GET",
    body?: any,
  ): Promise<any> {
    if (method !== "GET") state.writes.push(method + " " + endpoint);
    if (endpoint === "user") return { login: state.who };
    if (endpoint === base)
      return {
        id: 123,
        full_name: repo,
        private: state.private,
        default_branch: "main",
        permissions: { push: true },
      };
    if (endpoint === base + "/git/ref/heads/aw-inbox-v1")
      return state.published ? { object: { sha: head } } : null;
    if (endpoint === base + "/collaborators/bob/permission")
      return { permission: "write", user: { login: state.recipient } };
    if (endpoint === base + "/git/trees") {
      assert.equal(body.tree.length, 1);
      state.file = body.tree[0].path;
      state.content = body.tree[0].content;
      assert.match(
        state.file,
        /^aw\/updates\/human\/bob\/alice\/\d{8}T\d{9}Z\.[0-9a-f]{64}\.json$/,
      );
      if (state.published) assert.equal(body.base_tree, tree);
      return { sha: tree };
    }
    if (endpoint === base + "/git/commits") {
      assert.deepEqual(body.parents, state.published ? [head] : []);
      return { sha: head };
    }
    if (endpoint === base + "/git/refs") {
      assert.equal(body.ref, "refs/heads/aw-inbox-v1");
      state.published = true;
      if (state.loseReply) throw Error("lost");
      return {};
    }
    if (endpoint === base + "/git/commits/" + head)
      return { message: "Aw inbox v1 · earlier", tree: { sha: tree } };
    if (endpoint === base + "/git/refs/heads/aw-inbox-v1") {
      assert.equal(body.force, false);
      if (state.conflict) throw Error("racing writer");
      return {};
    }
    if (endpoint === base + "/git/trees/" + head + "?recursive=1")
      return {
        tree: [
          {
            type: "blob",
            mode: "100644",
            path: state.file,
            sha: blob,
            size: state.content.length,
          },
        ],
      };
    if (endpoint === base + "/git/blobs/" + blob) {
      state.blobs++;
      return {
        encoding: "base64",
        content: Buffer.from(state.content).toString("base64"),
      };
    }
    if (endpoint.startsWith(base + "/contents/")) {
      assert.ok(endpoint.endsWith("?ref=aw-inbox-v1"));
      if (
        state.conflict ||
        endpoint !== base + "/contents/" + state.file + "?ref=aw-inbox-v1"
      )
        return null;
      return {
        type: "file",
        content: Buffer.from(state.content).toString("base64"),
      };
    }
    throw Error("Unexpected request " + endpoint);
  }
  return { api, state };
}
test("a lost response and repeated send produce one verified branch update", async () => {
  const { api, state } = fixture();
  const preview = await exchange({ repo, note, action: "preview" }, api);
  assert.equal(state.writes.length, 0);
  state.loseReply = true;
  const request = { repo, note, action: "send", review: preview.review };
  assert.ok((await exchange(request, api)).verified);
  assert.ok((await exchange(request, api)).verified);
  assert.equal(state.writes.length, 3);
  state.who = "bob";
  const read = await exchange({ repo, action: "read" }, api);
  assert.equal(read.rows?.[0].title, note.title);
  assert.ok(
    (await exchange({ repo, action: "read", head: read.head }, api)).unchanged,
  );
  assert.equal(state.blobs, 1);
  state.who = "carol";
  assert.deepEqual((await exchange({ repo, action: "read" }, api)).rows, []);
});
test("changes to account, text, access or repository reject before writing", async () => {
  const { api, state } = fixture();
  const { review } = await exchange({ repo, note, action: "preview" }, api);
  const data = { repo, note, action: "send", review };
  await assert.rejects(
    exchange({ ...data, note: { ...note, body: "different" } }, api),
  );
  await assert.rejects(exchange({ ...data, identity: "456" }, api));
  await assert.rejects(exchange({ ...data, repo: "team/../other" }, api));
  await assert.rejects(
    exchange({ ...data, note: { ...note, lane: "agent" } }, api),
  );
  state.who = "carol";
  await assert.rejects(exchange(data, api));
  state.who = "alice";
  state.recipient = "carol";
  await assert.rejects(exchange(data, api));
  state.private = false;
  await assert.rejects(exchange(data, api));
  assert.deepEqual(state.writes, []);
});
test("concurrent change never triggers a force update or blind retry", async () => {
  const { api, state } = fixture();
  state.published = true;
  state.conflict = true;
  const { review } = await exchange({ repo, note, action: "preview" }, api);
  await assert.rejects(
    exchange({ repo, note, action: "send", review }, api),
    /unconfirmed/,
  );
  assert.equal(state.writes.filter((x) => x.startsWith("PATCH")).length, 1);
});
test("cross-origin requests cannot use the local GitHub session", async () => {
  const request = {
    method: "POST",
    headers: {
      host: "localhost:4173",
      origin: "https://other.invalid",
      "sec-fetch-site": "cross-site",
      "content-type": "application/json",
    },
    socket: { remoteAddress: "127.0.0.1" },
  };
  let status = 0;
  const response = {
    setHeader() {},
    writeHead(s: number) {
      status = s;
      return this;
    },
    end() {},
  };
  await inboxEndpoint(
    request as unknown as IncomingMessage,
    response as unknown as ServerResponse,
  );
  assert.equal(status, 403);
});
test("default branch reading changes stay distinct from agent and personal notes", async () => {
  const { revision } = await import("./inboxGithub.ts");
  const current = "4".repeat(40);
  const files = [
    { filename: "aw/updates/agent/log.pdf" },
    { filename: "archive/earlier.tex" },
    { filename: "analysis/job.py" },
  ];
  const api = async (endpoint: string) =>
    endpoint.endsWith("per_page=1")
      ? [{ sha: current }]
      : { status: "ahead", files };
  assert.deepEqual((await revision(base, head, api)).files, []);
  files.push({ filename: "manuscript/paper.tex" }, { filename: "PROGRESS.md" });
  assert.deepEqual((await revision(base, head, api)).files, [
    "manuscript/paper.tex",
    "PROGRESS.md",
  ]);
  assert.deepEqual((await revision(base, undefined, api)).files, []);
  assert.deepEqual((await revision(base, current, api)).files, []);
});

test("watch reads only GitHub activity, attributes pushes to the actor and starts quietly", async () => {
  const push = {
    id: 1,
    activity_type: "push",
    ref: "refs/heads/main",
    actor: { login: "Lee", type: "User" },
    before: head,
    after: tree,
    timestamp: "2026-01-01",
  };
  const items = [
    { ...push, id: 7, actor: { login: "Alice" } },
    { ...push, id: 6, actor: { login: "CI", type: "Bot" } },
    { ...push, id: 5, ref: "refs/heads/aw-inbox-v1" },
    { ...push, id: 4, ref: "refs/tags/latest" },
    { ...push, id: 3, ref: "refs/heads/topic" },
    { ...push, id: 2 },
    push,
  ];
  let all = false;
  const api = async (endpoint: string, method = "GET", body?: object) => {
    assert.equal(method, "GET");
    assert.equal(body, undefined);
    if (endpoint === "user") return { login: "alice" };
    if (endpoint === base)
      return { id: 123, full_name: repo, default_branch: "main" };
    assert.equal(
      endpoint,
      base +
        "/activity?per_page=100&direction=desc" +
        (all ? "" : "&ref=refs%2Fheads%2Fmain"),
    );
    return items;
  };
  const watch = (params = {}) =>
    watchActivity({ repo, all, ...params }, api);
  const initial = await watch();
  assert.equal(initial.cursor, "7");
  assert.deepEqual(
    initial.events.map((e: any) => e.fresh),
    [false, false],
  );
  const next = await watch({ seen: "1" });
  assert.deepEqual(
    next.events.filter((e: any) => e.fresh).map((e: any) => e.actor),
    ["Lee"],
  );
  assert.equal(next.gap, false);
  all = true;
  assert.deepEqual(
    (await watch({ seen: "1" })).events.map((e: any) => e.ref),
    ["topic", "main", "main"],
  );
  assert.equal((await watch({ seen: "0" })).gap, true);
  assert.equal((await watch({ seen: "empty" })).gap, false);
  await assert.rejects(watch({ identity: "456" }), /changed/);
  await assert.rejects(watch({ user: "bob" }), /changed/);
  await assert.rejects(watch({ repo: "../bad" }), /repository/);
});
