import OpenAI from "openai";

// Server only. OpenRouter speaks the OpenAI API; swap the model with one env var.
export const llm = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENROUTER_API_KEY,
});
export const MODEL = process.env.LLM_MODEL ?? "google/gemma-4-31b-it:free";
