export type ProjectFile = { path: string; content: string };

/** Forwards console output and errors from the sandbox to the app. */
export const CONSOLE_HOOK = `<script>(()=>{const s=(level,a)=>parent.postMessage({nexus:"log",level,text:a.map(x=>{try{return typeof x==="string"?x:x instanceof Error?x.stack||x.message:JSON.stringify(x)}catch{return String(x)}}).join(" ")},"*");for(const k of["log","info","warn","error"]){const o=console[k];console[k]=(...a)=>{s(k,a);o.apply(console,a)}}addEventListener("error",e=>s("error",[e.message+(e.lineno?" (line "+e.lineno+")":"")]));addEventListener("unhandledrejection",e=>s("error",["Unhandled: "+e.reason]))})()</script>`;

const safeScript = (js: string) => js.replace(/<\/script/gi, "<\\/script");
const safeStyle = (css: string) => css.replace(/<\/style/gi, "<\\/style");

export function compose(html: string, css: string, js: string) {
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${CONSOLE_HOOK}<style>html{background:#fff;color:#000}${safeStyle(css)}</style>${html}<script>${safeScript(js)}</script>`;
}
/** index.html (or the first .html) plus every .css and .js file in the project. */
export function buildDocument(files: ProjectFile[]) {
  const html = files.find((f) => f.path === "index.html") ?? files.find((f) => f.path.endsWith(".html"));
  const join = (ext: string, sep: string) => files.filter((f) => f.path.endsWith(ext)).map((f) => f.content).join(sep);
  // Local <link>/<script src> tags are removed because their contents are inlined.
  const body = (html?.content ?? "").replace(/<link[^>]+href=["'](?!https?:)[^"']+\.css["'][^>]*>/gi, "")
    .replace(/<script[^>]+src=["'](?!https?:)[^"']+\.js["'][^>]*>\s*<\/script>/gi, "");
  return compose(body, join(".css", "\n"), join(".js", "\n;\n"));
}
