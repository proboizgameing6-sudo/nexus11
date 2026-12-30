import { route } from "@/lib/server/api";
import { configStatus, env } from "@/lib/server/env";
import { models } from "@/services/ai";
import { imageConfig } from "@/services/images";
import { driveConnected } from "@/services/plugins";

export const GET = route("status", 60, async ({ admin, user }) => {
  const integrations = configStatus();
  return {
    integrations,
    models: models(),
    image: imageConfig(),
    realtime: integrations.openai.configured && env("REALTIME_VOICE_ENABLED") === "true",
    suggestions: Boolean(env("SEARCH_SUGGEST_API_KEY")),
    driveConnected: integrations.googleDrive.configured && (await driveConnected(admin, user.id)),
    storageQuota: Number(env("STORAGE_QUOTA_BYTES") || 10 * 1024 ** 3),
  };
});
