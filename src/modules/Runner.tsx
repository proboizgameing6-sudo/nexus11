"use client";
import { useState } from "react";
import { api, save, store } from "@/lib/client";
import { buildDocument, compose, type ProjectFile } from "@/lib/preview";
import { useApp } from "@/components/Shell";
import { ErrorNote, Header, useTask } from "@/components/ui";
import Preview from "@/components/Preview";

const MODES = ["HTML", "CSS", "JavaScript", "Combined", "Java"] as const;
type Mode = (typeof MODES)[number];
const START: Record<Mode, string> = {
  HTML: "<h1>Hello</h1>\n<p>Edit me.</p>",
  CSS: "h1 { letter-spacing: .2em; }\nbutton { padding: .5rem 1rem; }",
  JavaScript: 'const nums = [1, 2, 3];\nconsole.log("sum", nums.reduce((a, b) => a + b, 0));',
  Combined: '<h1>Counter</h1>\n<button id="b">0</button>\n<style>button{font-size:2rem}</style>\n<script>\n  let n = 0; b.onclick = () => (b.textContent = ++n);\n</script>',
  Java: 'import java.util.*;\n\npublic class Main {\n  public static void main(String[] args) {\n    Scanner in = new Scanner(System.in);\n    String name = in.hasNextLine() ? in.nextLine() : "world";\n    System.out.println("Hello, " + name + "!");\n  }\n}\n',
};
const EXT: Record<Mode, string> = { HTML: "index.html", CSS: "style.css", JavaScript: "script.js", Combined: "page.html", Java: "Main.java" };
const SAMPLE = '<h1>Heading</h1><p>Sample paragraph with a <a href="#">link</a>.</p><button>Button</button><ul><li>One</li><li>Two</li></ul>';
type JavaResult = { status: string; stdout: string; stderr: string; compile: string; message: string; time: string | null; memory: number | null };

export default function Runner() {
  const { session } = useApp();
  const [mode, setMode] = useState<Mode>("HTML");
  const [code, setCode] = useState<Record<Mode, string>>(() => ({ ...START, ...store.get(`runner:${session.user.id}`, {}) }));
  const [stdin, setStdin] = useState("");
  const [doc, setDoc] = useState("");
  const [result, setResult] = useState<JavaResult | null>(null);
  const { error, busy, run } = useTask();
  const src = code[mode];
  const set = (v: string) => { const next = { ...code, [mode]: v }; setCode(next); store.set(`runner:${session.user.id}`, next); };

  const go = () => {
    if (mode === "Java") return run(async () => { setResult(null); setResult(await api("/api/run/java", { source: src, stdin })); });
    const html = mode === "HTML" ? compose(src, "", "") : mode === "CSS" ? compose(SAMPLE, src, "")
      : mode === "JavaScript" ? compose("", "", src) : compose(src, "", "");
    setDoc(html + `<!--${Date.now()}-->`);
  };
  const runProject = () => {
    const d = store.get<{ files: ProjectFile[] } | null>(`draft:${session.user.id}`, null);
    setMode("Combined");
    setDoc(d ? buildDocument(d.files) + `<!--${Date.now()}-->` : compose("<p>No editor project yet.</p>", "", ""));
  };

  return (
    <div className="flex flex-col h-full">
      <Header title="Code Runner">
        {MODES.map((m) => <button key={m} className={`btn ${m === mode ? "primary" : ""}`} onClick={() => { setMode(m); setDoc(""); setResult(null); }}>{m}</button>)}
      </Header>
      <p className="note mb-3">{mode === "Java"
        ? "Java does not run in a browser. Your code is sent to the configured remote sandbox (Judge0-compatible) and only the output comes back. The public class must be named Main."
        : "HTML, CSS and JavaScript run in your browser inside an isolated sandbox that cannot read your account. Java runs separately, on a remote service."}</p>
      <div className="toolbar">
        <button className="btn primary" disabled={busy} onClick={go}>{busy ? "Running…" : "▶ Run"}</button>
        <button className="btn" onClick={() => { set(START[mode]); setDoc(""); setResult(null); }}>Reset</button>
        <button className="btn" onClick={() => save(EXT[mode], src)}>Download</button>
        {mode !== "Java" && <button className="btn" onClick={runProject}>Run my editor project</button>}
      </div>
      <ErrorNote error={error} />
      <div className="grid md:grid-cols-2 gap-3 flex-1 min-h-0">
        <div className="flex flex-col gap-2 min-h-[18rem]">
          <textarea className="input code flex-1" aria-label={`${mode} source`} spellCheck={false} value={src} onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); go(); }
              if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); document.execCommand("insertText", false, "  "); }
            }} />
          {mode === "Java" && <textarea className="input code h-20" aria-label="Standard input" placeholder="Standard input (optional)" value={stdin} onChange={(e) => setStdin(e.target.value)} />}
        </div>
        <div className="panel min-h-[18rem] overflow-hidden">
          {mode !== "Java" ? (doc ? <Preview html={doc} /> : <p className="muted p-4">Press Run (Ctrl+Enter).</p>) : (
            <div className="p-4 overflow-auto h-full" aria-live="polite">
              <p><strong>Status:</strong> {busy ? "Compiling and running…" : result?.status ?? "Idle"}{result?.time ? ` · ${result.time}s` : ""}{result?.memory ? ` · ${result.memory} KB` : ""}</p>
              {([["Compiler", result?.compile], ["Console output", result?.stdout], ["Runtime errors", result?.stderr], ["Runner message", result?.message]] as const)
                .map(([t, v]) => v ? <section key={t}><h3 className="muted mt-3">{t}</h3><pre className="code whitespace-pre-wrap">{v}</pre></section> : null)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
