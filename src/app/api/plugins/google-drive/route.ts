import { route, ok } from "@/lib/server/api";
import { need } from "@/lib/server/env";
import { randomToken, sha256 } from "@/lib/server/crypto";
import { DRIVE_SCOPE, driveFiles, redirectUri, revokeDrive } from "@/services/plugins";

export const GET = route("drive", 30, async (c) =>
  ({ files: await driveFiles(c.admin, c.user.id, (new URL(c.req.url).searchParams.get("q") ?? "").slice(0, 100)) }));

/** Begin OAuth. The state is bound both to the user (DB) and to this browser (cookie). */
export const POST = route("drive", 10, async (c) => {
  const [clientId] = need("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "TOKEN_ENCRYPTION_KEY");
  const state = randomToken();
  ok(await c.admin.from("oauth_states").insert({ state_hash: sha256(state), user_id: c.user.id, expires_at: new Date(Date.now() + 600_000).toISOString() }));
  const url = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri(), response_type: "code", scope: DRIVE_SCOPE, access_type: "offline", prompt: "consent", state });
  const secure = redirectUri().startsWith("https:") ? "; Secure" : "";
  return Response.json({ url }, { headers: { "set-cookie": `drive_state=${state}; HttpOnly; SameSite=Lax; Path=/api/plugins/google-drive; Max-Age=600${secure}` } });
});

export const DELETE = route("drive", 10, async (c) => { await revokeDrive(c.admin, c.user.id); });
