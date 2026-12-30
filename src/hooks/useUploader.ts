"use client";
import { useRef, useState } from "react";
import { api, msg } from "@/lib/client";
import { MAX_FILE_BYTES, PART_BYTES, partLength } from "@/lib/limits";

export type Upload = { key: number; name: string; progress: number; error?: string; done?: boolean; cancel: () => void };

function put(url: string, blob: Blob, type: string | null, onProgress: (b: number) => void, signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    const x = new XMLHttpRequest();
    const abort = () => x.abort();
    x.open("PUT", url);
    if (type) x.setRequestHeader("content-type", type);
    x.upload.onprogress = (e) => onProgress(e.loaded);
    x.onload = () => (x.status < 300 ? resolve(x.getResponseHeader("etag") ?? "") : reject(new Error(`Storage rejected the upload (${x.status}).`)));
    x.onerror = () => reject(new Error("Upload failed. Check your connection and the R2 CORS rule."));
    x.onabort = () => reject(new Error("Cancelled"));
    x.onloadend = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort);
    if (signal.aborted) return reject(new Error("Cancelled"));
    x.send(blob);
  });
}
const retry = async <T,>(fn: () => Promise<T>, signal: AbortSignal) => {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) { if (i >= 2 || signal.aborted) throw e; await new Promise((r) => setTimeout(r, 1000 * (i + 1))); }
  }
};

export async function uploadFile(file: File, folderId: string | null, onProgress: (pct: number) => void, signal: AbortSignal) {
  if (file.size > MAX_FILE_BYTES) throw new Error("Files are limited to 500 MB.");
  if (!file.size) throw new Error("Empty files cannot be uploaded.");
  const mime = /^[\w.+-]+\/[\w.+-]+$/.test(file.type) ? file.type : "application/octet-stream";
  const init = await api<{ id: string; parts: number; url?: string }>("/api/files", { name: file.name, size: file.size, mime, folderId });
  try {
    const parts: { n: number; etag: string }[] = [];
    if (init.url) {
      await retry(() => put(init.url!, file, mime, (b) => onProgress((b / file.size) * 100), signal), signal);
    } else {
      const loaded = new Array(init.parts).fill(0);
      let next = 1;
      const worker = async () => {
        while (next <= init.parts) {
          const n = next++;
          const start = (n - 1) * PART_BYTES;
          const blob = file.slice(start, start + partLength(file.size, n));
          const etag = await retry(async () => {
            const { url } = await api<{ url: string }>(`/api/files/${init.id}`, { action: "sign-part", part: n });
            return put(url, blob, null, (b) => { loaded[n - 1] = b; onProgress((loaded.reduce((a, c) => a + c, 0) / file.size) * 100); }, signal);
          }, signal);
          if (!etag) throw new Error("R2 CORS must expose the ETag header.");
          parts.push({ n, etag });
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    }
    await api(`/api/files/${init.id}`, { action: "complete", parts });
  } catch (e) {
    await api(`/api/files/${init.id}`, undefined, "DELETE").catch(() => {});
    throw e;
  }
}

export function useUploader(onDone: (name: string) => void) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const counter = useRef(0);
  const start = (files: File[], folderId: string | null) => {
    for (const file of files) {
      const key = ++counter.current;
      const ctl = new AbortController();
      const patch = (p: Partial<Upload>) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...p } : x)));
      setUploads((u) => [...u, { key, name: file.name, progress: 0, cancel: () => ctl.abort() }]);
      uploadFile(file, folderId, (progress) => patch({ progress }), ctl.signal)
        .then(() => { patch({ progress: 100, done: true }); onDone(file.name); })
        .catch((e) => patch({ error: msg(e) }));
    }
  };
  return { uploads, start, clear: () => setUploads((u) => u.filter((x) => !x.done && !x.error)) };
}
