import Anthropic from "@anthropic-ai/sdk";

// Server only. The model lives in one env var so upgrading is a one-line change.
export const anthropic = new Anthropic();
export const MODEL = process.env.CLAUDE_MODEL ?? "claude-opus-5-5";
