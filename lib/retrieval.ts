import { embed } from "@/lib/embed";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export type Chunk = { id: string; content: string; metadata: { doc?: string; year?: number; section?: string; rule?: string; category?: string } };

export function label(c: Chunk) {
  const m = c.metadata;
  return [m.doc, m.section].filter(Boolean).join(", "); // the section already carries the rule number
}

// Signed-in users search through their own session, so row level security decides what they see.
// Without a session (dev bypass) only public material is searched, with the service key.
export async function search(query: string, signedIn: boolean, audiences = ["all"]): Promise<Chunk[]> {
  try {
    const [vec] = await embed([query]);
    const db = signedIn ? await createClient() : createAdminClient();
    const { data, error } = await db.rpc("match_chunks", {
      query_embedding: JSON.stringify(vec), match_count: 6, audiences: signedIn ? audiences : ["all"],
    });
    return error ? [] : (data as Chunk[]);
  } catch {
    return []; // the chat still works without the knowledge base
  }
}
