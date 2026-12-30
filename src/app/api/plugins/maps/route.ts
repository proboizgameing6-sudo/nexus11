import { route } from "@/lib/server/api";
import { need } from "@/lib/server/env";

// Maps Embed keys are visible in the browser by design: restrict this key by HTTP referrer and to the Embed API.
export const GET = route("maps", 60, async ({ req }) => {
  const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 200);
  const [key] = need("GOOGLE_MAPS_API_KEY");
  return { src: `https://www.google.com/maps/embed/v1/place?${new URLSearchParams({ key, q: q || "Dhaka" })}` };
});
