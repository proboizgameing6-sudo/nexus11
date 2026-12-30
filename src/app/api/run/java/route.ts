import { z } from "zod";
import { body, logActivity, route } from "@/lib/server/api";
import { runJava } from "@/services/runner";

export const maxDuration = 60;
export const POST = route("java", 10, async (c) => {
  const { source, stdin } = await body(c.req, z.object({ source: z.string().min(1).max(65_536), stdin: z.string().max(16_384) }));
  const result = await runJava(source, stdin);
  await logActivity(c, "runner", `Ran Java: ${result.status}`);
  return result;
});
