// Google Drive over official OAuth 2.0. Tokens are encrypted and readable only by the server.
import { env, need } from "@/lib/server/env";
import { upstream } from "@/lib/server/api";
import { ApiError } from "@/lib/server/errors";
import { open } from "@/lib/server/crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.metadata.readonly";
export const redirectUri = () => `${need("APP_URL")[0].replace(/\/+$/, "")}/api/plugins/google-drive/callback`;

export async function tokenRequest(params: Record<string, string>) {
  const [client_id, client_secret] = need("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET");
  const res = await upstream(await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", body: new URLSearchParams({ client_id, client_secret, ...params }),
  }), "Google sign-in");
  return res.json() as Promise<{ access_token: string; refresh_token?: string }>;
}

async function refreshToken(admin: SupabaseClient, userId: string) {
  const { data } = await admin.from("oauth_tokens").select("encrypted").eq("user_id", userId).eq("provider", "google-drive").maybeSingle();
  return data ? open(data.encrypted) : null;
}

export const driveConnected = async (admin: SupabaseClient, userId: string) =>
  Boolean(env("TOKEN_ENCRYPTION_KEY") && (await refreshToken(admin, userId)));

export async function driveFiles(admin: SupabaseClient, userId: string, q: string) {
  const refresh_token = await refreshToken(admin, userId);
  if (!refresh_token) throw new ApiError(409, "Google Drive is not connected.");
  const { access_token } = await tokenRequest({ grant_type: "refresh_token", refresh_token });
  const safe = q.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const params = new URLSearchParams({
    pageSize: "50", fields: "files(id,name,mimeType,size,modifiedTime,webViewLink)",
    q: `trashed=false${q ? ` and name contains '${safe}'` : ""}`,
  });
  const res = await upstream(await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
    headers: { authorization: `Bearer ${access_token}` },
  }), "Google Drive");
  return (await res.json()).files;
}

export async function revokeDrive(admin: SupabaseClient, userId: string) {
  const token = await refreshToken(admin, userId);
  if (token) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token }) });
  await admin.from("oauth_tokens").delete().eq("user_id", userId).eq("provider", "google-drive");
}
