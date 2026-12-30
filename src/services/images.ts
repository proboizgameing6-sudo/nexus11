// Image generation adapters. IMAGE_PROVIDER = openai | gemini. Add another by extending generate().
import { env, need } from "@/lib/server/env";
import { upstream } from "@/lib/server/api";
import { ApiError } from "@/lib/server/errors";

export const RATIOS = ["1:1", "3:2", "2:3"] as const;
export type Ratio = (typeof RATIOS)[number];

export function imageConfig() {
  const provider = env("IMAGE_PROVIDER");
  const key = provider === "openai" ? env("OPENAI_API_KEY") : provider === "gemini" ? env("GEMINI_API_KEY") : "";
  return { provider, configured: Boolean(key) };
}

export async function generate(prompt: string, ratio: Ratio): Promise<{ mime: string; base64: string; model: string }> {
  const { provider, configured } = imageConfig();
  if (!configured) throw new ApiError(503, "Image generation is not configured. Set IMAGE_PROVIDER and that provider's key.");
  if (provider === "openai") {
    const model = env("IMAGE_MODEL") || "gpt-image-2.6-flare";
    const size = { "1:1": "1024x1024", "3:2": "1536x1024", "2:3": "1024x1536" }[ratio];
    const j = await (await upstream(await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { authorization: `Bearer ${need("OPENAI_API_KEY")[0]}`, "content-type": "application/json" },
      body: JSON.stringify({ model, prompt, size, n: 1 }),
    }), "Image provider")).json();
    const data = j.data?.[0]?.b64_json;
    if (!data) throw new ApiError(502, "The provider returned no image.");
    return { mime: "image/png", base64: data, model };
  }
  const model = env("IMAGE_MODEL") || "gemini-3.1-flash-image";
  const j = await (await upstream(await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": need("GEMINI_API_KEY")[0], "content-type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: ratio } } }),
  }), "Image provider")).json();
  const part = j.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData);
  if (!part) throw new ApiError(502, "The provider returned no image (the prompt may have been refused).");
  return { mime: part.inlineData.mimeType, base64: part.inlineData.data, model };
}
