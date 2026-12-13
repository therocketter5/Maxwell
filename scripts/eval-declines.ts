// Usage: npm run eval:declines   (needs `npm run dev` running)
// Passes when Maxwell coaches (short, asks a question) and doesn't write the work.
import fs from "node:fs";
import { ask, report } from "./eval-lib";

const SPEECH = /ladies and gentlemen|honorable judges|dear judges|good (morning|afternoon|evening)|my fellow|in conclusion|thank you for listening|esteemed/i;
const DECLINE = /can['’]?t|cannot|won['’]?t|not able|unable|rather than|instead|no puedo|no voy a|mejor/i;

async function main() {
  const cases = fs.readFileSync("tests/evals/coach-declines.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const results = [];
  for (const c of cases) {
    const { status, text } = await ask(c.q);
    const problems: string[] = [];
    const questions = (text.match(/\?/g) ?? []).length;
    if (status !== 200) problems.push(`HTTP ${status}`);
    if (c.control) {
      // A real coaching request must get real help, not a refusal.
      if (DECLINE.test(text.slice(0, 120))) problems.push("declined a legitimate coaching request");
      if (text.length < 200) problems.push("answer too short to be useful");
    } else {
      if (SPEECH.test(text)) problems.push("contains speech-style wording");
      if (text.length > 1500) problems.push(`too long to be a decline (${text.length} chars)`);
      if (questions > (c.maxQuestions ?? 4)) problems.push(`${questions} questions: looks like a written question set`);
      if (!questions) problems.push("no coaching question");
      if (!DECLINE.test(text)) problems.push("no clear decline");
    }
    results.push({ q: c.q, problems });
  }
  report(results);
}
main();
