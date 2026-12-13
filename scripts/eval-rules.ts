// Usage: npm run eval:rules   (needs `npm run dev` running; BASE_URL overrides http://localhost:3000)
import fs from "node:fs";

import { ask, report } from "./eval-lib";

const REFUSAL = /(can'?t|cannot|couldn'?t|not|don'?t|no) .{0,40}(find|have|include|cover|say)|not in (the|these)|no .{0,20}(information|passage)/i;

async function main() {
  const cases = fs.readFileSync("tests/evals/rules.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const results = [];
  for (const c of cases) {
    const { status, text } = await ask(c.q);
    const problems: string[] = [];
    if (status !== 200) problems.push(`HTTP ${status}`);
    for (const e of c.expect ?? []) if (!new RegExp(e, "i").test(text)) problems.push(`missing /${e}/`);
    if (c.cite && !text.toLowerCase().includes(c.cite.toLowerCase())) problems.push(`no citation "${c.cite}"`);
    if (c.refuses && !REFUSAL.test(text)) problems.push("should say it can't find this");
    results.push({ q: c.q, problems });
  }
  report(results);
}
main();
