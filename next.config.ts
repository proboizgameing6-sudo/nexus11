import type { NextConfig } from "next";

const supabase = (() => { try { return new URL(process.env.SUPABASE_URL!).origin; } catch { return ""; } })();
const dev = process.env.NODE_ENV !== "production";
// 'unsafe-inline' for scripts is required by Next without nonces; see docs/SECURITY.md.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  `connect-src 'self' ${supabase} https://*.supabase.co https://*.r2.cloudflarestorage.com https://api.openai.com${dev ? " ws:" : ""}`,
  "frame-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        { key: "Permissions-Policy", value: "camera=(), geolocation=(), payment=(), microphone=(self)" },
      ] },
      // /preview-frame sets its own stricter policy.
      { source: "/((?!preview-frame).*)", headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Frame-Options", value: "DENY" },
      ] },
    ];
  },
};
export default config;
