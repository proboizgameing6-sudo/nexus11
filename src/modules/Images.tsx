"use client";
import { useEffect, useState } from "react";
import { api, save } from "@/lib/client";
import { uploadFile } from "@/hooks/useUploader";
import History from "@/components/History";
import { useHistory } from "@/hooks/useHistory";
import { useApp } from "@/components/Shell";
import { ErrorNote, Header, useTask } from "@/components/ui";

const PRESETS = [
  { name: "Image", prefix: "" },
  { name: "App logo", prefix: "A clean, flat, vector-style app logo, centred on a plain background, no mock-up. Subject: " },
  { name: "Icon", prefix: "A simple, bold, single app icon that stays legible at small sizes, no text. Subject: " },
];
type Img = { url: string; base64: string; mime: string; prompt: string };

export default function Images() {
  const { notify } = useApp();
  const [prompt_, setPrompt] = useState("");
  const [preset, setPreset] = useState(0);
  const [ratio, setRatio] = useState("1:1");
  const [images, setImages] = useState<Img[]>([]);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const history = useHistory("image");
  const { error, busy, run } = useTask();
  useEffect(() => { run(async () => setConfigured((await api("/api/status")).image.configured)); }, [run]);

  const bytes = (i: Img) => Uint8Array.from(atob(i.base64), (c) => c.charCodeAt(0));
  const ext = (i: Img) => i.mime.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
  const generate = () => run(async () => {
    const out = await api<{ mime: string; base64: string }>("/api/images", { prompt: PRESETS[preset].prefix + prompt_.trim(), ratio });
    setImages((l) => [{ ...out, prompt: prompt_.trim(), url: `data:${out.mime};base64,${out.base64}` }, ...l].slice(0, 8));
    notify("Image ready");
    await history.add(prompt_.trim());
  });
  const toCloud = (i: Img) => run(async () => {
    await uploadFile(new File([bytes(i)], `nexus-image-${Date.now()}.${ext(i)}`, { type: i.mime }), null, () => {}, new AbortController().signal);
    notify("Image saved to Cloud Files");
  });
  return (
    <div>
      <Header title="Image Creator" />
      {configured === false && <p className="note mb-3">No image provider is configured, so generation is off. Set <code>IMAGE_PROVIDER</code> to <code>openai</code> or <code>gemini</code> with that provider’s key.</p>}
      <form className="panel p-3 mb-3" onSubmit={(e) => { e.preventDefault(); generate(); }}>
        <textarea className="input w-full" rows={3} maxLength={1700} placeholder="Describe the image" aria-label="Prompt" value={prompt_} onChange={(e) => setPrompt(e.target.value)} />
        <div className="toolbar mt-2">
          {PRESETS.map((p, i) => <button type="button" key={p.name} className={`btn ${preset === i ? "primary" : ""}`} onClick={() => setPreset(i)}>{p.name}</button>)}
          <select className="input" aria-label="Aspect ratio" value={ratio} onChange={(e) => setRatio(e.target.value)}><option value="1:1">Square 1:1</option><option value="3:2">Landscape 3:2</option><option value="2:3">Portrait 2:3</option></select>
          <button className="btn primary ml-auto" disabled={busy || !prompt_.trim() || !configured}>{busy ? "Working…" : "Generate"}</button>
        </div>
      </form>
      <ErrorNote error={error} />
      <div className="with-side">
        <div className="tiles">
          {images.map((i, n) => (
            <figure key={n} className="panel p-2">
              <img src={i.url} alt={i.prompt} className="w-full rounded-lg" />
              <figcaption className="muted text-sm line-clamp-2">{i.prompt}</figcaption>
              <div className="toolbar mt-1"><button className="btn" onClick={() => save(`nexus-image.${ext(i)}`, bytes(i), i.mime)}>Download</button><button className="btn" disabled={busy} onClick={() => toCloud(i)}>Save to cloud</button><button className="btn" onClick={() => navigator.clipboard.writeText(i.prompt)}>Copy prompt</button></div>
            </figure>
          ))}
          {!images.length && <p className="muted">Generated images appear here. Save the ones you want to keep; unsaved images are lost when you leave.</p>}
        </div>
        <History items={history.items} onPick={setPrompt} onClear={() => run(history.clear)} />
      </div>
    </div>
  );
}
