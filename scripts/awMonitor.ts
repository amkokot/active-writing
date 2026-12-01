/** Optional experiment observation, without starting Aw or requiring a conversation. */
import path from "node:path";
import { monitorDirectory, readExperimentMonitor } from "../server/experimentMonitor.ts";
const args = process.argv.slice(2), command = args.shift(), flags: Record<string, string> = {};
for (let i = 0; i < args.length; i += 2) {
  if (!["--workspace", "--project"].includes(args[i]) || !args[i + 1] || args[i + 1].startsWith("--")) throw new Error("Use info|list --workspace HOME --project ID");
  flags[args[i].slice(2)] = args[i + 1];
}
if (!["info", "list"].includes(command ?? "") || !flags.workspace || !flags.project) throw new Error("Use info|list --workspace HOME --project ID. No server or simulation is started.");
const workspace = path.resolve(flags.workspace), projectId = flags.project;
if (command === "list") console.log(JSON.stringify(await readExperimentMonitor(workspace, projectId), null, 2));
else console.log(JSON.stringify({ directory: await monitorDirectory(workspace, projectId),
  pythonHelper: path.resolve(import.meta.dirname, "../server/aw_monitor.py"),
  wrapper: path.resolve(import.meta.dirname, "awWatch.py"),
  note: "Use the wrapper for an already-authorized new command, or the helper inside the simulation. Do not restart a running job just to instrument it. No execution permission is granted." }, null, 2));
