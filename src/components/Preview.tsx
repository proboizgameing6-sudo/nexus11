"use client";
import { useEffect, useRef, useState } from "react";

type Log = { level: string; text: string };
/** Runs a document inside the sandboxed /preview-frame. Each run gets a fresh frame. */
export default function Preview({ html }: { html: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [logs, setLogs] = useState<Log[]>([]);
  const [run, setRun] = useState(0);
  useEffect(() => { setLogs([]); setRun((n) => n + 1); }, [html]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      if (e.data?.nexus === "ready") frame.current!.contentWindow!.postMessage({ html }, "*");
      if (e.data?.nexus === "log") setLogs((l) => [...l.slice(-199), { level: String(e.data.level), text: String(e.data.text).slice(0, 4000) }]);
    };
    addEventListener("message", on);
    return () => removeEventListener("message", on);
  }, [html, run]);
  return (
    <div className="flex flex-col h-full">
      <iframe key={run} ref={frame} title="Sandboxed preview" src="/preview-frame" sandbox="allow-scripts allow-modals allow-forms" className="flex-1 w-full bg-white min-h-0" />
      <div className="console" aria-label="Console output">
        {logs.length ? logs.map((l, i) => <div key={i} className={l.level === "error" ? "font-bold underline" : ""}>[{l.level}] {l.text}</div>) : <span className="muted">Console</span>}
      </div>
    </div>
  );
}
