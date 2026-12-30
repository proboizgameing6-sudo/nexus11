import { logActivity, route } from "@/lib/server/api";
import { suggest, webSearch } from "@/services/search";

export const GET = route("search", 90, async (c) => {
  const p = new URL(c.req.url).searchParams;
  const q = (p.get("q") ?? "").trim().slice(0, 400);
  if (!q) return { results: [], suggestions: [] };
  if (p.get("suggest")) return { suggestions: await suggest(q) };
  const out = await webSearch(q, Math.min(9, Math.max(0, Number(p.get("page")) || 0)));
  await logActivity(c, "search", `Searched “${q.slice(0, 80)}”`);
  return out;
});
