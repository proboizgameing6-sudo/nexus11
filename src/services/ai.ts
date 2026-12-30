// Provider adapters. Each returns a stream of {text} chunks and optionally {usage}.
import { env, list, need } from "@/lib/server/env";
import { upstream } from "@/lib/server/api";
import { sseData } from "@/lib/sse";

export type Provider = "openai" | "gemini" | "custom";
export type Msg = { role: "system" | "user" | "assistant"; content: string };
export type Chunk = { text?: string; usage?: { input?: number; output?: number } };

export function models(): Record<Provider, string[]> {
  return {
    openai: list("OPENAI_MODELS", "gpt-6.2-sol,gpt-6-luna"),
    gemini: list("GEMINI_MODELS", "gemini-3.8-flash,gemini-3.5-flash-lite"),
    custom: list("CLOUD_AI_MODELS", ""),
  };
}

async function* openaiCompatible(base: string, key: string, model: string, messages: Msg[], signal: AbortSignal, label: string, usage: boolean): AsyncGenerator<Chunk> {
  const res = await upstream(await fetch(`${base.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST", signal,
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model, messages, stream: true, ...(usage ? { stream_options: { include_usage: true } } : {}) }),
  }), label);
  for await (const data of sseData(res.body!)) {
    if (data === "[DONE]") return;
    const j = JSON.parse(data);
    if (j.error) throw new Error(JSON.stringify(j.error));
    const text = j.choices?.[0]?.delta?.content;
    if (text) yield { text };
    if (j.usage) yield { usage: { input: j.usage.prompt_tokens, output: j.usage.completion_tokens } };
  }
}

async function* gemini(model: string, messages: Msg[], signal: AbortSignal): AsyncGenerator<Chunk> {
  const [key] = need("GEMINI_API_KEY");
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  const res = await upstream(await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: "POST", signal,
      headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents: messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      }),
    }), "Gemini");
  let usage: Chunk["usage"];
  for await (const data of sseData(res.body!)) {
    const j = JSON.parse(data);
    if (j.error) throw new Error(JSON.stringify(j.error));
    const text = j.candidates?.[0]?.content?.parts?.filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("");
    if (text) yield { text };
    if (j.usageMetadata) usage = { input: j.usageMetadata.promptTokenCount, output: j.usageMetadata.candidatesTokenCount };
  }
  if (usage) yield { usage };
}

export function streamChat(provider: Provider, model: string, messages: Msg[], signal: AbortSignal): AsyncGenerator<Chunk> {
  if (provider === "gemini") return gemini(model, messages, signal);
  if (provider === "openai") {
    const [key] = need("OPENAI_API_KEY");
    return openaiCompatible("https://api.openai.com/v1", key, model, messages, signal, "OpenAI", true);
  }
  const [key, base] = need("CLOUD_AI_API_KEY", "CLOUD_AI_BASE_URL");
  return openaiCompatible(base, key, model, messages, signal, "Custom AI", env("CLOUD_AI_STREAM_USAGE") === "true");
}
