// One endpoint per file, with an "action" for upload steps and management.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { body, logActivity, ok, route, uuid, type Ctx } from "@/lib/server/api";
import { ApiError } from "@/lib/server/errors";
import { env } from "@/lib/server/env";
import { MAX_FILE_BYTES, cleanName, partLength } from "@/lib/limits";
import { abortMultipart, copyObject, downloadUrl, finishMultipart, objectSize, removeObject, signedUrl } from "@/services/storage";

async function own(c: Ctx) {
  const f = ok(await c.admin.from("cloud_files").select("*").eq("id", uuid(c.params.id)).eq("user_id", c.user.id).maybeSingle());
  if (!f) throw new ApiError(404, "File not found.");
  return f;
}
async function folderOk(c: Ctx, id: string | null) {
  if (!id) return;
  const f = ok(await c.admin.from("folders").select("id").eq("id", id).eq("user_id", c.user.id).is("deleted_at", null).maybeSingle());
  if (!f) throw new ApiError(400, "Destination folder not found.");
}

export const GET = route("download", 120, async (c) => {
  const f = await own(c);
  if (f.status !== "ready") throw new ApiError(409, "Upload has not finished.");
  return { url: downloadUrl(f.r2_key, f.name, f.mime, new URL(c.req.url).searchParams.get("inline") === "1") };
});

const actions = z.discriminatedUnion("action", [
  z.object({ action: z.literal("sign-part"), part: z.number().int().min(1).max(100) }),
  z.object({ action: z.literal("complete"), parts: z.array(z.object({ n: z.number().int(), etag: z.string().max(100) })).max(100) }),
  z.object({ action: z.literal("rename"), name: z.string().min(1).max(200) }),
  z.object({ action: z.literal("move"), folderId: z.string().uuid().nullable() }),
  z.object({ action: z.literal("copy"), folderId: z.string().uuid().nullable() }),
  z.object({ action: z.literal("trash") }),
  z.object({ action: z.literal("restore") }),
]);

export const POST = route("file-action", 300, async (c) => {
  const a = await body(c.req, actions);
  const f = await own(c);
  const set = async (v: Record<string, unknown>) => ok(await c.admin.from("cloud_files").update(v).eq("id", f.id).eq("user_id", c.user.id));

  if (a.action === "sign-part") {
    if (f.status !== "pending" || !f.upload_id) throw new ApiError(409, "No multipart upload in progress.");
    return { url: signedUrl("PUT", f.r2_key, { expires: 3600, query: { partNumber: String(a.part), uploadId: f.upload_id },
      headers: { "content-length": String(partLength(f.size, a.part)) } }) };
  }
  if (a.action === "complete") {
    if (f.status !== "pending") throw new ApiError(409, "Upload already completed.");
    if (f.upload_id) await finishMultipart(f.r2_key, f.upload_id, a.parts);
    const actual = await objectSize(f.r2_key);
    if (actual === null) throw new ApiError(409, "The file has not reached storage yet.");
    if (actual !== f.size || actual > MAX_FILE_BYTES) {
      await removeObject(f.r2_key);
      await c.admin.from("cloud_files").delete().eq("id", f.id);
      throw new ApiError(400, "Uploaded size did not match; the file was discarded.");
    }
    await set({ status: "ready", upload_id: null });
    await logActivity(c, "files", `Uploaded ${f.name}`);
    return {};
  }
  if (f.status !== "ready") throw new ApiError(409, "Upload has not finished.");
  if (a.action === "rename") await set({ name: cleanName(a.name) });
  if (a.action === "trash") await set({ deleted_at: new Date().toISOString(), trash_batch: null });
  if (a.action === "restore") {
    const parent = f.folder_id ? ok(await c.admin.from("folders").select("deleted_at").eq("id", f.folder_id).maybeSingle()) : null;
    await set({ deleted_at: null, trash_batch: null, ...(parent?.deleted_at ? { folder_id: null } : {}) });
  }
  if (a.action === "move") { await folderOk(c, a.folderId); await set({ folder_id: a.folderId }); }
  if (a.action === "copy") {
    const id = randomUUID();
    const r = await c.admin.rpc("reserve_upload", { p_user: c.user.id, p_id: id, p_folder: a.folderId, p_name: cleanName(`Copy of ${f.name}`),
      p_size: f.size, p_mime: f.mime, p_quota: Number(env("STORAGE_QUOTA_BYTES") || 10 * 1024 ** 3) });
    if (r.error?.message.includes("quota_exceeded")) throw new ApiError(413, "Not enough storage left.");
    ok(r);
    try {
      await copyObject(f.r2_key, `${c.user.id}/${id}`);
      ok(await c.admin.from("cloud_files").update({ status: "ready" }).eq("id", id));
    } catch (e) {
      await c.admin.from("cloud_files").delete().eq("id", id);
      throw e;
    }
  }
  return {};
});

export const DELETE = route("file-action", 300, async (c) => {
  const f = await own(c);
  if (f.status === "ready" && !f.deleted_at) throw new ApiError(409, "Move the file to trash first.");
  if (f.upload_id) await abortMultipart(f.r2_key, f.upload_id);
  await removeObject(f.r2_key);
  ok(await c.admin.from("cloud_files").delete().eq("id", f.id).eq("user_id", c.user.id));
  return {};
});
