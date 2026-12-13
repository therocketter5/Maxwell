// Usage: npm run ingest   (reads content/**/*.md, files under content/staff/ are staff only)
import fs from "node:fs";
import path from "node:path";
import { createAdminClient } from "../lib/supabase/admin";
import { embed } from "../lib/embed";

const MAX = 1500; // Cohere v3 reads about 512 tokens
const dry = process.argv.includes("--dry");
const db = dry ? (null as never) : createAdminClient();

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : /\.(md|txt)$/.test(e.name) ? [path.join(dir, e.name)] : [],
  );
}

function chunk(text: string, doc: string, year?: number) {
  const out: { content: string; metadata: Record<string, unknown> }[] = [];
  let category = "", rule = "", title = "", buf: string[] = [];
  const flush = () => {
    const body = buf.join("\n").trim();
    buf = [];
    if (body.length < 40) return;
    const section = [category, rule && `Rule ${rule}. ${title}`.trim()].filter(Boolean).join(" > ");
    // Split long rules at line breaks so each piece fits the embedding model.
    let piece = "";
    const emit = () => piece.trim() && out.push({ content: `${section}\n${piece.trim()}`, metadata: { doc, year, category, section, ...(rule && { rule }) } });
    for (const line of body.split("\n")) {
      for (let i = 0; i < Math.max(line.length, 1); i += MAX) {
        const part = line.slice(i, i + MAX);
        if (piece.length + part.length > MAX) { emit(); piece = ""; }
        piece += part + "\n";
      }
    }
    emit();
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\\([.!#_-])/g, "$1").trim();
    const r = /^\*\*RULE\s+(\d+[A-Za-z]?)\.\s*(.*?)\*\*/i.exec(line);
    const cat = /^\*\*([A-Z][A-Z0-9 &,'\-–:/()]{8,})\*\*$/.exec(line);
    const h = /^(#{1,6})\s+(.*)/.exec(line);
    if (r) { flush(); rule = r[1]; title = r[2].replace(/[*.:]+$/, "").trim(); buf.push(line.replace(/\*\*/g, "")); }
    else if (cat && !/^RULE\b/.test(cat[1])) { flush(); category = cat[1].trim(); rule = ""; title = ""; }
    else if (h && !/^RULE\b/i.test(h[2].replace(/[*_]/g, ""))) { flush(); category = h[2].replace(/[*_`]/g, "").trim(); rule = ""; title = ""; }
    else if (!/^!\[\]\[image/.test(line)) buf.push(line.replace(/\*\*/g, ""));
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
    if (dry) { console.log(`${doc}: ${chunks.length} chunks`, chunks.slice(0, 3).map((c) => c.metadata.section), chunks.filter((c) => c.metadata.rule).length, "with a rule number"); continue; }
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
