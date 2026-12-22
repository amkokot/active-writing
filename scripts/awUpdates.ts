import { parseArgs } from "node:util";
import { realpath } from "node:fs/promises";
import { list, make, name, save } from "../server/collaboration.ts";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {installation,readPasses} from "../server/passIndex.ts";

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
      offline: { type:"boolean" },
      refresh: { type:"boolean" },
    },
  });
  const [action] = positionals;
  if(action==="passes"&&positionals.length===1){
    if(!!values.github===!!values.repo||values.offline&&values.refresh)throw Error("Choose --github OWNER/REPO or --repo CHECKOUT. Use --offline or --refresh.");
    let repo=values.github;
    if(values.repo){
      const {stdout}=await promisify(execFile)("git",["remote","get-url","origin"],{cwd:await realpath(values.repo),windowsHide:true,timeout:5000});
      repo=/^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(stdout.trim())?.[1];
    }
    if(!repo)throw Error("Use --github OWNER/REPO for this project.");
    repo=repo.toLowerCase();
    const limit=Number(values.limit??10);
    if(!Number.isInteger(limit)||limit<1||limit>60)throw Error("Choose 1–60 entries.");
    let {file,index}=await readPasses(repo);
    let status="cached";
    if(!values.offline&&(values.refresh||!index||Date.now()-Date.parse(index.checked)>180000)){
      const {watchActivity}=await import("../server/inboxGithub.ts");
      try{
        const check=await watchActivity({repo,mail:true,take:Math.min(limit,10)},undefined,installation);
        const result=await readPasses(repo);
        if(!result.index||result.index.identity!==check.identity||result.index.user!==check.user)throw Error("Pass index unavailable.");
        index=result.index;
        status=check.events.some(e=>"unavailable" in e)?"partial":"checked";
      }catch(e){if(!index)throw e;status="offline · cached only"}
    }
    return {file,status:index?status:"no cached check",repo,checked:index?.checked,rows:index?.rows.slice(0,limit)??[]};
  }
  if (
    action === "inbox" &&
    values.github &&
    positionals.length === 1 &&
    !values.repo
  ) {
    const { agentInbox,watchActivity } = await import("../server/inboxGithub.ts");
    const inbox=await agentInbox(
      values.github,
      values.topic ?? "",
      Number(values.limit ?? 10),
    );
    const previous=await readPasses(inbox.repo).catch(()=>undefined);
    if(!previous?.index||Date.now()-Date.parse(previous.index.checked)>180000)
      await watchActivity({repo:inbox.repo,mail:true},undefined,installation).catch(()=>{});
    return inbox;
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
