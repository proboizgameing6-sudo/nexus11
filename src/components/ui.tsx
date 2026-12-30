"use client";
import { useCallback, useEffect, useState } from "react";
import { msg } from "@/lib/client";

export const Icon = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);
export const ErrorNote = ({ error }: { error: string }) => (error ? <div role="alert" className="note error">{error}</div> : null);
export const Empty = ({ children }: { children: React.ReactNode }) => <p className="muted py-8 text-center">{children}</p>;
export const Header = ({ title, children }: { title: string; children?: React.ReactNode }) => (
  <div className="flex flex-wrap items-center gap-2 mb-4"><h1 className="text-xl font-semibold tracking-tight mr-auto">{title}</h1>{children}</div>
);
/** Runs an async action with shared busy/error state. */
export function useTask() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setError(""); setBusy(true);
    try { await fn(); } catch (e) { setError(msg(e)); } finally { setBusy(false); }
  }, []);
  return { error, busy, run, setError };
}
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="overlay" onClick={onClose}>
      <div className="panel modal" role="dialog" aria-modal aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-3"><h2 className="font-semibold mr-auto break-all">{title}</h2><button className="btn" onClick={onClose}>Close</button></div>
        {children}
      </div>
    </div>
  );
}
