import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { z } from "zod";
import { env, need } from "./env";
import { ApiError } from "./errors";

export function adminClient(): SupabaseClient {
  const [url, key] = need("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type Ctx = { req: Request; user: User; db: SupabaseClient; admin: SupabaseClient; params: Record<string, string> };

/**
 * Every private route goes through here: bearer-token auth, rate limit, safe errors.
 * db = acts as the user (RLS applies). admin = bypasses RLS; always filter by user.id.
 */
export function route(bucket: string, perMinute: number, fn: (c: Ctx) => Promise<unknown>) {
  return async (req: Request, context?: { params?: Promise<Record<string, string>> }) => {
    try {
      const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
      if (!token) throw new ApiError(401, "Please sign in.");
      const [url, anon] = need("SUPABASE_URL", "SUPABASE_ANON_KEY");
      const db = createClient(url, anon, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await db.auth.getUser(token);
      if (error || !data.user) throw new ApiError(401, "Your session has expired. Sign in again.");
      // Optional allow-list: stops strangers who sign up from spending your API credit.
      const allowed = env("ALLOWED_EMAILS").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
      if (allowed.length && !(data.user.email_confirmed_at && allowed.includes((data.user.email ?? "").toLowerCase())))
        throw new ApiError(403, "This account is not on the allow-list.");
      const admin = adminClient();
      const limit = await admin.rpc("hit_rate_limit", { p_key: `${data.user.id}:${bucket}`, p_limit: perMinute, p_window: 60 });
      if (limit.error) throw limit.error;
      if (!limit.data) throw new ApiError(429, "Too many requests. Wait a minute and try again.");
      const out = await fn({ req, user: data.user, db, admin, params: (await context?.params) ?? {} });
      return out instanceof Response ? out : Response.json(out ?? { ok: true });
    } catch (e) {
      return fail(e);
    }
  };
}

export function fail(e: unknown) {
  if (e instanceof ApiError) return Response.json({ error: e.message }, { status: e.status });
  if (e instanceof z.ZodError) return Response.json({ error: "Invalid request." }, { status: 400 });
  console.error(e); // details stay on the server
  return Response.json({ error: "Something went wrong on the server." }, { status: 500 });
}

export async function body<T extends z.ZodTypeAny>(req: Request, schema: T, maxBytes = 1_000_000): Promise<z.infer<T>> {
  const text = await req.text();
  if (text.length > maxBytes) throw new ApiError(413, "Request is too large.");
  let json: unknown;
  try { json = JSON.parse(text); } catch { throw new ApiError(400, "Invalid JSON."); }
  return schema.parse(json);
}

export const uuid = (v: string | undefined) => z.string().uuid().parse(v);

/** Supabase calls return errors instead of throwing; this makes failures loud. */
export function ok<R extends { data: any; error: unknown }>(r: R): R["data"] {
  if (r.error) throw r.error;
  return r.data;
}

export const logActivity = (c: Ctx, module: string, action: string) =>
  c.admin.from("activity").insert({ user_id: c.user.id, module, action: action.slice(0, 200) });

export const upstream = async (res: Response, what: string) => {
  if (res.ok) return res;
  console.error(what, res.status, (await res.text()).slice(0, 500));
  const why = res.status === 401 || res.status === 403 ? "rejected the server's credentials"
    : res.status === 429 ? "is rate limiting or out of quota" : `returned an error (${res.status})`;
  throw new ApiError(502, `${what} ${why}.`);
};
