import { createHash } from "node:crypto";
import { readdir, readFile, lstat } from "node:fs/promises";
import { mkdir, link, unlink, writeFile, realpath } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

// All path components come from fixed channels, validated IDs or a content hash.
async function directory(root: string, relative: string, create = false) {
  let here = await realpath(root);
  for (const part of relative.split("/")) {
    here = path.join(here, part);
    if (create)
      await mkdir(here).catch((e) => {
        if (e.code !== "EEXIST") throw e;
      });
    if (!(await lstat(here)).isDirectory())
      throw Error("Use ordinary update folders without links.");
  }
  return here;
}

export const kinds = {
  agent: ["claim", "progress", "result", "release", "correction", "blocked"],
  human: ["review", "decision", "correction", "reply", "reading"],
};
export type Lane = keyof typeof kinds;
export function name(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^(?!con$|prn$|aux$|nul$|(?:com|lpt)[1-9]$)[a-z0-9][a-z0-9_-]{0,62}$/.test(
      value,
    )
  )
    throw Error("Use a short lowercase identifier.");
  return value;
}
function line(value: unknown, limit: number) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > limit ||
    /[\x00-\x09\x0b-\x1f]/.test(value)
  )
    throw Error("Check required text and length limits.");
  return value;
}
export function make(lane: Lane, input: any) {
  if (!kinds[lane].includes(input.kind) || (input.lane && input.lane !== lane))
    throw Error("Invalid channel or update kind.");
  const to = lane === "human" ? name(input.to) : "";
  if (lane === "human" && to === input.from)
    throw Error("Choose another recipient.");
  const source = input.source || "";
  if (
    source &&
    !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(blob|commit|issues|pull)\/[A-Za-z0-9_./#-]+$/.test(
      line(source, 600),
    )
  )
    throw Error("Use a GitHub file, commit, issue or pull request link.");
  return {
    version: 1,
    lane,
    from: name(input.from),
    to,
    topic: name(input.topic),
    kind: String(input.kind),
    title: line(input.title, 140),
    body: line(input.body, 2400),
    source,
    at: new Date(line(input.at, 40)).toISOString(),
  };
}
export type Note = ReturnType<typeof make>;
export function encode(note: Note) {
  const bytes = Buffer.from(JSON.stringify(note) + "\n");
  const id = createHash("sha256").update(bytes).digest("hex");
  return {
    bytes,
    id,
    file:
      "aw/updates/" +
      note.lane +
      "/" +
      (note.to
        ? note.to + "/"
        : note.at.replace(/[-:.]/g, "") + "." + note.topic + ".") +
      id +
      ".json",
  };
}
async function load(root: string, file: string) {
  const target = path.join(
    await directory(root, path.posix.dirname(file)),
    path.posix.basename(file),
  );
  const stat = await lstat(target);
  if (!stat.isFile() || stat.size > 16384) throw Error("Oversized update.");
  return Buffer.from((await readFile(target, "utf8")).replace(/\r\n/g, "\n"));
}
export async function save(root: string, note: Note) {
  if (note.lane !== "agent" || note.to)
    throw Error("Agent tools cannot save personal notes.");
  const { bytes, id, file } = encode(make("agent", note));
  const dir = await directory(root, path.posix.dirname(file), true);
  const tmp = path.join(dir, ".draft-" + randomUUID());
  await writeFile(tmp, bytes, { flag: "wx", mode: 0o600 });
  try {
    await link(tmp, path.join(dir, path.posix.basename(file)));
  } catch (error) {
    if (!(await load(root, file).catch(() => undefined))?.equals(bytes))
      throw error;
  } finally {
    await unlink(tmp);
  }
  return { saved: true, id, file };
}
export async function list(
  root: string,
  lane: Lane,
  user = "",
  topic = "",
  limit = 100,
) {
  const dir = "aw/updates/" + lane + (lane === "human" ? "/" + name(user) : "");
  const files = await directory(root, dir)
    .then((folder) => readdir(folder))
    .catch((e) => {
      if (e.code === "ENOENT") return [] as string[];
      throw e;
    });
  const rows = [];
  let invalid = 0;
  // Filter metadata first. Listing a busy topic never reads all historical bodies.
  const selected = files.filter(
    (f) => f.endsWith(".json") && (!topic || f.split(".")[1] === topic),
  );
  selected.sort().reverse();
  for (const file of selected) {
    if (lane === "agent" && rows.length >= limit) break;
    if (!file.endsWith(".json")) continue;
    try {
      if (
        !(
          lane === "agent"
            ? /^\d{8}T\d{9}Z\.[a-z0-9_-]{1,63}\.[a-f0-9]{64}\.json$/
            : /^[a-f0-9]{64}\.json$/
        ).test(file)
      )
        throw Error();
      const path = dir + "/" + file;
      const bytes = await load(root, path);
      const note = make(lane, JSON.parse(bytes.toString()));
      const expected = encode(note);
      if (expected.file !== path || !expected.bytes.equals(bytes))
        throw Error();
      if (!topic || topic === note.topic)
        rows.push({ ...note, id: expected.id });
    } catch {
      invalid++;
    }
  }
  rows.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
  return { rows, invalid, total: selected.length };
}
