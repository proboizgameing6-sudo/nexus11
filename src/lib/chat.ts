import { apiRaw } from "./client";
import { sseData } from "./sse";

export type Provider = "openai" | "gemini" | "custom";
export const PROVIDERS: { id: Provider; name: string }[] = [{ id: "openai", name: "OpenAI" }, { id: "gemini", name: "Gemini" }, { id: "custom", name: "Custom AI" }];

export async function streamReply(body: { provider: Provider; model: string; messages: { role: string; content: string }[] }, onText: (full: string) => void, signal: AbortSignal) {
  const res = await apiRaw("/api/ai/chat", { method: "POST", body: JSON.stringify(body), signal });
  let full = "";
  for await (const data of sseData(res.body!)) {
    const j = JSON.parse(data);
    if (j.error) throw new Error(j.error);
    if (j.done) return full;
    if (j.text) { full += j.text; onText(full); }
  }
  throw new Error("The connection closed before the reply finished.");
}
