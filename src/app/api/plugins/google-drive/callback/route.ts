import { adminClient, ok } from "@/lib/server/api";
import { seal, sha256 } from "@/lib/server/crypto";
import { redirectUri, tokenRequest } from "@/services/plugins";

export async function GET(req: Request) {
  const done = (result: string) => new Response(null, { status: 302, headers: {
    location: `/plugins?drive=${result}`, "set-cookie": "drive_state=; Path=/api/plugins/google-drive; Max-Age=0" } });
  try {
    const p = new URL(req.url).searchParams;
    const state = p.get("state") ?? "";
    const cookie = req.headers.get("cookie")?.match(/(?:^|;\s*)drive_state=([^;]+)/)?.[1];
    if (!state || state !== cookie) return done("error");
    const admin = adminClient();
    const row = ok(await admin.from("oauth_states").delete().eq("state_hash", sha256(state))
      .gt("expires_at", new Date().toISOString()).select("user_id").maybeSingle());
    const code = p.get("code");
    if (!row || !code) return done("error");
    const tokens = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });
    if (!tokens.refresh_token) return done("error");
    ok(await admin.from("oauth_tokens").upsert({ user_id: row.user_id, provider: "google-drive", encrypted: seal(tokens.refresh_token) }));
    return done("connected");
  } catch (e) {
    console.error(e);
    return done("error");
  }
}
