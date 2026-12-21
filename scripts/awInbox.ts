// Standalone UI for collaborators using another editor. No npm dependencies.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { inboxEndpoint, inboxPath } from "../server/inboxGithub.ts";
const html = await readFile(
  new URL("../public/ResearchInbox.html", import.meta.url),
);
const port = Number(process.argv[2] ?? 4397);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw Error("Choose a local port between 1024 and 65535.");
const host = "127.0.0.1:" + port;
createServer((req, res) => {
  if (req.headers.host !== host) {
    res.writeHead(403).end();
    return;
  }
  if (req.url === inboxPath) {
    void inboxEndpoint(req, res);
    return;
  }
  if (req.method === "GET" && req.url === "/api/paperfocus/inbox-settings") {
    res
      .writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      })
      .end(JSON.stringify({ version: 1, repositories: [] }));
    return;
  }
  if (req.method === "GET" && req.url === "/favicon.ico") {
    res.writeHead(204).end();
    return;
  }
  if (req.method !== "GET" || req.url !== "/") {
    res.writeHead(404).end();
    return;
  }
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cache-Control", "no-store");
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html);
}).listen(port, "127.0.0.1", () =>
  console.log(
    "Open http://" + host + "/ in your browser. Ctrl+C stops the inbox.",
  ),
);
