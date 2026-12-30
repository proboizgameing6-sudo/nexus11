"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, check, msg, save, sb, store } from "@/lib/client";
import { PROVIDERS, streamReply, type Provider } from "@/lib/chat";
import Markdown from "@/components/Markdown";
import { useApp } from "@/components/Shell";
import { ErrorNote, Header, useTask } from "@/components/ui";

type M = { key: string; role: "user" | "assistant"; content: string; provider?: Provider | null; model?: string | null; error?: string; id?: string };
type Conv = { id: string; title: string };
type Status = { integrations: Record<string, { configured: boolean; missing: string[] }>; models: Record<Provider, string[]> };
const uid = () => crypto.randomUUID();

export default function AIChat() {
  const { settings } = useApp();
  const [status, setStatus] = useState<Status | null>(null);
  const [tab, setTab] = useState<Provider | "compare">("openai");
  const [model, setModel] = useState<Partial<Record<Provider, string>>>(() => store.get("models", {}));
  const [convs, setConvs] = useState<Conv[]>([]);
  const [conv, setConv] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<M[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(0);
  const [history, setHistory] = useState(false);
  const aborts = useRef<AbortController[]>([]);
  const end = useRef<HTMLDivElement>(null);
  const { error, run, setError } = useTask();

  const refresh = useCallback(async () => setConvs(check(await (await sb()).from("conversations").select("id,title").eq("kind", "chat").order("created_at", { ascending: false }).limit(100)) ?? []), []);
  useEffect(() => { run(async () => { setStatus(await api("/api/status")); await refresh(); }); return () => aborts.current.forEach((a) => a.abort()); }, [run, refresh]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [msgs.length]);

  const ready = (p: Provider) => Boolean(status?.integrations[p]?.configured && status.models[p].length);
  const pick = (p: Provider) => (model[p] && status?.models[p].includes(model[p]!) ? model[p]! : status?.models[p][0] ?? "");
  const stop = () => aborts.current.forEach((a) => a.abort());

  const persist = async (cid: string | null, m: M) => {
    if (!cid) return;
    const row = check(await (await sb()).from("messages").insert({ conversation_id: cid, role: m.role, content: m.content.slice(0, 100_000), provider: m.provider ?? null, model: m.model ?? null }).select("id").single()) as { id: string };
    setMsgs((all) => all.map((x) => (x.key === m.key ? { ...x, id: row.id } : x)));
  };

  // Each provider sees the shared user turns plus only its own earlier answers.
  const historyFor = (p: Provider, all: M[]) => {
    const out: { role: string; content: string }[] = [];
    for (const m of all) if (m.content && (m.role === "user" || m.provider === p)) out.push({ role: m.role, content: m.content });
    return out.slice(-40);
  };

  const answer = async (p: Provider, before: M[], cid: string | null) => {
    const m: M = { key: uid(), role: "assistant", content: "", provider: p, model: pick(p) };
    const ctl = new AbortController();
    aborts.current.push(ctl);
    setMsgs((all) => [...all, m]);
    setStreaming((n) => n + 1);
    const patch = (v: Partial<M>) => setMsgs((all) => all.map((x) => (x.key === m.key ? { ...x, ...v } : x)));
    let text = "";
    try {
      await streamReply({ provider: p, model: m.model!, messages: historyFor(p, before) }, (full) => { text = full; patch({ content: full }); }, ctl.signal);
    } catch (e) {
      patch({ error: ctl.signal.aborted ? "Stopped." : msg(e) });
    } finally {
      setStreaming((n) => n - 1);
      aborts.current = aborts.current.filter((a) => a !== ctl);
      if (text) await persist(cid, { ...m, content: text }).catch((e) => setError(msg(e)));
    }
  };

  const send = () => run(async () => {
    const text = input.trim();
    if (!text || streaming) return;
    const targets = (tab === "compare" ? PROVIDERS.map((p) => p.id) : [tab]).filter(ready);
    if (!targets.length) throw new Error("No configured provider. Add an API key on the server (see README).");
    let cid = conv;
    if (!cid && settings.saveHistory) {
      cid = (check(await (await sb()).from("conversations").insert({ title: text.slice(0, 60) }).select("id").single()) as Conv).id;
      setConv(cid); refresh();
    }
    const m: M = { key: uid(), role: "user", content: text };
    setInput("");
    setMsgs((all) => [...all, m]);
    await persist(cid, m);
    await Promise.all(targets.map((p) => answer(p, [...msgs, m], cid)));
  });

  const regenerate = (m: M) => run(async () => {
    const i = msgs.findIndex((x) => x.key === m.key);
    let u = i; while (u >= 0 && msgs[u].role !== "user") u--;
    if (m.id) check(await (await sb()).from("messages").delete().eq("id", m.id));
    setMsgs((all) => all.filter((x) => x.key !== m.key));
    await answer(m.provider!, msgs.slice(0, u + 1), conv);
  });

  const openConv = (id: string) => run(async () => {
    stop();
    const rows = check(await (await sb()).from("messages").select("id,role,content,provider,model").eq("conversation_id", id).order("created_at")) as any[];
    setConv(id); setMsgs(rows.map((r) => ({ ...r, key: r.id }))); setHistory(false);
  });
  const newChat = () => { stop(); setConv(null); setMsgs([]); setHistory(false); setError(""); };
  const rename = (c: Conv) => { const title = prompt("Rename chat", c.title); if (title) run(async () => { check(await (await sb()).from("conversations").update({ title: title.slice(0, 200) }).eq("id", c.id)); await refresh(); }); };
  const remove = (c: Conv) => confirm("Delete this chat?") && run(async () => { check(await (await sb()).from("conversations").delete().eq("id", c.id)); if (c.id === conv) newChat(); await refresh(); });
  const exportChat = () => save("conversation.md", msgs.map((m) => `## ${m.role === "user" ? "You" : `${m.provider} (${m.model})`}\n\n${m.content}`).join("\n\n"), "text/markdown");

  const visible = msgs.filter((m) => tab === "compare" || m.role === "user" || m.provider === tab);
  const turns: { user?: M; replies: M[] }[] = [];
  for (const m of visible) {
    if (m.role === "user") turns.push({ user: m, replies: [] });
    else (turns[turns.length - 1] ?? turns[turns.push({ replies: [] }) - 1]).replies.push(m);
  }

  return (
    <div className="flex flex-col h-full">
      <Header title="AI Chat">
        {PROVIDERS.map((p) => <button key={p.id} className={`btn ${tab === p.id ? "primary" : ""}`} onClick={() => setTab(p.id)}>{p.name}{status && !ready(p.id) ? " · setup" : ""}</button>)}
        <button className={`btn ${tab === "compare" ? "primary" : ""}`} onClick={() => setTab("compare")}>Compare all</button>
      </Header>
      <div className="toolbar">
        <button className="btn" onClick={newChat}>New chat</button>
        <button className="btn" onClick={() => setHistory(!history)}>History ({convs.length})</button>
        <button className="btn" disabled={!msgs.length} onClick={exportChat}>Export</button>
        {PROVIDERS.filter((p) => (tab === "compare" || tab === p.id) && ready(p.id)).map((p) => (
          <select key={p.id} className="input" aria-label={`${p.name} model`} value={pick(p.id)} onChange={(e) => { const next = { ...model, [p.id]: e.target.value }; setModel(next); store.set("models", next); }}>
            {status!.models[p.id].map((x) => <option key={x}>{x}</option>)}
          </select>
        ))}
      </div>
      {history && (
        <div className="panel p-2 mb-3 max-h-60 overflow-auto">
          {convs.map((c) => <div key={c.id} className="flex gap-2 items-center"><button className={`row flex-1 ${c.id === conv ? "active" : ""}`} onClick={() => openConv(c.id)}>{c.title}</button><button className="link" onClick={() => rename(c)}>Rename</button><button className="link" onClick={() => remove(c)}>Delete</button></div>)}
          {!convs.length && <p className="muted p-2">{settings.saveHistory ? "No saved chats." : "History saving is off (Settings → Privacy)."}</p>}
        </div>
      )}
      {status && tab !== "compare" && !ready(tab) && <p className="note mb-3">Not configured. Missing: {status.integrations[tab].missing.join(", ") || "a model list"}. Set it on the server and restart.</p>}
      <ErrorNote error={error} />
      <div className="flex-1 overflow-auto min-h-0" aria-live="polite">
        {turns.map((t, i) => (
          <div key={t.user?.key ?? i} className="mb-4">
            {t.user && <div className="bubble user whitespace-pre-wrap">{t.user.content}</div>}
            <div className={tab === "compare" ? "grid gap-3 lg:grid-cols-3" : ""}>
              {t.replies.map((m) => (
                <article key={m.key} className="panel p-3 min-w-0">
                  <p className="muted text-sm mb-1">{PROVIDERS.find((p) => p.id === m.provider)?.name} · {m.model}</p>
                  {m.content ? <Markdown text={m.content} /> : !m.error && <p className="muted">Thinking…</p>}
                  {m.error && <p className="note error">{m.error}</p>}
                  <div className="flex gap-3 text-sm mt-2">
                    <button className="link" onClick={() => navigator.clipboard.writeText(m.content)}>Copy</button>
                    {!streaming && m.provider && ready(m.provider) && <button className="link" onClick={() => regenerate(m)}>Regenerate</button>}
                  </div>
                </article>
              ))}
            </div>
          </div>
        ))}
        {!turns.length && <p className="muted text-center py-10">{tab === "compare" ? "One prompt goes to every configured model, side by side." : "Start a conversation."}</p>}
        <div ref={end} />
      </div>
      <form className="flex gap-2 pt-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea className="input flex-1" rows={2} placeholder="Message (Enter to send, Shift+Enter for a new line)" aria-label="Message" value={input} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(); } }} />
        {streaming ? <button type="button" className="btn" onClick={stop}>Stop</button> : <button className="btn primary" disabled={!input.trim()}>Send</button>}
      </form>
    </div>
  );
}
