// An empty document that runs user code in an opaque origin, with its own CSP.
// "sandbox" without allow-same-origin means the code cannot read the app's storage, cookies or session.
const HTML = `<!doctype html><meta charset="utf-8"><script>
addEventListener("message", function once(e) {
  if (e.source !== parent || typeof e.data?.html !== "string") return;
  removeEventListener("message", once);
  document.open(); document.write(e.data.html); document.close();
});
parent.postMessage({ nexus: "ready" }, "*");
</script>`;

export function GET() {
  return new Response(HTML, { headers: {
    "content-type": "text/html; charset=utf-8",
    "content-security-policy":
      "sandbox allow-scripts allow-modals allow-forms; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https:; " +
      "style-src 'unsafe-inline' https:; img-src https: data: blob:; font-src https: data:; media-src https: data: blob:; connect-src https:; frame-ancestors 'self'",
  } });
}
