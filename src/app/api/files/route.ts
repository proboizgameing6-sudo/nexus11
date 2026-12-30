import { randomUUID } from "node:crypto";
import { z } from "zod";
import { body, ok, route, uuid } from "@/lib/server/api";
import { ApiError } from "@/lib/server/errors";
import { env, need } from "@/lib/server/env";
import { MAX_FILE_BYTES, cleanName, partCount } from "@/lib/limits";
import { abortMultipart, removeObject, signedUrl, startMultipart } from "@/services/storage";

const COLS = "id,name,size,mime,folder_id,created_at,deleted_at";

export const GET = route("files", 120, async ({ req, db }) => {
  const q = new URL(req.url).searchParams;
  const trash = q.get("view") === "trash";
  const search = (q.get("q") ?? "").slice(0, 100).replace(/[%_\\]/g, "\\$&");
  const folder = q.get("folder");
  let files = db.from("cloud_files").select(COLS).eq("status", "ready").limit(500);
  let folders = db.from("folders").select("id,name,parent_id,created_at,deleted_at").limit(500);
  if (trash) {
    files = files.not("deleted_at", "is", null);
    folders = folders.not("deleted_at", "is", null);
  } else {
    files = files.is("deleted_at", null);
    folders = folders.is("deleted_at", null);
    if (search) { files = files.ilike("name", `%${search}%`); folders = folders.ilike("name", `%${search}%`); }
    else if (folder) { files = files.eq("folder_id", uuid(folder)); folders = folders.eq("parent_id", uuid(folder)); }
    else { files = files.is("folder_id", null); folders = folders.is("parent_id", null); }
  }
  const all = ok(await db.from("cloud_files").select("size")) as { size: number }[];
  const tree = ok(await db.from("folders").select("id,name,parent_id").is("deleted_at", null));
  return {
    files: ok(await files), folders: ok(await folders), tree,
    used: all.reduce((s, f) => s + f.size, 0),
    quota: Number(env("STORAGE_QUOTA_BYTES") || 10 * 1024 ** 3),
  };
});

const create = z.object({
  name: z.string().min(1).max(500),
  size: z.number().int().positive(),
  mime: z.string().max(200).regex(/^[\w.+-]+\/[\w.+-]+$/).or(z.literal("")),
  folderId: z.string().uuid().nullable(),
});

export const POST = route("upload", 60, async (c) => {
  const input = await body(c.req, create);
  if (input.size > MAX_FILE_BYTES) throw new ApiError(413, "Files are limited to 500 MB.");
  need("CLOUDFLARE_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME");

  // Release abandoned uploads so they stop counting against quota.
  const stale = ok(await c.admin.from("cloud_files").select("id,r2_key,upload_id").eq("user_id", c.user.id)
    .eq("status", "pending").lt("created_at", new Date(Date.now() - 86_400_000).toISOString()));
  for (const s of stale ?? []) {
    if (s.upload_id) await abortMultipart(s.r2_key, s.upload_id);
    await removeObject(s.r2_key);
    await c.admin.from("cloud_files").delete().eq("id", s.id);
  }

  const id = randomUUID();
  const mime = input.mime || "application/octet-stream";
  const r = await c.admin.rpc("reserve_upload", {
    p_user: c.user.id, p_id: id, p_folder: input.folderId, p_name: cleanName(input.name), p_size: input.size,
    p_mime: mime, p_quota: Number(env("STORAGE_QUOTA_BYTES") || 10 * 1024 ** 3),
  });
  if (r.error?.message.includes("quota_exceeded")) throw new ApiError(413, "Not enough storage left.");
  if (r.error?.message.includes("bad_folder")) throw new ApiError(400, "That folder no longer exists.");
  ok(r);

  const key = `${c.user.id}/${id}`;
  const parts = partCount(input.size);
  if (parts === 1) {
    return { id, parts, url: signedUrl("PUT", key, { expires: 3600, headers: { "content-length": String(input.size), "content-type": mime } }) };
  }
  try {
    const uploadId = await startMultipart(key, mime);
    ok(await c.admin.from("cloud_files").update({ upload_id: uploadId }).eq("id", id));
    return { id, parts };
  } catch (e) {
    await c.admin.from("cloud_files").delete().eq("id", id);
    throw e;
  }
});
