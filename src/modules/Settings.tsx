"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, check, save, sb, store } from "@/lib/client";
import type { Settings as S } from "@/lib/settings";
import { useApp } from "@/components/Shell";
import { ErrorNote, Header, useTask } from "@/components/ui";
import pkg from "../../package.json";

const TABLES = ["profiles", "user_settings", "projects", "project_files", "folders", "cloud_files", "conversations", "messages", "task_lists", "history", "usage_daily", "ai_requests", "activity", "plugin_configs"];
const NAMES: Record<string, string> = { supabase: "Supabase", storage: "Cloudflare R2 storage", openai: "OpenAI", gemini: "Gemini", custom: "Custom AI", search: "Web search", youtube: "YouTube", java: "Java runner", googleDrive: "Google Drive", googleMaps: "Google Maps" };

export default function Settings() {
  const { session, settings, update, notify } = useApp();
  const [status, setStatus] = useState<any>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [info, setInfo] = useState("");
  const { error, run } = useTask();
  useEffect(() => {
    run(async () => {
      const p = check(await (await sb()).from("profiles").select("display_name").maybeSingle()) as any;
      setName(p?.display_name ?? "");
      setStatus(await api("/api/status"));
    });
  }, [run]);

  const toggle = (k: keyof S, label: string) => <label className="setting"><span>{label}</span><input type="checkbox" checked={settings[k] as boolean} onChange={(e) => update({ [k]: e.target.checked })} /></label>;
  const select = (k: keyof S, label: string, options: [string | number, string][]) => (
    <label className="setting"><span>{label}</span><select className="input" value={String(settings[k])} onChange={(e) => update({ [k]: typeof settings[k] === "number" ? Number(e.target.value) : e.target.value })}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
  );
  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="panel p-4"><h2 className="font-semibold mb-2">{title}</h2>{children}</section>;
  const exportData = () => run(async () => {
    const c = await sb(), out: Record<string, unknown[]> = {};
    for (const t of TABLES) {
      out[t] = [];
      for (let from = 0; ; from += 500) {
        const rows = check(await c.from(t).select("*").range(from, from + 499)) as unknown[];
        out[t].push(...rows); if (rows.length < 500) break;
      }
    }
    save("nexus11-export.json", JSON.stringify(out, null, 2), "application/json");
  });
  const askNotifications = (on: boolean) => run(async () => {
    if (on && (!("Notification" in window) || (await Notification.requestPermission()) !== "granted")) throw new Error("Notifications are blocked or unsupported in this browser.");
    update({ notifications: on });
  });

  return (
    <div>
      <Header title="Settings" />
      <ErrorNote error={error} />
      {info && <p className="note mb-3">{info}</p>}
      {/* Sections are called as functions so inputs keep focus between renders. */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {Section({ title: "Appearance", children: <>
          {select("theme", "Theme", [["dark", "Dark"], ["light", "Light"], ["system", "Follow system"]])}
          {toggle("glass", "Glass panels (monochrome)")}{toggle("contrast", "High contrast")}
          {select("fontSize", "Font size", [[13, "Small"], [15, "Normal"], [17, "Large"], [19, "Extra large"]])}
          {select("sidebar", "Sidebar (desktop)", [["expanded", "Expanded"], ["collapsed", "Collapsed"]])}
          {select("language", "Language (menu and voice)", [["en", "English"], ["bn", "বাংলা"]])}
        </> })}
        {Section({ title: "Editor and sync", children: <>
          {select("editorFontSize", "Editor font size", [[12, "12"], [14, "14"], [16, "16"], [18, "18"]])}
          {select("editorFont", "Editor font", [["monospace", "System monospace"], ["Consolas, monospace", "Consolas"], ["'Courier New', monospace", "Courier New"], ["Menlo, monospace", "Menlo"]])}
          {toggle("wordWrap", "Word wrap")}{toggle("minimap", "Minimap")}{toggle("autosync", "Auto-sync saved projects to cloud")}
        </> })}
        {Section({ title: "Profile and account", children: <>
          <p className="muted text-sm">{session.user.email}</p>
          <form className="flex gap-2 my-2" onSubmit={(e) => { e.preventDefault(); run(async () => { check(await (await sb()).from("profiles").update({ display_name: name }).eq("id", session.user.id)); setInfo("Profile saved."); }); }}>
            <input className="input flex-1" maxLength={80} aria-label="Display name" placeholder="Display name" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn">Save</button>
          </form>
          <form className="flex gap-2 my-2" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await (await sb()).auth.updateUser({ password }); if (r.error) throw r.error; setPassword(""); setInfo("Password changed."); }); }}>
            <input className="input flex-1" type="password" minLength={8} required autoComplete="new-password" aria-label="New password" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} /><button className="btn">Change</button>
          </form>
          <button className="btn" onClick={() => run(async () => { store.clear(); await (await sb()).auth.signOut(); })}>Log out</button>
        </> })}
        {Section({ title: "Integrations", children: <>
          {status ? Object.entries(status.integrations as Record<string, { configured: boolean; missing: string[] }>).map(([k, v]) => (
            <div key={k} className="setting"><span>{NAMES[k] ?? k}{!v.configured && <span className="muted text-sm block break-all">Missing: {v.missing.join(", ")}</span>}</span><span className="chip">{v.configured ? "Keys set" : "Not set up"}</span></div>
          )) : <p className="muted">Checking…</p>}
          <p className="muted text-sm">“Keys set” means the variables exist; it does not test that the key works. Image provider: {status?.image.provider || "none"}.</p>
          <Link className="link" href="/plugins">Manage plugins</Link>
        </> })}
        {Section({ title: "Privacy, data and notifications", children: <>
          {toggle("saveHistory", "Save chat and search history")}
          <label className="setting"><span>Browser notifications</span><input type="checkbox" checked={settings.notifications} onChange={(e) => askNotifications(e.target.checked)} /></label>
          <div className="toolbar mt-2">
            <button className="btn" onClick={exportData}>Export my data (JSON)</button>
            <button className="btn" onClick={() => confirm("Delete all chat, voice and search history?") && run(async () => { const c = await sb(); check(await c.from("conversations").delete().eq("user_id", session.user.id)); check(await c.from("history").delete().eq("user_id", session.user.id)); setInfo("History deleted."); })}>Delete history</button>
            <button className="btn" onClick={() => confirm("Clear local drafts and cached pages? Unsynced editor work will be lost.") && run(async () => { store.clear(); for (const k of await caches.keys()) await caches.delete(k); notify("Local cache cleared"); location.reload(); })}>Clear local cache</button>
          </div>
          <p className="muted text-sm">The export includes file details, not file contents; download files from Cloud Files.</p>
        </> })}
        {Section({ title: "About", children: <>
          <p>NEXUS 11 · version {pkg.version}</p>
          <p className="muted text-sm">A private AI workspace with eleven modules. Install it from your browser menu (“Install app” or “Add to Home screen”).</p>
        </> })}
      </div>
    </div>
  );
}
