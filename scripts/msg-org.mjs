#!/usr/bin/env node
// 这条消息是哪个组织的（1.3-AT.8，CR-613）：从 OpenMax 组件写在消息头里的 `<org-context org-id="…"/>` 取组织 id，给 `wf` 的 WF_ORG。
// 用法：node msg-org.mjs < 收到的整条消息
// 只认消息头：从第一行起、到正文（`<current-message>`）开始之前，独占一行的第一个 `<org-context org-id="…"/>`。
// 正文里的 `<`、`>` 组件已转义，写不出这一行；就算有人在正文里写了也不认（只看正文之前）。
// 正文之前还有别人写的字：`<replying-to>` 里引的那句、`<group-context>` / `<thread-context>` 里的群消息，组件也用 escapeXml 转义了
// （openmax 组件 src/lib/message.js 的 formatContextLine 和 replying-to 那段）。防伪造靠这一条：组件改这几块的写法时要一起看这里。
// 退出码：0 印出组织 id；2 消息头里没有（这条不是从 OpenMax 来的，或组件没带组织）——不猜，照 SKILL.md 第 0 节办。
import fs from "node:fs";
import path from "node:path";

const ORG_LINE = /^<org-context org-id="([^"<>&\s]+)"\/>$/;
const BODY_START = "<current-message>";

export function msgOrg(text) {
  for (const raw of String(text).split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (line.trim() === BODY_START) return null;
    const m = ORG_LINE.exec(line);
    if (m) return m[1];
  }
  return null;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const org = msgOrg(fs.readFileSync(0, "utf8"));
  if (!org) {
    console.error("消息头里没有 <org-context org-id=…/>：不是从 OpenMax 来的，或组件没带组织；不猜 WF_ORG");
    process.exit(2);
  }
  process.stdout.write(`${org}\n`);
}
