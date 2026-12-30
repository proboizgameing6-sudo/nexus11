"use client";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, check, sb } from "@/lib/client";
import { PERMISSIONS, PLUGINS, validPluginUrl, type CustomPlugin } from "@/lib/plugins";
import { useApp } from "@/components/Shell";
import { ErrorNote, Header, useTask } from "@/components/ui";

type Row = { plugin_id: string; enabled: boolean; settings: any };
export default function Plugins() {
  const { session } = useApp();
  const oauth = useSearchParams().get("drive");
  const [status, setStatus] = useState<any>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [files, setFiles] = useState<any[]>([]);
  const [place, setPlace] = useState("");
  const [mapSrc, setMapSrc] = useState("");
  const [driveQ, setDriveQ] = useState("");
  const [running, setRunning] = useState<string | null>(null);
  const [form, setForm] = useState<CustomPlugin>({ name: "", url: "", description: "", permissions: ["allow-scripts"] });
  const { error, run } = useTask();

  const load = useCallback(async () => {
    setStatus(await api("/api/status"));
    setRows(check(await (await sb()).from("plugin_configs").select("plugin_id,enabled,settings")) ?? []);
  }, []);
  useEffect(() => { run(load); }, [run, load]);
  const row = (id: string) => rows.find((r) => r.plugin_id === id);
  const write = (id: string, enabled: boolean, settings: unknown = row(id)?.settings ?? {}) => run(async () => {
    check(await (await sb()).from("plugin_configs").upsert({ user_id: session.user.id, plugin_id: id, enabled, settings }));
    await load();
  });
  const custom = rows.filter((r) => r.plugin_id.startsWith("custom:"));
  const addCustom = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (!validPluginUrl(form.url, location.origin)) throw new Error("Use an https URL on a different site from this app.");
      check(await (await sb()).from("plugin_configs").insert({ plugin_id: `custom:${crypto.randomUUID()}`, enabled: false, settings: form }));
      setForm({ name: "", url: "", description: "", permissions: ["allow-scripts"] });
      await load();
    });
  };

  return (
    <div>
      <Header title="Plugins" />
      {oauth === "connected" && <p className="note mb-3">Google Drive connected.</p>}
      {oauth === "error" && <p className="note error mb-3">Google Drive connection failed. Check the redirect URI and try again.</p>}
      <ErrorNote error={error} />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {PLUGINS.map((p) => {
          const cfg = status?.integrations[p.integration];
          const enabled = row(p.id)?.enabled ?? false;
          const connected = p.id === "google-drive" ? status?.driveConnected : cfg?.configured;
          return (
            <section key={p.id} className="panel p-4">
              <div className="flex gap-2 items-center"><h2 className="font-semibold mr-auto">{p.name}</h2><span className="chip">{!cfg ? "…" : !cfg.configured ? "Needs setup" : connected ? "Connected" : "Not connected"}</span></div>
              <p className="muted">{p.description}</p>
              <p className="text-sm mt-1">Permissions: {p.permissions.join("; ")}</p>
              {cfg && !cfg.configured && <p className="note mt-2">Server setup required: {cfg.missing.join(", ")}</p>}
              <label className="flex gap-2 mt-2"><input type="checkbox" checked={enabled} disabled={!cfg?.configured} onChange={(e) => write(p.id, e.target.checked)} />Enabled</label>
              {enabled && cfg?.configured && p.id === "google-drive" && (
                <div className="mt-2">
                  {status.driveConnected ? (<>
                    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => setFiles((await api(`/api/plugins/google-drive?q=${encodeURIComponent(driveQ)}`)).files)); }}>
                      <input className="input flex-1" placeholder="Search Drive" aria-label="Search Drive" value={driveQ} onChange={(e) => setDriveQ(e.target.value)} /><button className="btn">List</button>
                    </form>
                    {files.map((f) => <a key={f.id} className="row" href={f.webViewLink} target="_blank" rel="noopener noreferrer">{f.name}</a>)}
                    <button className="btn mt-2" onClick={() => run(async () => { await api("/api/plugins/google-drive", undefined, "DELETE"); setFiles([]); await load(); })}>Disconnect and revoke</button>
                  </>) : <button className="btn primary" onClick={() => run(async () => { location.assign((await api("/api/plugins/google-drive", {})).url); })}>Connect with Google</button>}
                </div>
              )}
              {enabled && cfg?.configured && p.id === "google-maps" && (
                <div className="mt-2">
                  <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const q = place || row(p.id)?.settings.home || ""; run(async () => setMapSrc((await api(`/api/plugins/maps?q=${encodeURIComponent(q)}`)).src)); }}>
                    <input className="input flex-1" placeholder={row(p.id)?.settings.home || "Place or address"} aria-label="Place" value={place} onChange={(e) => setPlace(e.target.value)} /><button className="btn">Show</button>
                  </form>
                  <button className="link text-sm" disabled={!place} onClick={() => write(p.id, true, { home: place })}>Save as default place</button>
                  {mapSrc && <iframe title="Map" src={mapSrc} className="w-full h-64 rounded-lg mt-2" referrerPolicy="strict-origin-when-cross-origin" />}
                </div>
              )}
            </section>
          );
        })}
        {custom.map((r) => {
          const s = r.settings as CustomPlugin;
          return (
            <section key={r.plugin_id} className="panel p-4">
              <div className="flex gap-2"><h2 className="font-semibold mr-auto">{s.name}</h2><span className="chip">Custom</span></div>
              <p className="muted">{s.description}</p>
              <p className="text-sm break-all">{s.url}</p>
              <p className="text-sm">Permissions</p>
              {PERMISSIONS.map(([id, label]) => <label key={id} className="flex gap-2 text-sm"><input type="checkbox" checked={s.permissions.includes(id)} onChange={(e) => write(r.plugin_id, r.enabled, { ...s, permissions: e.target.checked ? [...s.permissions, id] : s.permissions.filter((x) => x !== id) })} />{label}</label>)}
              <div className="toolbar mt-2">
                <label className="btn"><input type="checkbox" checked={r.enabled} onChange={(e) => write(r.plugin_id, e.target.checked)} /> Enabled</label>
                {r.enabled && <button className="btn" onClick={() => setRunning(running === r.plugin_id ? null : r.plugin_id)}>{running === r.plugin_id ? "Close" : "Open"}</button>}
                <button className="btn" onClick={() => confirm("Remove plugin?") && run(async () => { check(await (await sb()).from("plugin_configs").delete().eq("plugin_id", r.plugin_id)); await load(); })}>Remove</button>
              </div>
              {running === r.plugin_id && r.enabled && validPluginUrl(s.url, location.origin) && <iframe title={s.name} src={s.url} sandbox={s.permissions.filter((x) => PERMISSIONS.some(([id]) => id === x)).join(" ")} referrerPolicy="no-referrer" className="w-full h-96 rounded-lg bg-white" />}
            </section>
          );
        })}
      </div>
      <form className="panel p-4 mt-3 grid gap-2 md:grid-cols-3" onSubmit={addCustom}>
        <h2 className="font-semibold md:col-span-3">Add a custom plugin (a web page, run in a sandbox)</h2>
        <input className="input" required maxLength={80} placeholder="Name" aria-label="Plugin name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input className="input" required type="url" maxLength={500} placeholder="https://…" aria-label="Plugin URL" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
        <input className="input" maxLength={300} placeholder="Description" aria-label="Plugin description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <button className="btn primary w-fit">Add plugin</button>
      </form>
    </div>
  );
}
