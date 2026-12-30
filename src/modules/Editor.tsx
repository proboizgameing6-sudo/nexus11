"use client";
import MonacoEditor, { loader } from "@monaco-editor/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { check, save, sb, store } from "@/lib/client";
import { buildDocument, type ProjectFile } from "@/lib/preview";
import { useApp } from "@/components/Shell";
import { ErrorNote, Header, useTask } from "@/components/ui";
import Preview from "@/components/Preview";

loader.config({ paths: { vs: "/monaco/vs" } }); // self-hosted by scripts/copy-monaco.mjs

const STARTER: ProjectFile[] = [
  { path: "index.html", content: '<h1>Hello, NEXUS 11</h1>\n<button id="go">Click</button>\n' },
  { path: "style.css", content: "body { font-family: system-ui; padding: 2rem; }\n" },
  { path: "script.js", content: 'document.getElementById("go").onclick = () => console.log("clicked");\n' },
];
const LANG: Record<string, string> = { html: "html", css: "css", js: "javascript", json: "json", java: "java", md: "markdown", ts: "typescript", txt: "plaintext" };
const lang = (p: string) => LANG[p.split(".").pop() ?? ""] ?? "plaintext";
type Draft = { id: string | null; name: string; version: number; files: ProjectFile[]; dirty: boolean };
const fresh: Draft = { id: null, name: "Untitled project", version: 0, files: STARTER, dirty: false };

export default function Editor() {
  const { session, settings, notify } = useApp();
  const key = `draft:${session.user.id}`;
  const [draft, setDraft] = useState<Draft>(() => store.get(key, fresh));
  const [tabs, setTabs] = useState<string[]>(() => draft.files.map((f) => f.path));
  const [active, setActive] = useState(draft.files[0]?.path ?? "");
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [split, setSplit] = useState(55);
  const [doc, setDoc] = useState(() => buildDocument(draft.files));
  const box = useRef<HTMLDivElement>(null);
  const editor = useRef<any>(null);
  const saving = useRef(false);
  const { error, busy, run, setError } = useTask();
  const file = draft.files.find((f) => f.path === active);

  const refresh = useCallback(() => run(async () => {
    setProjects(check(await (await sb()).from("projects").select("id,name").order("updated_at", { ascending: false })) ?? []);
  }), [run]);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { const t = setTimeout(() => { store.set(key, draft); setDoc(buildDocument(draft.files)); }, 500); return () => clearTimeout(t); }, [draft, key]);

  const edit = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p, dirty: true }));
  const sync = useCallback(async () => {
    if (saving.current) return;
    saving.current = true;
    const snapshot = draft;
    try {
      const r = await (await sb()).rpc("save_project", { p_id: snapshot.id, p_name: snapshot.name.trim() || "Untitled project", p_version: snapshot.version, p_files: snapshot.files });
      if (r.error?.message.includes("version_conflict")) throw new Error("This project changed on another device. Reopen it, or use “Save as copy” to keep your version.");
      const row = check(r)[0];
      setDraft((d) => ({ ...d, id: row.id, version: row.version, dirty: d.files !== snapshot.files || d.name !== snapshot.name }));
      refresh();
    } finally { saving.current = false; }
  }, [draft, refresh]);

  useEffect(() => {
    if (!settings.autosync || !draft.id || !draft.dirty || error) return;
    const t = setTimeout(() => run(sync), 4000);
    return () => clearTimeout(t);
  }, [draft, settings.autosync, sync, run, error]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); run(sync); } };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [run, sync]);

  const load = (d: Draft) => { setError(""); setDraft(d); setTabs(d.files.map((f) => f.path)); setActive(d.files[0]?.path ?? ""); };
  const discardOk = () => !draft.dirty || confirm("Discard unsaved changes to this project?");
  const openProject = (id: string) => discardOk() && run(async () => {
    const c = await sb();
    const p = check(await c.from("projects").select("id,name,version").eq("id", id).single());
    const files = check(await c.from("project_files").select("path,content").eq("project_id", id).order("path"));
    load({ ...(p as any), files, dirty: false });
  });
  const openFile = (p: string) => { setTabs((t) => (t.includes(p) ? t : [...t, p])); setActive(p); };
  const validName = (p: string | null) => {
    if (!p) return null;
    if (!/^[\w.\- /]{1,200}$/.test(p) || draft.files.some((f) => f.path === p)) { setError("Use a new, simple file name."); return null; }
    return p;
  };
  const newFile = () => { const p = validName(prompt("File name (e.g. page.js)")); if (p) { edit({ files: [...draft.files, { path: p, content: "" }] }); openFile(p); } };
  const renameFile = () => { const p = validName(prompt("New name", active)); if (p) { edit({ files: draft.files.map((f) => (f.path === active ? { ...f, path: p } : f)) }); setTabs((t) => t.map((x) => (x === active ? p : x))); setActive(p); } };
  const removeFile = () => { if (!confirm(`Delete ${active}?`)) return; const files = draft.files.filter((f) => f.path !== active); edit({ files }); setTabs((t) => t.filter((x) => x !== active)); setActive(files[0]?.path ?? ""); };
  const importFiles = (list: FileList | null) => run(async () => {
    const files = [...draft.files];
    for (const f of Array.from(list ?? [])) {
      if (f.size > 1024 * 1024) throw new Error(`${f.name} is over 1 MB. Put large files in Cloud Files.`);
      if (f.name.endsWith(".nexus.json")) {
        const p = JSON.parse(await f.text());
        if (!Array.isArray(p.files) || !p.files.every((x: any) => typeof x?.path === "string" && typeof x?.content === "string")) throw new Error("Not a NEXUS project file.");
        if (discardOk()) load({ id: null, name: String(p.name ?? "Imported"), version: 0, files: p.files, dirty: true });
        return;
      }
      const i = files.findIndex((x) => x.path === f.name);
      if (i >= 0 && !confirm(`Replace ${f.name}?`)) continue;
      const item = { path: f.name, content: await f.text() };
      if (i >= 0) files[i] = item; else files.push(item);
      setTabs((t) => (t.includes(f.name) ? t : [...t, f.name]));
      setActive(f.name);
    }
    edit({ files });
  });
  const cmd = (id: string) => { editor.current?.focus(); editor.current?.trigger("toolbar", id, null); };
  const drag = (e: React.PointerEvent) => {
    const el = box.current!, move = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect(), stacked = r.width < 800;
      const pct = stacked ? ((ev.clientY - r.top) / r.height) * 100 : ((ev.clientX - r.left) / r.width) * 100;
      setSplit(Math.min(80, Math.max(20, pct)));
    };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
    e.preventDefault(); addEventListener("pointermove", move); addEventListener("pointerup", up);
  };

  return (
    <div className="flex flex-col h-full">
      <Header title="Code Editor">
        <input className="input" aria-label="Project name" value={draft.name} onChange={(e) => edit({ name: e.target.value })} />
        <button className="btn primary" disabled={busy} onClick={() => run(async () => { await sync(); notify("Project saved to cloud"); })}>{draft.dirty ? "Save •" : "Save"}</button>
        <button className="btn" onClick={() => edit({ id: null, version: 0, name: draft.name + " (copy)" })}>Save as copy</button>
        <button className="btn" onClick={() => discardOk() && load(fresh)}>New</button>
        <select className="input" aria-label="Open project" value="" onChange={(e) => e.target.value && openProject(e.target.value)}>
          <option value="">Open…</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {draft.id && <button className="btn" onClick={() => confirm("Delete this cloud project permanently?") && run(async () => { check(await (await sb()).from("projects").delete().eq("id", draft.id!)); load(fresh); refresh(); })}>Delete project</button>}
      </Header>
      <div className="toolbar swipe">
        <button className="btn" onClick={newFile}>+ File</button>
        <button className="btn" disabled={!file} onClick={renameFile}>Rename</button>
        <button className="btn" disabled={!file} onClick={removeFile}>Delete</button>
        <label className="btn">Import<input type="file" multiple hidden onChange={(e) => { importFiles(e.target.files); e.target.value = ""; }} /></label>
        <button className="btn" disabled={!file} onClick={() => save(active.split("/").pop()!, file!.content)}>Export file</button>
        <button className="btn" onClick={() => save(`${draft.name}.nexus.json`, JSON.stringify({ name: draft.name, files: draft.files }, null, 2), "application/json")}>Export project</button>
        <button className="btn" onClick={() => cmd("undo")}>Undo</button>
        <button className="btn" onClick={() => cmd("redo")}>Redo</button>
        <button className="btn" onClick={() => cmd("actions.find")}>Find</button>
        <button className="btn" onClick={() => cmd("editor.action.startFindReplaceAction")}>Replace</button>
        <button className="btn" disabled={!file} onClick={() => run(() => navigator.clipboard.writeText(file!.content))}>Copy all</button>
      </div>
      <ErrorNote error={error} />
      <div className="workbench">
        <ul className="explorer panel">
          {draft.files.map((f) => <li key={f.path}><button className={`row ${f.path === active ? "active" : ""}`} onClick={() => openFile(f.path)}>{f.path}</button></li>)}
        </ul>
        <div ref={box} className="split" style={{ ["--split" as string]: `${split}%` }}>
          <div className="split-a panel">
            <div className="tabs">
              {tabs.filter((t) => draft.files.some((f) => f.path === t)).map((t) => (
                <span key={t} className={`tab ${t === active ? "active" : ""}`}>
                  <button onClick={() => setActive(t)}>{t}</button>
                  <button aria-label={`Close ${t}`} onClick={() => { const rest = tabs.filter((x) => x !== t); setTabs(rest); if (t === active) setActive(rest[0] ?? ""); }}>×</button>
                </span>
              ))}
            </div>
            <div className="flex-1 min-h-0">
              {file ? (
                <MonacoEditor path={file.path} language={lang(file.path)} value={file.content}
                  theme={typeof document !== "undefined" && document.documentElement.dataset.theme === "light" ? "light" : "vs-dark"}
                  onMount={(ed) => (editor.current = ed)}
                  onChange={(v) => { setError(""); setDraft((d) => ({ ...d, dirty: true, files: d.files.map((f) => (f.path === active ? { ...f, content: v ?? "" } : f)) })); }}
                  options={{ fontSize: settings.editorFontSize, fontFamily: settings.editorFont, wordWrap: settings.wordWrap ? "on" : "off", minimap: { enabled: settings.minimap }, automaticLayout: true }} />
              ) : <p className="muted p-4">Open or create a file.</p>}
            </div>
          </div>
          <div className="splitter" role="separator" aria-label="Resize panels" onPointerDown={drag} />
          <div className="split-b panel"><Preview html={doc} /></div>
        </div>
      </div>
    </div>
  );
}
