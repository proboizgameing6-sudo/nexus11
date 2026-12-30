// AWS Signature V4 query-string signing (R2 is S3-compatible). Checked against AWS's published example.
import { createHash, createHmac } from "node:crypto";

const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
const hmac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data).digest();
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export type PresignInput = {
  method: "GET" | "PUT" | "POST" | "DELETE" | "HEAD";
  host: string;
  path: string; // unencoded, starts with "/"
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  expires?: number;
  query?: Record<string, string>;
  headers?: Record<string, string>; // become signed headers: the caller must send them exactly
  now?: Date;
};

export function presign(i: PresignInput): string {
  const region = i.region ?? "auto";
  const amzDate = (i.now ?? new Date()).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = amzDate.slice(0, 8);
  const scope = `${day}/${region}/s3/aws4_request`;
  const headers: Record<string, string> = { host: i.host };
  for (const [k, v] of Object.entries(i.headers ?? {})) headers[k.toLowerCase()] = v.trim();
  const names = Object.keys(headers).sort();
  const query: Record<string, string> = {
    ...i.query,
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${i.accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(i.expires ?? 900),
    "X-Amz-SignedHeaders": names.join(";"),
  };
  const qs = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(query[k])}`).join("&");
  const path = i.path.split("/").map(enc).join("/");
  const canonical = [i.method, path, qs, names.map((n) => `${n}:${headers[n]}\n`).join(""), names.join(";"), "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha(canonical)].join("\n");
  const key = hmac(hmac(hmac(hmac("AWS4" + i.secretAccessKey, day), region), "s3"), "aws4_request");
  return `https://${i.host}${path}?${qs}&X-Amz-Signature=${hmac(key, toSign).toString("hex")}`;
}
