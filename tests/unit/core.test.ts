import { test } from "node:test";
import assert from "node:assert/strict";
import { presign } from "../../src/lib/server/sigv4";
import { MAX_FILE_BYTES, PART_BYTES, cleanName, partCount, partLength } from "../../src/lib/limits";
import { sseData } from "../../src/lib/sse";
import { buildDocument } from "../../src/lib/preview";
import { parseTasks } from "../../src/lib/tasks";
import { localDay, summarize } from "../../src/lib/usage";
import { validPluginUrl } from "../../src/lib/plugins";

test("SigV4 matches AWS's published presigned-URL example", () => {
  const url = presign({ method: "GET", host: "examplebucket.s3.amazonaws.com", path: "/test.txt", region: "us-east-1", expires: 86400,
    accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", now: new Date("2013-05-24T00:00:00Z") });
  assert.match(url, /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/);
});
test("upload parts add up exactly, up to 500 MB", () => {
  for (const size of [1, PART_BYTES, 16 * 1024 * 1024, 16 * 1024 * 1024 + 1, 5 * PART_BYTES, MAX_FILE_BYTES]) {
    let total = 0;
    for (let n = 1; n <= partCount(size); n++) total += partLength(size, n);
    assert.equal(total, size);
  }
  assert.equal(partCount(MAX_FILE_BYTES), 50);
  assert.throws(() => partLength(MAX_FILE_BYTES, 51));
  assert.equal(cleanName("../a/b\u0000.apk"), ".._a_b_.apk");
});
test("SSE parser survives arbitrary chunk boundaries", async () => {
  const bytes = new TextEncoder().encode('data: {"t":"বাংলা"}\r\n\r\ndata: two\n\ndata: [DONE]');
  const stream = new ReadableStream<Uint8Array>({ start(c) { for (const b of bytes) c.enqueue(Uint8Array.of(b)); c.close(); } });
  const got: string[] = [];
  for await (const d of sseData(stream)) got.push(d);
  assert.deepEqual(got, ['{"t":"বাংলা"}', "two", "[DONE]"]);
});
test("preview inlines project files and cannot be broken out of by </script>", () => {
  const doc = buildDocument([
    { path: "index.html", content: '<link rel="stylesheet" href="style.css"><h1>x</h1><script src="script.js"></script>' },
    { path: "style.css", content: "h1{color:red}" },
    { path: "script.js", content: 'const s = "</script>";' },
  ]);
  assert.ok(doc.includes("h1{color:red}") && doc.includes('const s = "<\\/script>";'));
  assert.ok(!doc.includes('src="script.js"') && !doc.includes('href="style.css"'));
});
test("task lists, usage windows and plugin URLs", () => {
  assert.deepEqual(parseTasks("Plan:\n1. **Read**\n- [ ] Write\ntext").map((t) => t.text), ["Read", "Write"]);
  const now = new Date("2026-12-30T12:00:00");
  const s = summarize([{ day: localDay(0, now), module: "ai", seconds: 60 }, { day: localDay(7, now), module: "editor", seconds: 30 }], now);
  assert.deepEqual([s.today, s.week, s.month, s.total], [60, 60, 90, 90]);
  assert.ok(validPluginUrl("https://example.com/x", "https://app.test"));
  for (const bad of ["http://example.com", "javascript:alert(1)", "https://app.test/x"]) assert.ok(!validPluginUrl(bad, "https://app.test"));
});
