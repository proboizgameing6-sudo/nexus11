// Web search (Brave adapter) and YouTube Data API.
// Google's Custom Search JSON API is closed to new customers and ends 2027-01-01, so it is not used.
import { env, need } from "@/lib/server/env";
import { upstream } from "@/lib/server/api";
import { ApiError } from "@/lib/server/errors";

export type WebResult = { title: string; url: string; description: string };
const strip = (s = "") => s.replace(/<[^>]*>/g, "").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

async function brave(path: string, params: Record<string, string>, key: string) {
  const res = await upstream(await fetch(`https://api.search.brave.com/res/v1/${path}?${new URLSearchParams(params)}`, {
    headers: { "X-Subscription-Token": key, accept: "application/json" },
  }), "Search provider");
  return res.json();
}

export async function webSearch(q: string, page: number): Promise<{ results: WebResult[]; more: boolean }> {
  if ((env("SEARCH_PROVIDER") || "brave") !== "brave") throw new ApiError(503, "Unsupported SEARCH_PROVIDER. Use 'brave' or add an adapter.");
  const [key] = need("SEARCH_API_KEY");
  const j = await brave("web/search", { q, count: "10", offset: String(page) }, key);
  return {
    results: (j.web?.results ?? []).filter((r: WebResult) => /^https?:\/\//.test(r.url))
      .map((r: WebResult) => ({ title: strip(r.title), url: r.url, description: strip(r.description) })),
    more: Boolean(j.query?.more_results_available) && page < 9,
  };
}

/** Brave sells suggestions separately, so this uses its own optional key and degrades to none. */
export async function suggest(q: string): Promise<string[]> {
  const key = env("SEARCH_SUGGEST_API_KEY");
  if (!key) return [];
  const j = await brave("suggest/search", { q, count: "6" }, key);
  return (j.results ?? []).map((r: { query: string }) => r.query);
}

export type Video = { id: string; title: string; channel: string; description: string; thumb: string; views: number | null; published: string };

async function yt(path: string, params: Record<string, string>) {
  const [key] = need("YOUTUBE_API_KEY");
  const res = await upstream(await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`, {
    headers: { "x-goog-api-key": key },
  }), "YouTube");
  return res.json();
}

export async function youtubeSearch(q: string, pageToken: string): Promise<{ videos: Video[]; next: string | null }> {
  const found = await yt("search", { part: "snippet", type: "video", maxResults: "12", q, safeSearch: "moderate", ...(pageToken ? { pageToken } : {}) });
  const ids: string[] = found.items.map((i: { id: { videoId: string } }) => i.id.videoId);
  if (!ids.length) return { videos: [], next: null };
  const detail = await yt("videos", { part: "snippet,statistics", id: ids.join(",") });
  return {
    videos: detail.items.map((v: any) => ({
      id: v.id, title: v.snippet.title, channel: v.snippet.channelTitle, description: v.snippet.description,
      thumb: v.snippet.thumbnails?.medium?.url ?? "", published: v.snippet.publishedAt,
      views: v.statistics?.viewCount ? Number(v.statistics.viewCount) : null,
    })),
    next: found.nextPageToken ?? null,
  };
}
