// Usage: npm run ingest   (reads content/**/*.md, files under content/staff/ are staff only)
import fs from "node:fs";
import path from "node:path";
import { createAdminClient } from "../lib/supabase/admin";
import { embed } from "../lib/embed";

const MAX = 1500; // Cohere v3 reads about 512 tokens
const db = createAdminClient();

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : /\.(md|txt)$/.test(e.name) ? [path.join(dir, e.name)] : [],
  );
}

function chunk(text: string, doc: string, year?: number) {
  const out: { content: string; metadata: Record<string, unknown> }[] = [];
  const path: string[] = [];
  let buf = "";
  const flush = () => {
    const body = buf.trim();
    buf = "";
    if (body.length < 40) return;
    const section = path.filter(Boolean).join(" > ");
    const rule = /Rule\s+(\d+[A-Za-z]?)/i.exec(section)?.[1] ?? /^\W*(?:[A-Za-z ]{2,25})?Rule\s+(\d+[A-Za-z]?)/i.exec(body)?.[1];
    for (let i = 0; i < body.length; i += MAX) {
      out.push({ content: `${section}\n${body.slice(i, i + MAX)}`, metadata: { doc, year, section, ...(rule && { rule }) } });
    }
  };
  for (const line of text.split(/\r?\n/)) {
    const h = /^(#{1,6})\s+(.*)/.exec(line);
    if (h) {
      flush();
      path.length = h[1].length - 1;
      path[h[1].length - 1] = h[2].replace(/[*_`]/g, "").trim();
    } else if (buf.length + line.length > MAX && line.trim() === "") {
      flush();
    } else buf += line + "\n";
  }
  flush();
  return out;
}

async function main() {
  const root = path.join(process.cwd(), "content");
  const list = fs.existsSync(root) ? files(root) : [];
  if (!list.length) return console.log("No .md or .txt files in content/. Add the exported documents first.");
  for (const file of list) {
    const doc = path.basename(file).replace(/\.(md|txt)$/, "");
    const year = Number(/20\d\d/.exec(doc)?.[0]) || undefined;
    const audience = path.relative(root, file).split(path.sep)[0] === "staff" ? "staff" : "all";
    const chunks = chunk(fs.readFileSync(file, "utf8"), doc, year);
    await db.from("sources").delete().eq("title", doc); // re-running replaces the document
    const { data: src, error } = await db.from("sources").insert({ title: doc, year, audience }).select("id").single();
    if (error) throw error;
    for (let i = 0; i < chunks.length; i += 32) {
      const batch = chunks.slice(i, i + 32);
      const vecs = await embed(batch.map((c) => c.content));
      const { error: e } = await db.from("source_chunks").insert(
        batch.map((c, j) => ({ source_id: src.id, audience, ...c, embedding: JSON.stringify(vecs[j]) })),
      );
      if (e) throw e;
    }
    console.log(`${doc}: ${chunks.length} chunks (${audience})`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
