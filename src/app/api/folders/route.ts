import { z } from "zod";
import { body, ok, route } from "@/lib/server/api";
import { ApiError } from "@/lib/server/errors";
import { cleanName } from "@/lib/limits";
import { removeObject } from "@/services/storage";

const id = z.string().uuid();
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: z.string().min(1).max(200), parentId: id.nullable() }),
  z.object({ action: z.literal("rename"), id, name: z.string().min(1).max(200) }),
  z.object({ action: z.literal("move"), id, parentId: id.nullable() }),
  z.object({ action: z.literal("trash"), id }),
  z.object({ action: z.literal("restore"), id }),
  z.object({ action: z.literal("delete"), id }),
]);

export const POST = route("folders", 120, async (c) => {
  const a = await body(c.req, schema);
  const uid = c.user.id;
  if (a.action === "create") {
    ok(await c.admin.from("folders").insert({ user_id: uid, name: cleanName(a.name), parent_id: a.parentId }));
    return {};
  }
  const folder = ok(await c.admin.from("folders").select("id,deleted_at").eq("id", a.id).eq("user_id", uid).maybeSingle());
  if (!folder) throw new ApiError(404, "Folder not found.");
  if (a.action === "rename") ok(await c.admin.from("folders").update({ name: cleanName(a.name) }).eq("id", a.id));
  if (a.action === "move") {
    const r = await c.admin.from("folders").update({ parent_id: a.parentId }).eq("id", a.id);
    if (r.error?.message.includes("folder_cycle")) throw new ApiError(400, "A folder cannot be moved inside itself.");
    ok(r);
  }
  if (a.action === "trash" || a.action === "restore")
    ok(await c.admin.rpc("set_folder_trash", { p_user: uid, p_folder: a.id, p_restore: a.action === "restore" }));
  if (a.action === "delete") {
    if (!folder.deleted_at) throw new ApiError(409, "Move the folder to trash first.");
    const all = ok(await c.admin.from("folders").select("id,parent_id").eq("user_id", uid)) as { id: string; parent_id: string | null }[];
    const ids = [a.id];
    for (let i = 0; i < ids.length; i++) ids.push(...all.filter((f) => f.parent_id === ids[i]).map((f) => f.id));
    const files = ok(await c.admin.from("cloud_files").select("id,r2_key").eq("user_id", uid).in("folder_id", ids)) ?? [];
    for (const f of files) {
      await removeObject(f.r2_key);
      ok(await c.admin.from("cloud_files").delete().eq("id", f.id));
    }
    ok(await c.admin.from("folders").delete().eq("id", a.id)); // children cascade
  }
  return {};
});
