import { env } from "@/lib/server/env";
export const dynamic = "force-dynamic";
// The URL and anon key are public by Supabase's design (RLS protects data). Nothing else is exposed.
export function GET() {
  return Response.json({ supabaseUrl: env("SUPABASE_URL"), supabaseAnonKey: env("SUPABASE_ANON_KEY") });
}
