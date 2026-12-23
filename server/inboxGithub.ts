import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { encode, make, name, type Note } from "./collaboration.ts";
import {passOrigin} from "./passOrigin.ts";
import {watchScope} from "./inboxDefaults.ts";
import {installation,readPasses,updatePasses,type PassEntry} from "./passIndex.ts";

const branch = "aw-inbox-v1";
export const inboxPath = "/api/paperfocus/research-inbox";
type GitApi = (
  endpoint: string,
  method?: string,
  body?: object,
) => Promise<any>;
const github: GitApi = (endpoint, method = "GET", body) =>
  new Promise((resolve, reject) => {
    const args = [
      "api",
      "--hostname",
      "github.com",
      "--method",
      method,
      endpoint,
    ];
    if (body) args.push("--input", "-");
    const child = execFile(
      "gh",
      args,
      {
        windowsHide: true,
        timeout: 20000,
        maxBuffer: 4 * 1024 * 1024,
        env: {
          ...process.env,
          GH_PROMPT_DISABLED: "1",
          GH_PAGER: "cat",
          GH_DEBUG: "",
        },
      },
      (error, out, err) => {
        if (error) {
          if (method === "GET" && /HTTP 404\b/.test(err)) return resolve(null);
          return reject(
            Error(
              "GitHub could not complete the request. Check gh auth status, repository access and connection.",
            ),
          );
        }
        try {
          resolve(JSON.parse(out));
        } catch {
          reject(Error("GitHub returned an incomplete response."));
        }
      },
    );
    child.stdin?.on("error", () => {});
    child.stdin?.end(body ? JSON.stringify(body) : undefined);
  });

function sha(s: unknown) {
  if (typeof s !== "string" || !/^[a-f0-9]{40}$/.test(s))
    throw Error("Invalid GitHub revision.");
  return s;
}
function validateRepo(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^[-a-zA-Z0-9]{1,39}\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,99}$/.test(value)
  )
    throw Error("Enter a repository such as group/paper.");
  return value.toLowerCase();
}
// Inspect the default branch independently from the dedicated message branch.
// Do not turn commit prose, issue discussions or agent records into personal requests.
export async function revision(base: string, prior: unknown, api: GitApi) {
  const commits = await api(base + "/commits?per_page=1");
  const current = sha(commits?.[0]?.sha);
  const message = subject(commits?.[0]?.commit?.message);
  if (!prior || prior === current)
    return { current, files: [], partial: false };
  const diff = await api(base + "/compare/" + sha(prior) + "..." + current);
  if (
    !diff ||
    !["ahead", "identical"].includes(diff.status) ||
    !Array.isArray(diff.files)
  )
    return { current, files: [], partial: true };
  const files: string[] = [];
  let removed = false;
  for (const entry of diff.files) {
    for (const file of [entry.filename, entry.previous_filename]) {
      if (
        typeof file !== "string" ||
        /^(aw|\.github|archive|experiments|certificates|notebooks)\//i.test(
          file,
        )
      )
        continue;
      if (
        /\.(tex|bib|pdf|typ|docx|qmd)$/i.test(file) ||
        /^(PROGRESS|REVIEW)\.md$/.test(file) ||
        /(^|\/)(manuscript|drafts?|paper|research-note)\/.*\.md$/i.test(file)
      ) {
        if (entry.status === "removed" || file !== entry.filename)
          removed = true;
        else files.push(file);
        break;
      }
    }
  }
  return {
    current,
    subject: message,
    files: files.slice(0, 8),
    partial: removed || diff.files.length >= 300 || files.length > 8,
  };
}
function remoteFile(note: Note) {
  const stamp = note.at.replace(/[-:.]/g, "");
  return (
    "aw/updates/human/" +
    note.to +
    "/" +
    note.from +
    "/" +
    stamp +
    "." +
    encode(note).id +
    ".json"
  );
}
const cache = new Map<string, Note>();
// This path is deliberately independent of the personal-note branch and write APIs.
const detailsCache = new Map<
  string,
  Awaited<ReturnType<typeof describePush>>
>();
const setupCache = new Map<string, { until: number; enabled: boolean }>();
async function enabled(base: string, key: string, api: GitApi) {
  const previous = setupCache.get(key);
  if (previous && previous.until > Date.now()) return previous.enabled;
  const file = await api(base + "/contents/AGENTS.md");
  const active = !!(
    file?.type === "file" &&
    file.size <= 512000 &&
    file.encoding === "base64" &&
    /RESEARCH_INBOX\.md|awUpdates\.ts|research inbox|aw\/updates\/agent/i.test(
      Buffer.from(file.content, "base64").toString("utf8"),
    )
  );
  if (setupCache.size >= 1000)
    setupCache.delete(setupCache.keys().next().value!);
  setupCache.set(key, { enabled: active, until: Date.now() + 900000 });
  return active;
}
const isAgent = (path: string) => /^aw\/updates\/agent\//.test(path);
function subject(message: unknown) {
  return typeof message === "string"
    ? message.trim().split(/\r?\n/)[0].slice(0, 500)
    : "";
}
async function describePush(
  base: string,
  event: { before: string | null; after: string },
  api: GitApi,
) {
  const { before, after } = event;
  let change,
    tip,
    tipOnly = false;
  if (before) {
    const diff = await api(
      base + "/compare/" + before + "..." + after + "?per_page=1",
    ).catch(() => null);
    if (diff?.status === "ahead" && Array.isArray(diff.files)) {
      change = diff;
      tip = diff.commits?.find((c: any) => c.sha === after);
    } else tipOnly = true;
  }
  if (!tip) tip = await api(base + "/commits/" + after);
  if (tip?.sha !== after) throw Error("Missing commit");
  const raw = change?.files ?? tip.files;
  if (!Array.isArray(raw)) throw Error("Missing files");
  const partial = raw.length >= 300;
  const files: string[] = [];
  let writing = false,
    research = false;
  for (const f of raw) {
    if (typeof f?.filename !== "string") throw Error("Missing filename");
    if (
      isAgent(f.filename) &&
      (!f.previous_filename || isAgent(f.previous_filename))
    )
      continue;
    const path = isAgent(f.filename) ? f.previous_filename : f.filename;
    const previous =
      f.previous_filename && !isAgent(f.previous_filename)
        ? f.previous_filename
        : "";
    files.push(
      (previous && previous !== path ? previous + " → " : "") +
        path +
        (f.status === "removed" ? " (removed)" : ""),
    );
    if (
      /\.(tex|bib|pdf|typ|docx|qmd)$/i.test(path) ||
      /(^|\/)(manuscript|drafts?|paper|research-note)\//i.test(path)
    )
      writing = true;
    else if (
      /\.(lean|ipynb|py|r|jl|csv|parquet|npz)$/i.test(path) ||
      /(^|\/)(experiments?|research|notebooks|proofs?|certificates|math)\//i.test(
        path,
      )
    )
      research = true;
  }
  const message = tip.commit?.message;
  const explicit =
    typeof message === "string" &&
    /^Aw-Category: (writing|research|both)\s*$/im.exec(message);
  const labels = explicit
    ? explicit[1].toLowerCase() === "both"
      ? ["Writing", "Research"]
      : [/^writing$/i.test(explicit[1]) ? "Writing" : "Research"]
    : [...(writing ? ["Writing"] : []), ...(research ? ["Research"] : [])];
  return {
    subject: subject(message),
    origin:passOrigin(message,raw.filter((f:any)=>f.status==="added").map((f:any)=>f.filename),
      !tipOnly&&(!change||change.total_commits===1)),
    files,
    labels,
    partial,
    tipOnly,
    commits: change?.total_commits ?? 1,
    agentOnly: raw.length > 0 && files.length === 0,
  };
}

// Agent inbox is CLI-only. No branch writes, issue reads or human recipients.
export async function agentInbox(
  repository: string,
  topic: string,
  limit: number,
  api: GitApi = github,
) {
  const repo = validateRepo(repository),
    base = "repos/" + repo;
  if (topic) name(topic);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw Error("Limit must be 1–100.");
  const info = await api(base);
  if (info?.full_name?.toLowerCase() !== repo)
    throw Error("Check repository access.");
  const entries = await api(base + "/contents/aw/updates/agent");
  if (entries === null) return { repo, rows: [], invalid: 0, total: 0 };
  if (!Array.isArray(entries) || entries.length >= 1000)
    throw Error("Use a local checkout for this inbox.");
  const files = entries
    .filter(
      (f) =>
        f.type === "file" &&
        f.name.endsWith(".json") &&
        (!topic || f.name.split(".")[1] === topic),
    )
    .sort((a, b) => (a.name < b.name ? 1 : -1));
  const rows: (Note & { id: string })[] = [];
  let invalid = 0;
  for (const file of files.slice(0, limit)) {
    if (
      file.size > 16384 ||
      !/^\d{8}T\d{9}Z\.[a-z0-9_-]+\.[a-f0-9]{64}\.json$/.test(file.name)
    ) {
      invalid++;
      continue;
    }
    const blob = await api(base + "/git/blobs/" + sha(file.sha));
    try {
      const bytes = Buffer.from(blob.content, "base64");
      const note = make("agent", JSON.parse(bytes.toString()));
      const expected = encode(note);
      if (expected.file !== file.path || !expected.bytes.equals(bytes))
        throw Error();
      rows.push({ ...note, id: expected.id });
    } catch {
      invalid++;
    }
  }
  return { repo, rows, invalid, total: files.length };
}

export async function watchActivity(input: any, api: GitApi = github, indexHome?:string) {
  const repo = validateRepo(input.repo),
    base = "repos/" + repo;
  const [account, info] = await Promise.all([api("user"), api(base)]);
  if (
    !account?.login ||
    info?.full_name?.toLowerCase() !== repo ||
    !Number.isSafeInteger(info.id) ||
    !info.default_branch
  )
    throw Error("Check repository access and the repository name.");
  const user = name(account.login.toLowerCase()),
    identity = String(info.id);
  if (
    (input.user !== undefined && input.user !== user) ||
    (input.identity !== undefined && input.identity !== identity)
  )
    throw Error(
      "The account or repository changed. Remove this watch and add it again.",
    );
  const all = input.all === true;
  const branchName = String(info.default_branch);
  const items = await api(
    base +
      "/activity?per_page=100&direction=desc" +
      (all ? "" : "&ref=" + encodeURIComponent("refs/heads/" + branchName)),
  );
  if (!Array.isArray(items))
    throw Error("GitHub activity is unavailable for this repository.");
  const cursor = String(items[0]?.id ?? "empty");
  const index = items.findIndex((i) => String(i.id) === input.seen);
  const first = input.seen === undefined;
  const gap =
    !first && index < 0 && (input.seen !== "empty" || items.length === 100);
  const events = [],own=[];
  for (const [position, item] of items.entries()) {
    if (
      ![
        "push",
        "force_push",
        "pr_merge",
        "merge_queue_merge",
        "branch_creation",
      ].includes(item.activity_type) ||
      !item.ref?.startsWith("refs/heads/") ||
      item.ref === "refs/heads/" + branch ||
      (!all && item.ref !== "refs/heads/" + branchName) ||
      item.actor?.type === "Bot" ||
      !item.actor?.login ||
      /\[bot\]$/i.test(item.actor.login) ||
      !/^[0-9a-f]{40}$/.test(item.after) ||
      /^0+$/.test(item.after)
    )
      continue;
    const before =
      /^[0-9a-f]{40}$/.test(item.before) && !/^0+$/.test(item.before)
        ? item.before
        : null;
    (item.actor.login.toLowerCase()===user?own:events).push({
      id: String(item.id),
      actor: item.actor.login,
      ref: item.ref.slice(11),
      kind: item.activity_type,
      at: item.timestamp,
      after: item.after,
      before,
      fresh: !first && (index < 0 || position < index),
    });
  }
  if (input.mail === true) {
    const key = [repo, identity, user].join(":");
    const aw = events.length
      ? await enabled(base, key, api).catch(() => false)
      : false;
    const take = Math.min(
      100,
      Math.max(
        3,
        Math.min(10, events.filter((event) => event.fresh).length),
        Number.isInteger(input.take) ? input.take : 3,
      ),
    );
    const saved=indexHome?await readPasses(repo,indexHome).catch(()=>undefined):undefined;
    const prior=saved?.index?.identity===identity&&saved.index.user===user?saved.index.rows:[];
    // Include own pushes for agent lookup, never for human notifications.
    const self=indexHome?own.slice(0,3).filter(e=>!prior.some(p=>p.after===e.after&&p.ref===e.ref)):[];
    const selected = [...events.slice(0, take),...self];
    const passes:PassEntry[]=[];
    const rows = [];
    for (let i = 0; i < selected.length; i += 3) {
      const page = await Promise.all(
        selected.slice(i, i + 3).map(async (event) => {
          const cacheKey = [key, event.before, event.after].join(":");
          try {
            let detail = detailsCache.get(cacheKey);
            if (!detail) {
              detail = await describePush(base, event, api);
              if (detailsCache.size >= 400)
                detailsCache.delete(detailsCache.keys().next().value!);
              detailsCache.set(cacheKey, detail);
            }
            if(indexHome)passes.push({after:event.after,before:event.before,ref:event.ref,at:event.at,
              actor:event.actor,origin:detail.origin,agentOnly:detail.agentOnly,commits:detail.commits,
              files:detail.files.slice(0,16).map(p=>p.slice(0,200)),
              partial:detail.partial||detail.tipOnly||detail.files.length>16||detail.files.some(p=>p.length>200)});
            if (detail.agentOnly||self.includes(event)) return null;
            return { ...event, ...detail, labels: aw ? detail.labels : [] };
          } catch {
            if(self.includes(event))return null;
            return { ...event, unavailable: true, files: [], labels: [] };
          }
        }),
      );
      rows.push(...page.filter((x) => x !== null));
    }
    if(indexHome)await updatePasses(indexHome,repo,identity,user,passes).catch(()=>{console.warn("Could not cache local pass history for "+repo)});
    return {
      repo,
      identity,
      user,
      all,
      branchName,
      cursor,
      gap,
      aw,
      events: rows,
      activityIds: events.map(event=>event.id),
      hiddenFreshIds: events.slice(take).filter(event=>event.fresh).map(event=>event.id),
      more: events.length > take,
      remainingFresh: events.slice(take).some((e) => e.fresh),
    };
  }
  return { repo, identity, user, all, branchName, cursor, gap, events };
}
export async function exchange(input: any, api: GitApi = github) {
  const repo = validateRepo(input.repo),
    base = "repos/" + repo;
  if (!["read", "preview", "send"].includes(input.action))
    throw Error("Unknown request.");
  const [account, info] = await Promise.all([api("user"), api(base)]);
  if (
    !info?.private ||
    info.full_name?.toLowerCase() !== repo ||
    info.default_branch === branch ||
    !Number.isSafeInteger(info.id)
  )
    throw Error(
      "Choose an accessible private repository with a separate main branch.",
    );
  const user = name(account?.login?.toLowerCase());
  if (input.user !== undefined && input.user !== user)
    throw Error("GitHub account changed. Disconnect and reconnect.");
  const identity = String(info.id);
  if (input.identity !== undefined && input.identity !== identity)
    throw Error("Repository changed. Reconnect before continuing.");
  const ref = await api(base + "/git/ref/heads/" + branch);
  const head = ref === null ? "" : sha(ref.object.sha);
  if (input.action === "read") {
    const version = await revision(base, input.baseline, api).catch(() => null);
    if (!head) return { user, identity, head, version, rows: [], invalid: 0 };
    if (!input.before && input.head === head)
      return { user, identity, head, version, unchanged: true };
    const tree = await api(base + "/git/trees/" + head + "?recursive=1");
    if (!tree || tree.truncated || !Array.isArray(tree.tree))
      throw Error("Could not read the full inbox.");
    const rows = [];
    let invalid = 0;
    const addressed: {
      cursor: string;
      key: string;
      entry: { path: string; sha: string };
    }[] = [];
    for (const entry of tree.tree) {
      if (entry.type === "tree") continue;
      const match =
        /^aw\/updates\/human\/([a-z0-9_-]{1,63})\/([a-z0-9_-]{1,63})\/(\d{8}T\d{9}Z\.([a-f0-9]{64})\.json)$/.exec(
          entry.path,
        );
      if (!match || entry.mode !== "100644" || entry.size > 16384) {
        invalid++;
        continue;
      }
      if (match[1] !== user && match[2] !== user) continue;
      if (input.before && match[3] >= input.before) continue;
      addressed.push({ cursor: match[3], key: match[4], entry });
    }
    addressed.sort((a, b) =>
      a.cursor < b.cursor ? 1 : a.cursor > b.cursor ? -1 : 0,
    );
    const page = addressed.slice(0, 20);
    const next =
      addressed.length > page.length ? page.at(-1)?.cursor : undefined;
    for (const { entry, key } of page) {
      const token = repo + "/" + identity + "/" + sha(entry.sha);
      let note = cache.get(token);
      if (!note) {
        const blob = await api(base + "/git/blobs/" + entry.sha);
        if (!blob || blob.encoding !== "base64")
          throw Error("Could not load a note. Refresh to try again.");
        try {
          const bytes = Buffer.from(blob.content, "base64");
          const parsed = make("human", JSON.parse(bytes.toString()));
          const encoded = encode(parsed);
          if (!encoded.bytes.equals(bytes) || remoteFile(parsed) !== entry.path)
            throw Error();
          note = parsed;
          cache.set(token, note);
          if (cache.size > 2000) cache.delete(cache.keys().next().value!);
        } catch {
          invalid++;
          continue;
        }
      }
      if (remoteFile(note) !== entry.path) {
        invalid++;
        continue;
      }
      if (note.to === user || note.from === user) rows.push({ ...note, key });
    }
    return { user, identity, head, version, rows, invalid, next };
  }
  if (!info.permissions?.push)
    throw Error("Sending needs write access to this private repository.");
  if (input.note?.from !== user)
    throw Error("Reconnect with the sender’s GitHub account.");
  const note = make("human", input.note),
    { bytes, id } = encode(note),
    file = remoteFile(note);
  const membership = await api(
    base + "/collaborators/" + note.to + "/permission",
  );
  if (
    !membership?.user?.login ||
    membership.user.login.toLowerCase() !== note.to ||
    !["admin", "maintain", "write", "triage", "read"].includes(
      membership.permission,
    )
  )
    throw Error(
      "Could not verify this recipient’s repository access. Check their username.",
    );
  const review = createHash("sha256")
    .update([identity, repo, user, branch, id].join("/"))
    .digest("hex");
  if (input.action === "preview") return { review, first: !head };
  if (input.review !== review)
    throw Error("The note or destination changed. Review it again.");
  // A retry can only confirm the same immutable note, never replace an existing file.
  const path = base + "/contents/" + file + "?ref=" + branch;
  async function confirmed() {
    const existing = await api(path);
    if (!existing) return false;
    if (
      existing.type !== "file" ||
      !Buffer.from(existing.content ?? "", "base64").equals(bytes)
    )
      throw Error("A conflicting file was preserved.");
    return true;
  }
  if (head && (await confirmed())) return { verified: true, id };
  const prior = head ? await api(base + "/git/commits/" + head) : null;
  if (head && !prior?.message?.startsWith("Aw inbox v1 · "))
    throw Error("The inbox branch has unrelated history. Nothing was changed.");
  const tree = await api(base + "/git/trees", "POST", {
    ...(head ? { base_tree: sha(prior.tree.sha) } : {}),
    tree: [
      { path: file, mode: "100644", type: "blob", content: bytes.toString() },
    ],
  });
  const commit = await api(base + "/git/commits", "POST", {
    message: "Aw inbox v1 · " + id.slice(0, 12),
    tree: sha(tree.sha),
    parents: head ? [head] : [],
  });
  try {
    if (head)
      await api(base + "/git/refs/heads/" + branch, "PATCH", {
        sha: sha(commit.sha),
        force: false,
      });
    else
      await api(base + "/git/refs", "POST", {
        ref: "refs/heads/" + branch,
        sha: sha(commit.sha),
      });
  } catch {
    if (await confirmed()) return { verified: true, id };
    throw Error(
      "Delivery unconfirmed. Retry this same note to reconcile concurrent changes.",
    );
  }
  if (!(await confirmed()))
    throw Error("Delivery unconfirmed. Retry this same note to check it.");
  return { verified: true, id };
}

export async function inboxEndpoint(req: IncomingMessage, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  const host = req.headers.host ?? "";
  if (
    !/^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host) ||
    req.headers.origin !== "http://" + host ||
    req.method !== "POST" ||
    req.headers["content-type"] !== "application/json" ||
    req.headers["sec-fetch-site"] !== "same-origin" ||
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
      req.socket.remoteAddress ?? "",
    )
  ) {
    res.writeHead(403).end(JSON.stringify({ error: "Use the local inbox." }));
    return;
  }
  try {
    let raw = "";
    req.setEncoding("utf8");
    for await (const part of req) {
      raw += part;
      if (raw.length > 20000) throw Error("Request too large.");
    }
    const input = JSON.parse(raw);
    if(input.action==="markers"){
      const {inboxMarkers}=await import("./inboxMarkers.ts");
      res.end(JSON.stringify(inboxMarkers(input)));
      return;
    }
    res.end(JSON.stringify(input.action==="watch"?await watchActivity(await watchScope(input),github,installation):await exchange(input)));
  } catch (e) {
    res.writeHead(400).end(JSON.stringify({ error: (e as Error).message }));
  }
}
