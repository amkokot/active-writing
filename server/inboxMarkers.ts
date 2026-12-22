import {DatabaseSync} from "node:sqlite";
import {mkdirSync} from "node:fs";
import {join} from "node:path";
import {homedir} from "node:os";
import {createHash} from "node:crypto";
import {installation} from "./passIndex.ts";

// Project windows run on separate ports. Keep only opaque read markers in
// the local user profile, outside the watched and synced project trees.
const folder=join(homedir(),".active-writing","inbox",createHash("sha256").update(installation).digest("hex").slice(0,20));
export function inboxMarkers(input:{since?:number;marks?:[string,boolean][]},home=folder){
  const {since=0,marks=[]}=input;
  if(!Number.isSafeInteger(since)||since<0||!Array.isArray(marks)||marks.length>110||
    marks.some(m=>!Array.isArray(m)||m.length!==2||typeof m[0]!=="string"||!/^[a-f0-9]{64}$/.test(m[0])||typeof m[1]!=="boolean"))
    throw Error("Invalid inbox markers.");
  mkdirSync(home,{recursive:true,mode:0o700});
  const db=new DatabaseSync(join(home,"seen.sqlite"));
  try{
    db.exec("PRAGMA busy_timeout=250; CREATE TABLE IF NOT EXISTS markers(seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE, seen INTEGER)");
    if(marks.length){
      db.exec("BEGIN IMMEDIATE");
      const add=db.prepare("INSERT OR REPLACE INTO markers(id,seen) VALUES(?,?)");
      for(const [id,value] of marks)add.run(id,Number(value));
      db.exec("DELETE FROM markers WHERE seq <= (SELECT seq FROM markers ORDER BY seq DESC LIMIT 1 OFFSET 4096); COMMIT");
    }
    return {markers:db.prepare("SELECT seq,id,seen FROM markers WHERE seq>? ORDER BY seq").all(since)};
  }finally{db.close()}
}
