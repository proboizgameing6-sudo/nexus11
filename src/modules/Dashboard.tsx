"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { check, sb } from "@/lib/client";
import { formatBytes } from "@/lib/limits";
import { NAV } from "@/lib/nav";
import { duration, summarize, type UsageRow } from "@/lib/usage";
import { useApp } from "@/components/Shell";
import { ErrorNote, Header, Icon, useTask } from "@/components/ui";

type Stats = { usage: ReturnType<typeof summarize>; ai: number; tokens: number | null; storage: number; files: number; projects: number; activity: { id: number; module: string; action: string; created_at: string }[] };

export default function Dashboard() {
  const { settings } = useApp();
  const [s, setS] = useState<Stats | null>(null);
  const { error, run } = useTask();
  useEffect(() => {
    run(async () => {
      const c = await sb();
      const rows: UsageRow[] = [];
      for (let from = 0; ; from += 1000) {
        const page = check(await c.from("usage_daily").select("day,module,seconds").order("day").order("module").range(from, from + 999)) as UsageRow[];
        rows.push(...page); if (page.length < 1000) break;
      }
      const count = async (table: string) => { const r = await c.from(table).select("*", { count: "exact", head: true }); if (r.error) throw new Error(r.error.message); return r.count ?? 0; };
      const tokens = check(await c.from("ai_requests").select("input_tokens,output_tokens").not("output_tokens", "is", null).limit(1000)) as any[];
      const files = check(await c.from("cloud_files").select("size").eq("status", "ready").limit(1000)) as { size: number }[];
      setS({
        usage: summarize(rows), ai: await count("ai_requests"), projects: await count("projects"),
        tokens: tokens.length ? tokens.reduce((a, t) => a + (t.input_tokens ?? 0) + (t.output_tokens ?? 0), 0) : null,
        storage: files.reduce((a, f) => a + f.size, 0), files: files.length,
        activity: check(await c.from("activity").select("id,module,action,created_at").order("created_at", { ascending: false }).limit(15)) ?? [],
      });
    });
  }, [run]);
  const name = (id: string) => NAV.find((n) => n.id === id)?.[settings.language] ?? id;
  const max = Math.max(1, ...(s?.usage.daily.map((d) => d.seconds) ?? []));
  const top = s?.usage.modules[0]?.[1] || 1;
  const stat = (label: string, value: string) => <div className="panel p-3"><p className="muted text-sm">{label}</p><p className="text-2xl font-semibold">{value}</p></div>;

  return (
    <div>
      <Header title={name("dashboard")} />
      <div className="quick">{NAV.slice(1).map((n) => <Link key={n.id} href={n.href} className="panel p-3 flex gap-2 items-center"><Icon d={n.icon} /><span className="truncate">{n[settings.language]}</span></Link>)}</div>
      <ErrorNote error={error} />
      {!s ? <p className="muted">{error ? "" : "Loading statistics…"}</p> : (<>
        <div className="stats">
          {stat("Today", duration(s.usage.today))}{stat("Last 7 days", duration(s.usage.week))}{stat("Last 30 days", duration(s.usage.month))}{stat("All time", duration(s.usage.total))}
          {stat("AI requests", String(s.ai))}{stat("Storage used", formatBytes(s.storage))}{stat("Uploaded files", String(s.files))}{stat("Saved projects", String(s.projects))}
          {s.tokens !== null && stat("AI tokens (provider-reported, last 1,000)", s.tokens.toLocaleString())}
        </div>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <section className="panel p-3">
            <h2 className="font-semibold mb-2">Daily usage, last 14 days</h2>
            <div className="bars">{s.usage.daily.map((d) => <div key={d.day} title={`${d.day}: ${duration(d.seconds)}`}><i style={{ height: `${(d.seconds / max) * 100}%` }} /><span>{d.day.slice(8)}</span></div>)}</div>
          </section>
          <section className="panel p-3">
            <h2 className="font-semibold mb-2">Most-used modules</h2>
            {s.usage.modules.slice(0, 6).map(([m, sec]) => <div key={m} className="mb-2"><div className="flex text-sm"><span className="mr-auto">{name(m)}</span>{duration(sec)}</div><div className="meter"><div style={{ width: `${(sec / top) * 100}%` }} /></div></div>)}
            {!s.usage.modules.length && <p className="muted">Usage is counted while you actively use the app.</p>}
          </section>
        </div>
        <section className="panel p-3 mt-3">
          <h2 className="font-semibold mb-2">Recent activity</h2>
          {s.activity.map((a) => <p key={a.id} className="text-sm py-1 border-b line"><span className="muted">{new Date(a.created_at).toLocaleString()} · {name(a.module)}</span> {a.action}</p>)}
          {!s.activity.length && <p className="muted">No activity yet.</p>}
          <p className="muted text-sm mt-2">Billing figures are not shown: check each provider’s own console.</p>
        </section>
      </>)}
    </div>
  );
}
