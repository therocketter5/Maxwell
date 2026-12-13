export const BASE = process.env.BASE_URL ?? "http://localhost:3000";

export async function ask(q: string): Promise<{ status: number; text: string }> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${BASE}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: q }] }),
    });
    const text = await res.text();
    if (res.status === 429 && attempt < 8) { await new Promise((r) => setTimeout(r, 20000)); continue; } // free models rate-limit
    return { status: res.status, text };
  }
}

export function report(results: { q: string; problems: string[] }[]) {
  for (const r of results) console.log(`${r.problems.length ? "FAIL" : "PASS"}  ${r.q}${r.problems.length ? "\n      " + r.problems.join("; ") : ""}`);
  const failed = results.filter((r) => r.problems.length).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
}
