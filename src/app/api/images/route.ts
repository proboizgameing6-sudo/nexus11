import { z } from "zod";
import { body, logActivity, route } from "@/lib/server/api";
import { generate, RATIOS } from "@/services/images";

export const maxDuration = 120;
export const POST = route("images", 6, async (c) => {
  const { prompt, ratio } = await body(c.req, z.object({ prompt: z.string().min(1).max(2000), ratio: z.enum(RATIOS) }));
  const img = await generate(prompt, ratio);
  await c.admin.from("ai_requests").insert({ user_id: c.user.id, provider: "image", model: img.model, kind: "image" });
  await logActivity(c, "images", "Generated an image");
  return img;
});
