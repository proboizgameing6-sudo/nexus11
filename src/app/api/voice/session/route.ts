// Issues a short-lived OpenAI Realtime client secret. The real API key never leaves the server.
import { logActivity, route, upstream } from "@/lib/server/api";
import { env, need } from "@/lib/server/env";
import { ApiError } from "@/lib/server/errors";

export const POST = route("voice", 5, async (c) => {
  if (env("REALTIME_VOICE_ENABLED") !== "true") throw new ApiError(503, "Realtime voice is disabled. Set REALTIME_VOICE_ENABLED=true.");
  const [key] = need("OPENAI_API_KEY");
  const res = await upstream(await fetch("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      expires_after: { anchor: "created_at", seconds: 60 },
      session: { type: "realtime", model: env("REALTIME_MODEL") || "gpt-realtime-2.1", instructions: "You are a concise, friendly planning assistant." },
    }),
  }), "Realtime voice");
  const j = await res.json();
  await logActivity(c, "voice", "Started a realtime voice session");
  return { secret: j.value };
});
