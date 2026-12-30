import { logActivity, route } from "@/lib/server/api";
import { youtubeSearch } from "@/services/search";

export const GET = route("youtube", 20, async (c) => {
  const p = new URL(c.req.url).searchParams;
  const q = (p.get("q") ?? "").trim().slice(0, 200);
  if (!q) return { videos: [], next: null };
  const out = await youtubeSearch(q, (p.get("page") ?? "").slice(0, 100));
  await logActivity(c, "youtube", `Searched videos “${q.slice(0, 80)}”`);
  return out;
});
