"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatBytes } from "@/lib/limits";
import { useUploader } from "@/hooks/useUploader";
import { useApp } from "@/components/Shell";
import { Empty, ErrorNote, Header, Modal, useTask } from "@/components/ui";

type F = { id: string; name: string; size: number; mime: string; folder_id: string | null; created_at: string; deleted_at: string | null };
type D = { id: string; name: string; parent_id: string | null; created_at: string; deleted_at: string | null };
type Data = { files: F[]; folders: D[]; tree: D[]; used: number; quota: number };
type Sort = "name" | "date" | "size";

export default function Files() {
  const { notify } = useApp();
  const [data, setData] = useState<Data | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [trash, setTrash] = useState(false);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("name");
  const [grid, setGrid] = useState(true);
  const [selected, setSelected] = useState<{ file?: F; folder?: D } | null>(null);
  const [preview, setPreview] = useState<{ url: string; text?: string } | null>(null);
  const [drag, setDrag] = useState(false);
  const { error, busy, run } = useTask();

  const fetchData = useCallback(async () => {
    const p = new URLSearchParams({ ...(trash ? { view: "trash" } : {}), ...(folder ? { folder } : {}), ...(q ? { q } : {}) });
    setData(await api(`/api/files?${p}`));
  }, [trash, folder, q]);
  const load = useCallback(() => run(fetchData), [run, fetchData]);
  useEffect(() => { const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [load, q]);
  const { uploads, start, clear } = useUploader((name) => { notify(`Uploaded ${name}`); load(); });

  const close = () => { setSelected(null); setPreview(null); };
  const act = (fn: () => Promise<unknown>) => run(async () => { await fn(); close(); await fetchData(); });
  const file = (id: string, body: object) => api(`/api/files/${id}`, body);
  const dir = (body: object) => api("/api/folders", body);
  const by = (a: F | D, b: F | D) => sort === "name" ? a.name.localeCompare(b.name) : sort === "date" ? b.created_at.localeCompare(a.created_at) : ((b as F).size ?? 0) - ((a as F).size ?? 0);

  const crumbs: D[] = [];
  for (let c = data?.tree.find((d) => d.id === folder); c && crumbs.length < 30; c = data?.tree.find((d) => d.id === c!.parent_id)) crumbs.unshift(c);
  const pathName = (d: D): string => { const p = data?.tree.find((x) => x.id === d.parent_id); return p ? `${pathName(p)} / ${d.name}` : d.name; };

  const showPreview = (f: F) => run(async () => {
    const textual = (/^text\/|json|javascript/.test(f.mime) || /\.(java|txt|md|css|js|json|html|ts)$/i.test(f.name)) && f.size < 500_000;
    const { url } = await api<{ url: string }>(`/api/files/${f.id}?inline=1`);
    setPreview({ url, text: textual ? await (await fetch(url)).text() : undefined });
  });
  const download = (f: F) => run(async () => { const { url } = await api<{ url: string }>(`/api/files/${f.id}`); location.assign(url); });
  const share = (f: F) => run(async () => {
    const days = Number(prompt("Link expires after how many days? (1–30)", "7"));
    if (!days) return;
    const { path } = await api<{ path: string }>("/api/share", { fileId: f.id, days });
    const url = location.origin + path;
    await navigator.clipboard?.writeText(url).catch(() => {});
    prompt("Anyone with this link can download the file. Copy it now; it is shown only once.", url);
  });
  const chooser = (label: string, onPick: (id: string | null) => void, exclude?: string) => (
    <select className="input" aria-label={label} value="" onChange={(e) => e.target.value && onPick(e.target.value === "root" ? null : e.target.value)}>
      <option value="">{label}…</option><option value="root">My files (top level)</option>
      {data?.tree.filter((d) => d.id !== exclude).map((d) => <option key={d.id} value={d.id}>{pathName(d)}</option>)}
    </select>
  );
  const f = selected?.file, d = selected?.folder;
  const pct = data ? Math.min(100, (data.used / data.quota) * 100) : 0;

  return (
    <div className="min-h-full" onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); if (!trash) start(Array.from(e.dataTransfer.files), folder); }}>
      <Header title={trash ? "Trash" : "Cloud Files"}>
        <label className="btn primary">Upload<input type="file" multiple hidden onChange={(e) => { start(Array.from(e.target.files ?? []), folder); e.target.value = ""; }} /></label>
        <button className="btn" disabled={trash} onClick={() => { const name = prompt("Folder name"); if (name) act(() => dir({ action: "create", name, parentId: folder })); }}>New folder</button>
        <button className="btn" onClick={() => { setTrash(!trash); setFolder(null); setQ(""); }}>{trash ? "Back to files" : "Trash"}</button>
      </Header>
      {data && <div className="mb-3"><div className="meter" role="meter" aria-valuenow={Math.round(pct)} aria-label="Storage used"><div style={{ width: `${pct}%` }} /></div><p className="muted text-sm">{formatBytes(data.used)} of {formatBytes(data.quota)} used (includes trash). Max 500 MB per file.</p></div>}
      <div className="toolbar">
        <input className="input flex-1" placeholder="Search file names" aria-label="Search files" value={q} disabled={trash} onChange={(e) => setQ(e.target.value)} />
        <select className="input" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as Sort)}><option value="name">Name</option><option value="date">Newest</option><option value="size">Largest</option></select>
        <button className="btn" onClick={() => setGrid(!grid)}>{grid ? "List view" : "Grid view"}</button>
      </div>
      {!trash && !q && <nav className="mb-3" aria-label="Folder path"><button className="link" onClick={() => setFolder(null)}>My files</button>{crumbs.map((c) => <span key={c.id}> / <button className="link" onClick={() => setFolder(c.id)}>{c.name}</button></span>)}</nav>}
      <ErrorNote error={error} />
      {uploads.length > 0 && (
        <div className="panel p-3 mb-3">
          {uploads.map((u) => (
            <div key={u.key} className="mb-2">
              <div className="flex gap-2 text-sm"><span className="truncate mr-auto">{u.name}</span><span>{u.error ?? (u.done ? "Done" : `${Math.floor(u.progress)}%`)}</span>{!u.done && !u.error && <button className="link" onClick={u.cancel}>Cancel</button>}</div>
              <div className="meter"><div style={{ width: `${u.progress}%` }} /></div>
            </div>
          ))}
          <button className="link text-sm" onClick={clear}>Clear finished</button>
        </div>
      )}
      <div className={`${grid ? "tiles" : "rows"} ${drag ? "outline-dashed outline-2" : ""}`}>
        {[...(data?.folders ?? [])].sort(by).map((x) => (
          <div key={x.id} className="panel item">
            <button className="item-main" onClick={() => (trash ? setSelected({ folder: x }) : (setFolder(x.id), setQ("")))}><span className="ext">DIR</span><span className="truncate">{x.name}</span></button>
            <button className="btn" aria-label={`Actions for ${x.name}`} onClick={() => setSelected({ folder: x })}>⋯</button>
          </div>
        ))}
        {[...(data?.files ?? [])].sort(by).map((x) => (
          <div key={x.id} className="panel item">
            <button className="item-main" onClick={() => setSelected({ file: x })}>
              <span className="ext">{x.name.includes(".") ? x.name.split(".").pop()!.slice(0, 4).toUpperCase() : "FILE"}</span>
              <span className="truncate">{x.name}</span><span className="muted text-sm whitespace-nowrap">{formatBytes(x.size)} · {new Date(x.created_at).toLocaleDateString()}</span>
            </button>
          </div>
        ))}
      </div>
      {data && !data.files.length && !data.folders.length && <Empty>{trash ? "Trash is empty." : q ? "No matches." : "Drop files here or press Upload."}</Empty>}
      {busy && <p className="muted">Working…</p>}

      {f && (
        <Modal title={f.name} onClose={close}>
          <p className="muted text-sm mb-3">{formatBytes(f.size)} ({f.size.toLocaleString()} bytes) · {f.mime} · uploaded {new Date(f.created_at).toLocaleString()}</p>
          <ErrorNote error={error} />
          <div className="toolbar">
            {f.deleted_at ? (<>
              <button className="btn" onClick={() => act(() => file(f.id, { action: "restore" }))}>Restore</button>
              <button className="btn" onClick={() => confirm("Delete permanently?") && act(() => api(`/api/files/${f.id}`, undefined, "DELETE"))}>Delete forever</button>
            </>) : (<>
              <button className="btn primary" onClick={() => download(f)}>Download</button>
              <button className="btn" onClick={() => showPreview(f)}>Preview</button>
              <button className="btn" onClick={() => { const name = prompt("New name", f.name); if (name) act(() => file(f.id, { action: "rename", name })); }}>Rename</button>
              {chooser("Move to", (folderId) => act(() => file(f.id, { action: "move", folderId })))}
              {chooser("Copy to", (folderId) => act(() => file(f.id, { action: "copy", folderId })))}
              <button className="btn" onClick={() => share(f)}>Share link</button>
              <button className="btn" onClick={() => act(async () => { await api(`/api/share?fileId=${f.id}`, undefined, "DELETE"); notify("Share links revoked"); })}>Revoke links</button>
              <button className="btn" onClick={() => act(() => file(f.id, { action: "trash" }))}>Move to trash</button>
            </>)}
          </div>
          {preview && (preview.text !== undefined ? <pre className="code preview-box">{preview.text}</pre>
            : f.mime.startsWith("image/") ? <img src={preview.url} alt={f.name} className="preview-box" />
            : f.mime.startsWith("video/") ? <video src={preview.url} controls className="preview-box" />
            : f.mime.startsWith("audio/") ? <audio src={preview.url} controls className="w-full" />
            : f.mime === "application/pdf" ? <p><a className="link" href={preview.url} target="_blank" rel="noreferrer">Open PDF in a new tab</a></p>
            : <p className="muted">No preview for this file type. Download it instead.</p>)}
        </Modal>
      )}
      {d && (
        <Modal title={d.name} onClose={close}>
          <ErrorNote error={error} />
          <div className="toolbar">
            {d.deleted_at ? (<>
              <button className="btn" onClick={() => act(() => dir({ action: "restore", id: d.id }))}>Restore with contents</button>
              <button className="btn" onClick={() => confirm("Permanently delete this folder and everything in it?") && act(() => dir({ action: "delete", id: d.id }))}>Delete forever</button>
            </>) : (<>
              <button className="btn" onClick={() => { const name = prompt("New name", d.name); if (name) act(() => dir({ action: "rename", id: d.id, name })); }}>Rename</button>
              {chooser("Move to", (parentId) => act(() => dir({ action: "move", id: d.id, parentId })), d.id)}
              <button className="btn" onClick={() => act(() => dir({ action: "trash", id: d.id }))}>Move to trash</button>
            </>)}
          </div>
        </Modal>
      )}
    </div>
  );
}
