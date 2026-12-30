import { z } from "zod";
import { body, ok, route, uuid } from "@/lib/server/api";
import { ApiError } from "@/lib/server/errors";
import { randomToken, sha256 } from "@/lib/server/crypto";

export const POST = route("share", 30, async (c) => {
  const { fileId, days } = await body(c.req, z.object({ fileId: z.string().uuid(), days: z.number().int().min(1).max(30) }));
  const file = ok(await c.db.from("cloud_files").select("id").eq("id", fileId).eq("status", "ready").is("deleted_at", null).maybeSingle());
  if (!file) throw new ApiError(404, "File not found.");
  const token = randomToken(); // only its hash is stored
  ok(await c.admin.from("share_links").insert({ user_id: c.user.id, file_id: fileId, token_hash: sha256(token),
    expires_at: new Date(Date.now() + days * 86_400_000).toISOString() }));
  return { path: `/share/${token}` };
});

export const DELETE = route("share", 30, async (c) => {
  const fileId = uuid(new URL(c.req.url).searchParams.get("fileId") ?? undefined);
  ok(await c.admin.from("share_links").delete().eq("user_id", c.user.id).eq("file_id", fileId));
  return {};
});
