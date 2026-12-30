"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, check, msg, sb } from "@/lib/client";
import { PROVIDERS, streamReply, type Provider } from "@/lib/chat";
import { parseTasks, type Task } from "@/lib/tasks";
import { useRealtime } from "@/hooks/useRealtime";
import Markdown from "@/components/Markdown";
import { useApp } from "@/components/Shell";
import { ErrorNote, Header, useTask } from "@/components/ui";

type Turn = { role: "user" | "assistant"; content: string };
type List = { id: string; title: string; items: Task[] };
type Status = "idle" | "listening" | "thinking" | "speaking";
const SYSTEM = "You are a voice planning assistant. Answer briefly in plain spoken language. When asked to plan or list tasks, give a markdown bullet list.";

export default function Voice() {
  const { settings } = useApp();
  const lang = settings.language === "bn" ? "bn-BD" : "en-US";
  const [mic, setMic] = useState<"unknown" | "granted" | "denied">("unknown");
  const [status, setStatus] = useState<Status>("idle");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [providers, setProviders] = useState<{ id: Provider; model: string }[]>([]);
  const [provider, setProvider] = useState(0);
  const [realtimeOk, setRealtimeOk] = useState(false);
  const [lists, setLists] = useState<List[]>([]);
  const [convs, setConvs] = useState<{ id: string; title: string }[]>([]);
  const conv = useRef<string | null>(null);
  const rec = useRef<any>(null);
  const abort = useRef<AbortController | null>(null);
  const realtime = useRealtime();
  const { error, run, setError } = useTask();
  const Recognition = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;

  const load = useCallback(async () => {
    const c = await sb();
    setLists(check(await c.from("task_lists").select("id,title,items").order("created_at", { ascending: false }).limit(20)) ?? []);
    setConvs(check(await c.from("conversations").select("id,title").eq("kind", "voice").order("created_at", { ascending: false }).limit(20)) ?? []);
  }, []);
  useEffect(() => {
    run(async () => {
      const s = await api("/api/status");
      setProviders(PROVIDERS.filter((p) => s.integrations[p.id].configured && s.models[p.id].length).map((p) => ({ id: p.id, model: s.models[p.id][0] })));
      setRealtimeOk(s.realtime);
      await load();
    });
    return () => { rec.current?.abort(); abort.current?.abort(); window.speechSynthesis?.cancel(); };
  }, [run, load]);

  const stopAll = () => { rec.current?.abort(); abort.current?.abort(); window.speechSynthesis?.cancel(); setStatus("idle"); };
  const requestMic = () => run(async () => {
    try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()); setMic("granted"); }
    catch { setMic("denied"); throw new Error("Microphone access was blocked. Allow it in your browser’s site settings."); }
  });
  const speak = (s: string) => {
    if (!window.speechSynthesis) return setStatus("idle");
    const u = new SpeechSynthesisUtterance(s.replace(/[*_#`>]/g, ""));
    u.lang = lang; u.onend = u.onerror = () => setStatus("idle");
    speechSynthesis.cancel(); setStatus("speaking"); speechSynthesis.speak(u);
  };
  const ask = async (question: string) => {
    const p = providers[provider];
    if (!p) { setStatus("idle"); return setError("No AI provider is configured."); }
    const history: Turn[] = [...turns, { role: "user", content: question }];
    setTurns(history); setStatus("thinking"); setError("");
    abort.current = new AbortController();
    try {
      let reply = "";
      await streamReply({ provider: p.id, model: p.model, messages: [{ role: "system", content: SYSTEM }, ...history.slice(-30)] },
        (full) => { reply = full; setTurns([...history, { role: "assistant", content: full }]); }, abort.current.signal);
      if (settings.saveHistory) {
        const c = await sb();
        conv.current ??= (check(await c.from("conversations").insert({ kind: "voice", title: question.slice(0, 60) }).select("id").single()) as any).id;
        check(await c.from("messages").insert({ conversation_id: conv.current, role: "user", content: question }));
        check(await c.from("messages").insert({ conversation_id: conv.current, role: "assistant", content: reply, provider: p.id, model: p.model }));
        await load();
      }
      speak(reply);
    } catch (e) { if (!abort.current?.signal.aborted) setError(msg(e)); setStatus("idle"); }
  };
  const listen = () => {
    setError(""); window.speechSynthesis?.cancel();
    const r = new Recognition();
    rec.current = r; r.lang = lang; r.interimResults = true;
    let final = "";
    r.onresult = (e: any) => { const t = Array.from(e.results as ArrayLike<any>).map((x) => x[0].transcript).join(""); setText(t); if (e.results[e.results.length - 1].isFinal) final = t; };
    r.onerror = (e: any) => { if (e.error !== "aborted") setError(`Speech recognition failed: ${e.error}`); };
    r.onend = () => { if (final) { setText(""); ask(final); } else setStatus((s) => (s === "listening" ? "idle" : s)); };
    setStatus("listening"); r.start();
  };
  const makeTasks = (reply: string) => run(async () => {
    const items = parseTasks(reply);
    if (!items.length) throw new Error("No list items in that answer. Ask for a task list first.");
    check(await (await sb()).from("task_lists").insert({ title: turns.find((t) => t.role === "user")?.content.slice(0, 80) || "Tasks", items }));
    await load();
  });
  const toggle = (l: List, i: number) => run(async () => {
    const items = l.items.map((t, n) => (n === i ? { ...t, done: !t.done } : t));
    setLists((all) => all.map((x) => (x.id === l.id ? { ...x, items } : x)));
    check(await (await sb()).from("task_lists").update({ items }).eq("id", l.id));
  });
  const openConv = (id: string) => run(async () => {
    stopAll(); conv.current = id;
    setTurns(check(await (await sb()).from("messages").select("role,content").eq("conversation_id", id).order("created_at")) as Turn[]);
  });

  return (
    <div>
      <Header title="Voice Assistant"><span className={`chip status-${status}`} role="status">● {realtime.state !== "off" ? `realtime ${realtime.state}` : status}</span></Header>
      <ErrorNote error={error || realtime.error} />
      {mic !== "granted" && (
        <div className="panel p-4 mb-3">
          <p>Voice needs your microphone. Nothing is recorded until you press Start. Your browser’s speech service may send audio to its vendor for transcription.</p>
          <button className="btn primary mt-2" onClick={requestMic}>Allow microphone</button>
        </div>
      )}
      <div className="with-side">
        <div>
          <div className="toolbar">
            {!Recognition ? <span className="note">This browser has no speech recognition. Type below, or use Chrome or Edge.</span>
              : status === "listening" ? <button className="btn primary" onClick={() => rec.current?.stop()}>Stop listening</button>
              : <button className="btn primary" disabled={mic !== "granted" || realtime.state !== "off" || status === "thinking"} onClick={listen}>Start listening</button>}
            {status !== "idle" && <button className="btn" onClick={stopAll}>Stop</button>}
            {providers.length > 1 && <select className="input" aria-label="AI provider" value={provider} onChange={(e) => setProvider(Number(e.target.value))}>{providers.map((p, i) => <option key={p.id} value={i}>{p.id} · {p.model}</option>)}</select>}
            <button className="btn" onClick={() => { stopAll(); conv.current = null; setTurns([]); }}>New conversation</button>
            {realtimeOk
              ? <button className="btn" disabled={mic !== "granted"} onClick={() => (realtime.state === "off" ? (stopAll(), realtime.start()) : realtime.stop())}>{realtime.state === "off" ? "Start realtime voice" : "End realtime voice"}</button>
              : <span className="muted text-sm">Realtime voice is not enabled on the server; browser speech is used.</span>}
          </div>
          <form className="flex gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); if (text.trim() && status !== "thinking") { ask(text.trim()); setText(""); } }}>
            <input className="input flex-1" placeholder="Or type a question, e.g. plan my study week" aria-label="Question" value={text} onChange={(e) => setText(e.target.value)} />
            <button className="btn" disabled={status === "thinking"}>Ask</button>
          </form>
          {turns.map((t, i) => (
            <div key={i} className={t.role === "user" ? "bubble user" : "panel p-3 mb-3"}>
              <Markdown text={t.content} />
              {t.role === "assistant" && <div className="flex gap-3 text-sm"><button className="link" onClick={() => speak(t.content)}>Read aloud</button><button className="link" onClick={() => makeTasks(t.content)}>Save as task list</button></div>}
            </div>
          ))}
        </div>
        <div className="grid gap-3 h-fit">
          <section className="panel p-3"><h2 className="font-semibold">Task lists</h2>
            {lists.map((l) => <div key={l.id} className="mt-2"><div className="flex gap-2"><strong className="mr-auto text-sm">{l.title}</strong><button className="link text-sm" onClick={() => run(async () => { check(await (await sb()).from("task_lists").delete().eq("id", l.id)); await load(); })}>Delete</button></div>
              {l.items.map((t, i) => <label key={i} className="flex gap-2 text-sm"><input type="checkbox" checked={t.done} onChange={() => toggle(l, i)} /><span className={t.done ? "line-through muted" : ""}>{t.text}</span></label>)}</div>)}
            {!lists.length && <p className="muted text-sm">Ask for a plan, then save it.</p>}
          </section>
          <section className="panel p-3"><h2 className="font-semibold">Past conversations</h2>
            {convs.map((c) => <div key={c.id} className="flex gap-2"><button className="row flex-1" onClick={() => openConv(c.id)}>{c.title}</button><button className="link text-sm" onClick={() => run(async () => { check(await (await sb()).from("conversations").delete().eq("id", c.id)); if (conv.current === c.id) { conv.current = null; setTurns([]); } await load(); })}>Delete</button></div>)}
            {!convs.length && <p className="muted text-sm">None yet.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
