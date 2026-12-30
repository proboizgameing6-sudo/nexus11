import { z } from "zod";
import { body, logActivity, route } from "@/lib/server/api";
import { ApiError } from "@/lib/server/errors";
import { models, streamChat } from "@/services/ai";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const schema = z.object({
  provider: z.enum(["openai", "gemini", "custom"]),
  model: z.string().max(100),
  messages: z.array(z.object({ role: z.enum(["system", "user", "assistant"]), content: z.string().max(100_000) })).min(1).max(60),
});

export const POST = route("ai", 30, async (c) => {
  const { provider, model, messages } = await body(c.req, schema, 600_000);
  if (!models()[provider].includes(model)) throw new ApiError(400, "That model is not enabled on this server.");
  const abort = new AbortController();
  c.req.signal.addEventListener("abort", () => abort.abort());
  const gen = streamChat(provider, model, messages, abort.signal);
  const first = await gen.next(); // surface configuration/auth errors as a normal HTTP error

  const enc = new TextEncoder();
  let usage: { input?: number; output?: number } | undefined;
  let logged = false;
  const record = async () => {
    if (logged) return;
    logged = true;
    await c.admin.from("ai_requests").insert({ user_id: c.user.id, provider, model, input_tokens: usage?.input ?? null, output_tokens: usage?.output ?? null });
    await logActivity(c, "ai", `Asked ${model}`);
  };

  const stream = new ReadableStream({
    async start(out) {
      const send = (o: unknown) => out.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
      try {
        for (let r = first; !r.done; r = await gen.next()) {
          if (r.value.usage) usage = r.value.usage;
          if (r.value.text) send({ text: r.value.text });
        }
        send({ done: true });
      } catch (e) {
        if (!abort.signal.aborted) {
          console.error(e);
          send({ error: "The provider stream failed part-way." });
        }
      } finally {
        await record();
        try { out.close(); } catch { /* client already gone */ }
      }
    },
    async cancel() { abort.abort(); await record(); },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" } });
});
