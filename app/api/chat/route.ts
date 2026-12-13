import { llm, MODEL } from "@/lib/llm";
import { createClient } from "@/lib/supabase/server";
import { STUDENT_PROMPT } from "@/lib/prompts/student";
import { search, label } from "@/lib/retrieval";

type Msg = { role: "user" | "assistant"; content: string };

export async function POST(request: Request) {
  const devBypass = process.env.NODE_ENV === "development" && process.env.DEV_BYPASS_AUTH === "true";
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user && !devBypass) return new Response("Sign in first.", { status: 401 });

  const body = await request.json().catch(() => null);
  const messages: Msg[] = Array.isArray(body?.messages) ? body.messages.slice(-20) : [];
  const valid = messages.length > 0 && messages.every(
    (m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.length <= 4000,
  );
  if (!valid) return new Response("Bad request.", { status: 400 });

  // Students only ever search public material, whatever role they hold.
  const question = messages.filter((m) => m.role === "user").at(-1)!.content;
  const found = await search(question, !!user);
  const context = found.length
    ? "\n\nNHI source passages for this question. Answer from these, and cite the document and rule or section in brackets, like [2026 Rulebook, CX Rule 4]. If they don't answer the question, say you can't find it in the materials:\n\n" +
      found.map((c) => `[${label(c)}]\n${c.content}`).join("\n\n---\n\n")
    : "\n\nNo NHI source passages were found for this question. Say so, and don't state specific rules from memory.";

  try {
    const stream = await llm.chat.completions.create({
      model: MODEL,
      stream: true,
      messages: [{ role: "system", content: STUDENT_PROMPT + context }, ...messages],
    });
    const encoder = new TextEncoder();
    return new Response(
      new ReadableStream({
        async start(controller) {
          try {
            for await (const chunk of stream) {
              const text = chunk.choices[0]?.delta?.content;
              if (text) controller.enqueue(encoder.encode(text));
            }
          } catch {
            controller.enqueue(encoder.encode("\n\n(The model stopped responding. Try again.)"));
          }
          controller.close();
        },
      }),
      { headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );
  } catch (e) {
    const status = (e as { status?: number }).status;
    const msg = status === 429 ? "The free model is busy. Wait a moment and try again." : "Maxwell couldn't reach the model.";
    return new Response(msg, { status: status === 429 ? 429 : 502 });
  }
}
