import { parseArgs } from "node:util";
import { realpath } from "node:fs/promises";
import { list, make, name, save } from "../server/collaboration.ts";

async function run() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      repo: { type: "string" },
      github: { type: "string" },
      from: { type: "string" },
      title: { type: "string" },
      body: { type: "string" },
      at: { type: "string" },
      source: { type: "string" },
      topic: { type: "string" },
      limit: { type: "string" },
    },
  });
  const [action] = positionals;
  if (
    action === "inbox" &&
    values.github &&
    positionals.length === 1 &&
    !values.repo
  ) {
    const { agentInbox } = await import("../server/inboxGithub.ts");
    return agentInbox(
      values.github,
      values.topic ?? "",
      Number(values.limit ?? 10),
    );
  }
  if (values.github)
    throw Error("Use inbox --github OWNER/REPO to read the agent inbox.");
  if (
    (!values.repo && action !== "draft") ||
    positionals.length !== 1 ||
    !["list", "inbox", "handoff", "post", "draft"].includes(action)
  )
    throw Error(
      "awUpdates.ts inbox --github OWNER/REPO or --repo CHECKOUT [--topic ID] [--limit N]. handoff --repo CHECKOUT --from AGENT --topic ID --title TITLE --body TEXT [--at ISO]. Also list|post --repo CHECKOUT, or draft. Post is agent-only. Draft returns text for the requesting person and never sends.",
    );
  const root = values.repo ? await realpath(values.repo) : "";
  if (action === "handoff") {
    const note = make("agent", {
      ...values,
      kind: "result",
      at: values.at || new Date().toISOString(),
    });
    const result = await save(root, note);
    return {
      ...result,
      at: note.at,
      commitSubject: "Update agent inbox",
      next: "Include this file in the next authorized commit. No message was sent.",
    };
  }
  if (action === "list" || action === "inbox") {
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
