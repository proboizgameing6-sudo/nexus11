"use client";
import { useCallback, useEffect, useState } from "react";
import { check, sb } from "@/lib/client";
import { useApp } from "@/components/Shell";

export type Item = { id: string; query: string; created_at: string };
export function useHistory(kind: "web" | "youtube" | "image") {
  const { settings } = useApp();
  const [items, setItems] = useState<Item[]>([]);
  const load = useCallback(async () => setItems(check(await (await sb()).from("history").select("id,query,created_at").eq("kind", kind).order("created_at", { ascending: false }).limit(20)) ?? []), [kind]);
  useEffect(() => { load().catch(() => {}); }, [load]);
  const add = async (query: string) => {
    if (!settings.saveHistory) return;
    check(await (await sb()).from("history").insert({ kind, query: query.slice(0, 2000) }));
    await load();
  };
  const clear = async () => { check(await (await sb()).from("history").delete().eq("kind", kind)); await load(); };
  return { items, add, clear };
}
