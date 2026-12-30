"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import History from "@/components/History";
import { useHistory } from "@/hooks/useHistory";
import { ErrorNote, Header, useTask } from "@/components/ui";

type V = { id: string; title: string; channel: string; description: string; thumb: string; views: number | null; published: string };
export default function YouTube() {
  const [q, setQ] = useState("");
  const [list, setList] = useState<V[] | null>(null);
  const [next, setNext] = useState<{ q: string; token: string | null }>({ q: "", token: null });
  const [playing, setPlaying] = useState<V | null>(null);
  const [related, setRelated] = useState<V[]>([]);
  const history = useHistory("youtube");
  const { error, busy, run } = useTask();
  const fetchVideos = (query: string, page = "") => api<{ videos: V[]; next: string | null }>(`/api/youtube?${new URLSearchParams({ q: query, page })}`);

  const search = (query: string) => run(async () => {
    const text = query.trim(); if (!text) return;
    setQ(text); setPlaying(null); setRelated([]);
    const out = await fetchVideos(text);
    setList(out.videos); setNext({ q: text, token: out.next });
    await history.add(text);
  });
  const more = () => run(async () => {
    const out = await fetchVideos(next.q, next.token!);
    setList((l) => [...(l ?? []), ...out.videos]); setNext({ q: next.q, token: out.next });
  });
  // The API no longer offers "related videos", so this is a fresh search on the title, run only on request (saves quota).
  const similar = (v: V) => run(async () => setRelated((await fetchVideos(v.title.slice(0, 100))).videos.filter((x) => x.id !== v.id)));

  const Card = ({ v }: { v: V }) => (
    <button className="panel text-left overflow-hidden" onClick={() => { setPlaying(v); setRelated([]); document.querySelector(".main")?.scrollTo({ top: 0, behavior: "smooth" }); }}>
      {v.thumb && <img src={v.thumb} alt="" className="w-full aspect-video object-cover" loading="lazy" />}
      <span className="block p-2"><strong className="line-clamp-2">{v.title}</strong><span className="muted text-sm block">{v.channel}{v.views !== null ? ` · ${v.views.toLocaleString()} views` : ""}</span><span className="muted text-sm line-clamp-2">{v.description}</span></span>
    </button>
  );
  return (
    <div>
      <Header title="YouTube Research" />
      <form className="flex gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); search(q); }}>
        <input className="input flex-1" placeholder="Search videos" aria-label="Search videos" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn primary" disabled={busy}>Search</button>
      </form>
      <ErrorNote error={error} />
      {playing && (
        <section className="panel p-3 mb-4">
          <iframe className="w-full aspect-video rounded-lg max-w-4xl" src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(playing.id)}`} title={playing.title} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          <h2 className="font-semibold mt-2">{playing.title}</h2>
          <p className="muted text-sm">{playing.channel} · {new Date(playing.published).toLocaleDateString()}{playing.views !== null ? ` · ${playing.views.toLocaleString()} views` : ""}</p>
          <p className="whitespace-pre-wrap max-h-40 overflow-auto my-2">{playing.description}</p>
          <div className="toolbar"><a className="btn" target="_blank" rel="noopener noreferrer" href={`https://www.youtube.com/watch?v=${encodeURIComponent(playing.id)}`}>Open on YouTube ↗</a><button className="btn" onClick={() => similar(playing)}>Find similar videos</button></div>
          {related.length > 0 && <div className="tiles">{related.map((v) => <Card key={v.id} v={v} />)}</div>}
        </section>
      )}
      <div className="with-side">
        <div>
          <div className="tiles">{list?.map((v) => <Card key={v.id} v={v} />)}</div>
          {list && !list.length && <p className="muted">No videos found.</p>}
          {next.token && <button className="btn mt-3" disabled={busy} onClick={more}>Load more</button>}
        </div>
        <History items={history.items} onPick={search} onClear={() => run(history.clear)} />
      </div>
    </div>
  );
}
