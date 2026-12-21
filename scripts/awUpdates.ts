import { parseArgs } from "node:util";
import { realpath } from "node:fs/promises";
import { list, make, name, save } from "../server/collaboration.ts";

async function run() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      repo: { type: "string" },
      topic: { type: "string" },
      limit: { type: "string" },
    },
  });
  const [action] = positionals;
  if (
    (!values.repo && action !== "draft") ||
    positionals.length !== 1 ||
    !["list", "post", "draft"].includes(action)
  )
    throw Error(
      "awUpdates.ts list|post --repo CHECKOUT [--topic ID] [--limit N], or draft. Post is agent-only. Draft returns text for the requesting person and never sends.",
    );
  const root = values.repo ? await realpath(values.repo) : "";
  if (action === "list") {
    const limit = Number(values.limit ?? 20);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw Error("Limit must be 1–100.");
    const { rows, invalid, total } = await list(
      root,
      "agent",
      "",
      values.topic ? name(values.topic) : "",
      limit,
    );
    return { invalid, total, rows };
  }
  let raw = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    raw += chunk;
    if (raw.length > 16384) throw Error("Input too large.");
  }
  const input = JSON.parse(raw);
  if (action === "draft") {
    const note = make("human", input);
    return { format: "aw-human-draft-v1", note };
  }
  if (input.to || input.lane === "human")
    throw Error(
      "Post only coordinates agents. A human must direct a personal note.",
    );
  return save(root, make("agent", input));
}
run()
  .then((result) => {
    if (result) console.log(JSON.stringify(result));
  })
  .catch((error) => {
    console.error(JSON.stringify({ error: error.message }));
    process.exitCode = 1;
  });
