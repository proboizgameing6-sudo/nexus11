// Public: whoever holds an unexpired link gets a one-minute download URL.
import { adminClient, fail, ok } from "@/lib/server/api";
import { sha256 } from "@/lib/server/crypto";
import { downloadUrl } from "@/services/storage";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const admin = adminClient();
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
    if (!ok(await admin.rpc("hit_rate_limit", { p_key: `share:${ip}`, p_limit: 30, p_window: 60 })))
      return new Response("Too many requests", { status: 429 });
    const link = ok(await admin.from("share_links").select("file_id").eq("token_hash", sha256(token))
      .gt("expires_at", new Date().toISOString()).maybeSingle());
    const file = link && ok(await admin.from("cloud_files").select("r2_key,name,mime").eq("id", link.file_id)
      .eq("status", "ready").is("deleted_at", null).maybeSingle());
    if (!file) return new Response("This link has expired or was removed.", { status: 404 });
    return new Response(null, { status: 302, headers: { location: downloadUrl(file.r2_key, file.name, file.mime, false, 60), "cache-control": "no-store" } });
  } catch (e) {
    return fail(e);
  }
}
