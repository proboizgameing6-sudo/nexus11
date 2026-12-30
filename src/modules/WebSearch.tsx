"use client";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/client";
import History from "@/components/History";
import { useHistory } from "@/hooks/useHistory";
import { ErrorNote, Header, useTask } from "@/components/ui";

type R = { title: string; url: string; description: string };
export default function WebSearch() {
  const param = useSearchParams().get("q") ?? "";
  const [q, setQ] = useState(param);
  const [results, setResults] = useState<R[] | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [shown, setShown] = useState({ q: "", page: 0, more: false });
  const [copied, setCopied] = useState("");
  const history = useHistory("web");
  const { error, busy, run } = useTask();
  const typed = useRef(false);

  const search = (query: string, page = 0) => run(async () => {
    const text = query.trim(); if (!text) return;
    typed.current = false; setSuggestions([]); setQ(text);
    const out = await api(`/api/search?${new URLSearchParams({ q: text, page: String(page) })}`);
    setResults(out.results); setShown({ q: text, page, more: out.more });
    if (!page) await history.add(text);
  });
  useEffect(() => { if (param) search(param); }, [param]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!typed.current || q.trim().length < 2) return setSuggestions([]);
    const t = setTimeout(() => api(`/api/search?${new URLSearchParams({ q, suggest: "1" })}`).then((r) => typed.current && setSuggestions(r.suggestions)).catch(() => {}), 350);
    return () => clearTimeout(t);
  }, [q]);
  const past = history.items.map((i) => i.query).filter((x) => q && x !== q && x.toLowerCase().startsWith(q.toLowerCase()));

  return (
    <div>
      <Header title="Web Search" />
      <form className="flex gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); search(q); }}>
        <input className="input flex-1" list="suggestions" placeholder="Research anything" aria-label="Search query" value={q} onChange={(e) => { typed.current = true; setQ(e.target.value); }} />
        <datalist id="suggestions">{[...new Set([...suggestions, ...past])].map((s) => <option key={s} value={s} />)}</datalist>
        <button className="btn primary" disabled={busy}>Search</button>
      </form>
      <ErrorNote error={error} />
      <div className="with-side">
        <div>
          {results?.map((r) => (
            <article key={r.url} className="panel p-3 mb-3">
              <p className="muted text-sm break-all">{r.url}</p>
              <h2 className="font-semibold"><a href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a></h2>
              <p>{r.description}</p>
              <div className="flex gap-3 text-sm mt-1">
                <a className="link" href={r.url} target="_blank" rel="noopener noreferrer">Open in new tab</a>
                <button className="link" onClick={() => navigator.clipboard.writeText(r.url).then(() => setCopied(r.url))}>{copied === r.url ? "Copied" : "Copy link"}</button>
              </div>
            </article>
          ))}
          {results && !results.length && <p className="muted">No results.</p>}
          {results && (
            <div className="flex gap-2">
              {shown.page > 0 && <button className="btn" onClick={() => search(shown.q, shown.page - 1)}>Previous</button>}
              {shown.more && <button className="btn" onClick={() => search(shown.q, shown.page + 1)}>Next</button>}
            </div>
          )}
          <p className="muted text-sm mt-3">Results by Brave Search. <a className="link" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/search?q=${encodeURIComponent(q)}`}>Open this query on Google ↗</a></p>
        </div>
        <History items={history.items} onPick={(x) => search(x)} onClear={() => run(history.clear)} />
      </div>
    </div>
  );
}
