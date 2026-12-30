"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let pending: Promise<SupabaseClient | null> | null = null;
/** Resolves to null when Supabase is not configured on the server. */
export function supabase() {
  pending ??= fetch("/api/config").then((r) => r.json())
    .then((c) => (c.supabaseUrl && c.supabaseAnonKey ? createClient(c.supabaseUrl, c.supabaseAnonKey) : null))
    .catch((e) => { pending = null; throw e; });
  return pending;
}
export async function sb() {
  const c = await supabase();
  if (!c) throw new Error("Supabase is not configured.");
  return c;
}
export async function apiRaw(path: string, init: RequestInit = {}) {
  const { data } = await (await sb()).auth.getSession();
  const res = await fetch(path, { ...init, headers: {
    "content-type": "application/json", authorization: `Bearer ${data.session?.access_token ?? ""}`, ...init.headers } });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error || `Request failed (${res.status})`);
  }
  return res;
}
export async function api<T = any>(path: string, payload?: unknown, method?: string): Promise<T> {
  const res = await apiRaw(path, { method: method ?? (payload ? "POST" : "GET"), body: payload ? JSON.stringify(payload) : undefined });
  return res.json();
}
export const msg = (e: unknown) => (e instanceof Error ? e.message : (e as any)?.message || "Something went wrong.");
export function check<T>(r: { data: T; error: any }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
export function save(name: string, data: BlobPart, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export const store = {
  get<T>(k: string, fallback: T): T {
    try { const v = localStorage.getItem("nexus:" + k); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
  },
  set(k: string, v: unknown) { try { localStorage.setItem("nexus:" + k, JSON.stringify(v)); } catch { /* quota or private mode */ } },
  clear() { try { Object.keys(localStorage).filter((k) => k.startsWith("nexus:")).forEach((k) => localStorage.removeItem(k)); } catch {} },
};
