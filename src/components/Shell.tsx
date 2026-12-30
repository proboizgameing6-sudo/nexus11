"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { sb, store, supabase } from "@/lib/client";
import { DEFAULTS, type Settings } from "@/lib/settings";
import { NAV } from "@/lib/nav";
import { Icon } from "./ui";
import Auth from "./Auth";

type App = { session: Session; settings: Settings; update: (p: Partial<Settings>) => void; notify: (text: string) => void };
const Ctx = createContext<App | null>(null);
export const useApp = () => useContext(Ctx)!;

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [state, setState] = useState<"loading" | "unconfigured" | "ready" | "offline">("loading");
  const [session, setSession] = useState<Session | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<{ text: string; at: string }[]>([]);
  const [showNotes, setShowNotes] = useState(false);
  const [unread, setUnread] = useState(0);
  const [query, setQuery] = useState("");
  const touch = useRef<{ x: number; y: number } | null>(null);
  const current = NAV.find((n) => n.href === path) ?? NAV[0];
  const uid = session?.user.id;

  useEffect(() => {
    let off: (() => void) | undefined;
    setSettings({ ...DEFAULTS, ...store.get("settings", {}) });
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js");
    supabase().then(async (c) => {
      if (!c) return setState("unconfigured");
      setSession((await c.auth.getSession()).data.session);
      const sub = c.auth.onAuthStateChange((event, s) => {
        if (event === "PASSWORD_RECOVERY") setRecovering(true);
        setSession(s);
      });
      off = () => sub.data.subscription.unsubscribe();
      setState("ready");
    }).catch(() => setState("offline"));
    return () => off?.();
  }, []);

  useEffect(() => {
    if (!uid) return;
    sb().then((c) => c.from("user_settings").select("data").maybeSingle()).then(({ data }) => {
      if (data) setSettings((s) => { const next = { ...s, ...(data.data as Partial<Settings>) }; store.set("settings", next); return next; });
    });
  }, [uid]);

  useEffect(() => {
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const r = document.documentElement;
      r.dataset.theme = settings.theme === "system" ? (dark.matches ? "dark" : "light") : settings.theme;
      r.dataset.glass = String(settings.glass);
      r.dataset.contrast = String(settings.contrast);
      r.style.fontSize = settings.fontSize + "px";
      r.lang = settings.language;
    };
    apply();
    dark.addEventListener("change", apply);
    return () => dark.removeEventListener("change", apply);
  }, [settings]);

  // Usage time: counted only while this tab is visible and recently used.
  useEffect(() => {
    if (!uid) return;
    let active = Date.now();
    const touchIt = () => (active = Date.now());
    const events = ["pointerdown", "keydown", "pointermove", "scroll"];
    events.forEach((e) => addEventListener(e, touchIt, true));
    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible" || Date.now() - active > 120_000) return;
      const day = new Date().toLocaleDateString("en-CA");
      await (await sb()).rpc("record_heartbeat", { p_module: current.id, p_day: day });
    }, 30_000);
    return () => { clearInterval(timer); events.forEach((e) => removeEventListener(e, touchIt, true)); };
  }, [uid, current.id]);

  useEffect(() => { setOpen(false); setShowNotes(false); }, [path]);

  const update = useCallback((p: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...p };
      store.set("settings", next);
      if (uid) sb().then((c) => c.from("user_settings").upsert({ user_id: uid, data: next, updated_at: new Date().toISOString() })).then((r) => r.error && console.warn(r.error.message));
      return next;
    });
  }, [uid]);

  const notify = useCallback((text: string) => {
    setNotes((n) => [{ text, at: new Date().toLocaleTimeString() }, ...n].slice(0, 30));
    setUnread((u) => u + 1);
    if (settings.notifications && "Notification" in window && Notification.permission === "granted" && document.hidden) {
      navigator.serviceWorker?.ready.then((r) => r.showNotification("NEXUS 11", { body: text })).catch(() => {});
    }
  }, [settings.notifications]);

  if (state === "loading") return <div className="center muted">Loading NEXUS 11…</div>;
  if (state === "offline") return <div className="center"><div className="panel p-6">Cannot reach the server. <button className="btn" onClick={() => location.reload()}>Retry</button></div></div>;
  if (state === "unconfigured") return (
    <div className="center"><div className="panel p-6 max-w-lg">
      <h1 className="text-xl font-semibold mb-2">NEXUS 11 needs Supabase</h1>
      <p className="muted">Sign-in is disabled until <code>SUPABASE_URL</code>, <code>SUPABASE_ANON_KEY</code> and <code>SUPABASE_SERVICE_ROLE_KEY</code> are set in <code>.env.local</code> and the SQL migration has been run. See README.md, “Setup”. Then restart the server.</p>
    </div></div>
  );
  if (!session || recovering) return <Auth recovering={recovering} onRecovered={() => setRecovering(false)} />;

  const label = (n: (typeof NAV)[number]) => n[settings.language];
  const collapsed = settings.sidebar === "collapsed";

  return (
    <Ctx.Provider value={{ session, settings, update, notify }}>
      <div className="flex h-dvh overflow-hidden"
        onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
        onTouchEnd={(e) => {
          const t = touch.current; if (!t) return;
          const dx = e.changedTouches[0].clientX - t.x, dy = Math.abs(e.changedTouches[0].clientY - t.y);
          if (!open && t.x < 32 && dx > 60 && dy < 60) setOpen(true);
          if (open && dx < -60 && dy < 60) setOpen(false);
        }}>
        {open && <div className="scrim" onClick={() => setOpen(false)} />}
        <aside className={`sidebar ${open ? "is-open" : ""} ${collapsed ? "is-collapsed" : ""}`}>
          <div className="flex items-center gap-2 p-3">
            <img src="/icons/icon-192.png" alt="" width={30} height={30} className="rounded-lg" />
            <strong className="side-label tracking-widest">NEXUS 11</strong>
          </div>
          <nav className="flex-1 overflow-y-auto px-2" aria-label="Modules">
            {NAV.map((n) => (
              <Link key={n.id} href={n.href} title={label(n)} className={`navlink ${n.id === current.id ? "active" : ""}`}>
                <Icon d={n.icon} /><span className="side-label">{label(n)}</span>
              </Link>
            ))}
          </nav>
          <div className="p-2 border-t line">
            <Link href="/settings" className="navlink">
              <span className="avatar">{(session.user.email ?? "?")[0].toUpperCase()}</span>
              <span className="side-label truncate">{session.user.email}</span>
            </Link>
            <button className="navlink w-full max-md:hidden" onClick={() => update({ sidebar: collapsed ? "expanded" : "collapsed" })} title="Toggle sidebar (Ctrl+B)">
              <Icon d={collapsed ? "M9 6l6 6-6 6" : "M15 6l-6 6 6 6"} /><span className="side-label">Collapse</span>
            </button>
          </div>
        </aside>
        <div className="flex-1 flex flex-col min-w-0">
          <header className="topbar">
            <button className="btn md:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Icon d="M4 7h16M4 12h16M4 17h16" /></button>
            <form className="flex-1 max-w-xl" onSubmit={(e) => { e.preventDefault(); if (query.trim()) router.push(`/search?q=${encodeURIComponent(query.trim())}`); }}>
              <input id="global-search" className="input w-full" placeholder="Search the web  (Ctrl+K)" aria-label="Search the web" value={query} onChange={(e) => setQuery(e.target.value)} />
            </form>
            <div className="relative ml-auto">
              <button className="btn" aria-label={`Notifications, ${unread} unread`} onClick={() => { setShowNotes(!showNotes); setUnread(0); }}>
                <Icon d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" />{unread > 0 && <span className="badge">{unread}</span>}
              </button>
              {showNotes && (
                <div className="panel popover">
                  {notes.length ? notes.map((n, i) => <p key={i} className="py-1"><span className="muted">{n.at}</span> {n.text}</p>) : <p className="muted">No notifications yet.</p>}
                </div>
              )}
            </div>
          </header>
          <main key={path} className="main">{children}</main>
        </div>
      </div>
      <Shortcuts toggle={() => update({ sidebar: collapsed ? "expanded" : "collapsed" })} />
    </Ctx.Provider>
  );
}

function Shortcuts({ toggle }: { toggle: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).closest(".monaco-editor")) return;
      if (e.key === "k") { e.preventDefault(); document.getElementById("global-search")?.focus(); }
      if (e.key === "b") { e.preventDefault(); toggle(); }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [toggle]);
  return null;
}
