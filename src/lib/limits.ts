export const MAX_FILE_BYTES = 500 * 1024 * 1024;
export const PART_BYTES = 10 * 1024 * 1024;
export const MULTIPART_THRESHOLD = 16 * 1024 * 1024;

export function partCount(size: number) {
  return size <= MULTIPART_THRESHOLD ? 1 : Math.ceil(size / PART_BYTES);
}
/** Exact byte length of part n (1-based). Signed into the upload URL so R2 rejects anything else. */
export function partLength(size: number, n: number) {
  const total = partCount(size);
  if (!Number.isInteger(n) || n < 1 || n > total) throw new RangeError("bad part number");
  if (total === 1) return size;
  return n < total ? PART_BYTES : size - PART_BYTES * (total - 1);
}
export function cleanName(name: string) {
  return name.replace(/[\u0000-\u001f\u007f/\\]/g, "_").trim().slice(0, 200) || "file";
}
export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
  return `${n.toFixed(n < 10 ? 1 : 0)} ${u[i]}`;
}
