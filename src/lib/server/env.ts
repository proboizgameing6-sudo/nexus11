import { ApiError } from "./errors";

export const env = (name: string) => process.env[name]?.trim() || "";

export function need(...names: string[]): string[] {
  const missing = names.filter((n) => !env(n));
  if (missing.length) {
    console.error("Missing environment variables:", missing.join(", "));
    throw new ApiError(503, "This feature is not configured yet. See Settings → Integrations.");
  }
  return names.map(env);
}

export const list = (name: string, fallback: string) =>
  (env(name) || fallback).split(",").map((s) => s.trim()).filter(Boolean);

export const REQUIRED = {
  supabase: ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"],
  storage: ["CLOUDFLARE_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"],
  openai: ["OPENAI_API_KEY"],
  gemini: ["GEMINI_API_KEY"],
  custom: ["CLOUD_AI_API_KEY", "CLOUD_AI_BASE_URL", "CLOUD_AI_MODELS"],
  search: ["SEARCH_API_KEY"],
  youtube: ["YOUTUBE_API_KEY"],
  java: ["JAVA_RUNNER_API_URL"],
  googleDrive: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "APP_URL", "TOKEN_ENCRYPTION_KEY"],
  googleMaps: ["GOOGLE_MAPS_API_KEY"],
} as const;

/** Reports only which variable NAMES are missing, never any value. */
export function configStatus() {
  return Object.fromEntries(
    Object.entries(REQUIRED).map(([k, names]) => {
      const missing = names.filter((n) => !env(n));
      return [k, { configured: missing.length === 0, missing }];
    }),
  ) as Record<keyof typeof REQUIRED, { configured: boolean; missing: string[] }>;
}
