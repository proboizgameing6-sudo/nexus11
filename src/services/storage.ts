import { need } from "@/lib/server/env";
import { presign, type PresignInput } from "@/lib/server/sigv4";
import { ApiError } from "@/lib/server/errors";

type Opts = Pick<PresignInput, "query" | "headers" | "expires">;

export function signedUrl(method: PresignInput["method"], key: string, opts: Opts = {}) {
  const [account, accessKeyId, secretAccessKey, bucket] = need(
    "CLOUDFLARE_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME");
  return presign({ method, host: `${account}.r2.cloudflarestorage.com`, path: `/${bucket}/${key}`, accessKeyId, secretAccessKey, ...opts });
}

async function call(method: PresignInput["method"], key: string, opts: Opts = {}, payload?: string) {
  const res = await fetch(signedUrl(method, key, opts), { method, headers: opts.headers, body: payload });
  if (!res.ok && !(method === "DELETE" && res.status === 404)) {
    console.error("R2", method, res.status, await res.text());
    throw new ApiError(502, "File storage returned an error.");
  }
  return res;
}

export async function startMultipart(key: string, mime: string) {
  const res = await call("POST", key, { query: { uploads: "" }, headers: { "content-type": mime } });
  const id = (await res.text()).match(/<UploadId>([^<]+)<\/UploadId>/)?.[1];
  if (!id) throw new ApiError(502, "File storage did not start the upload.");
  return id;
}

export async function finishMultipart(key: string, uploadId: string, parts: { n: number; etag: string }[]) {
  const xml = "<CompleteMultipartUpload>" + parts.sort((a, b) => a.n - b.n).map((p) =>
    `<Part><PartNumber>${p.n}</PartNumber><ETag>${p.etag.replace(/[<>&]/g, "")}</ETag></Part>`).join("") + "</CompleteMultipartUpload>";
  const res = await call("POST", key, { query: { uploadId } }, xml);
  if ((await res.text()).includes("<Error>")) throw new ApiError(502, "File storage could not assemble the file.");
}

export const abortMultipart = (key: string, uploadId: string) => call("DELETE", key, { query: { uploadId } });
export const removeObject = (key: string) => call("DELETE", key);
export const copyObject = async (from: string, to: string) => {
  const bucket = need("R2_BUCKET_NAME")[0];
  const res = await call("PUT", to, { headers: { "x-amz-copy-source": `/${bucket}/${from}` } });
  if ((await res.text()).includes("<Error>")) throw new ApiError(502, "Copy failed.");
};
export async function objectSize(key: string) {
  const res = await fetch(signedUrl("HEAD", key), { method: "HEAD" });
  return res.ok ? Number(res.headers.get("content-length")) : null;
}

/** Only passive media renders inline; everything else (incl. HTML, APK) is forced to download. */
export function downloadUrl(key: string, name: string, mime: string, inline: boolean, expires = 300) {
  const passive = /^(image|video|audio)\/|^application\/pdf$/.test(mime);
  const textual = /^text\/|json|javascript/.test(mime) || /\.(java|txt|md|css|js|json|html)$/i.test(name);
  const view = inline && (passive || textual);
  return signedUrl("GET", key, { expires, query: {
    "response-content-disposition": `${view ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, "_")}`,
    "response-content-type": view ? (passive ? mime : "text/plain; charset=utf-8") : "application/octet-stream",
  } });
}
