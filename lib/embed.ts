import { llm } from "@/lib/llm";

// Cohere v3 via OpenRouter returns 1024 numbers, matching source_chunks.embedding.
export const EMBED_MODEL = process.env.EMBED_MODEL ?? "cohere/embed-english-v3.0";

export async function embed(texts: string[]): Promise<number[][]> {
  const res = await llm.embeddings.create({ model: EMBED_MODEL, input: texts });
  return res.data.map((d) => d.embedding);
}
