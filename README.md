# NEXUS 11

Next.js + TypeScript workspace with eleven modules: editor, runner, cloud files, AI chat, web search, YouTube, images, usage dashboard, plugins, voice and settings.

## Status: read this first
This is a first release that has **not yet been built with the real Next.js toolchain or run against live services**. See `ANTIGRAVITY_HANDOFF.md` for exactly what was and was not tested. No lockfile is included.

## Install (Windows, Linux, macOS)
Needs Node.js 20.9 or newer.
```bash
npm install                  # also copies Monaco into public/monaco
cp .env.example .env.local   # Windows: copy .env.example .env.local
npm run typecheck
npm run dev                  # http://localhost:3000
```

## Setup
### 1. Supabase (required)
1. Create a project. In **SQL Editor**, run `database/migrations/001_init.sql` once.
2. Put the project URL, anon key and service-role key in `.env.local`.
3. In **Authentication → URL configuration**, set the Site URL and redirect URL to your app's address.
4. Set `ALLOWED_EMAILS` to your own email, then restart the app and create your account.

### 2. Cloudflare R2 (files)
1. Create a **private** bucket and an R2 API token with read and write access to it.
2. Fill in the four R2 variables.
3. Apply `docs/r2-cors.json` as the bucket's CORS policy, with your domain. Without the exposed `ETag`, large uploads fail.

### 3. API keys (each is optional; unconfigured features say so)
| Feature | Variables | Where |
|---|---|---|
| OpenAI chat | `OPENAI_API_KEY`, `OPENAI_MODELS` | platform.openai.com |
| Gemini chat | `GEMINI_API_KEY`, `GEMINI_MODELS` | aistudio.google.com |
| Custom AI (the "Cloud AI" slot) | `CLOUD_AI_API_KEY`, `CLOUD_AI_BASE_URL`, `CLOUD_AI_MODELS` | any OpenAI-compatible provider; all three from its documentation |
| Images | `IMAGE_PROVIDER` (`openai`/`gemini`), `IMAGE_MODEL` | same keys as above |
| Realtime voice | `REALTIME_VOICE_ENABLED=true` | OpenAI key (billed per use) |
| Web search | `SEARCH_API_KEY` (optional `SEARCH_SUGGEST_API_KEY`) | Brave Search API |
| YouTube | `YOUTUBE_API_KEY` | Google Cloud, YouTube Data API v3 (search has a small daily quota) |
| Java | `JAVA_RUNNER_API_URL`, `JAVA_RUNNER_API_KEY` | a Judge0 CE instance, self-hosted or hosted |
| Google Drive | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_URL`, `TOKEN_ENCRYPTION_KEY` | Google Cloud OAuth (Web). Redirect URI: `APP_URL/api/plugins/google-drive/callback` |
| Google Maps | `GOOGLE_MAPS_API_KEY` | Maps Embed API, restricted by referrer |

Default model names were taken from provider documentation in December 2026. If one is rejected, set the `*_MODELS` variables.

**Why not Google search?** Google's Custom Search JSON API is closed to new customers and is discontinued on 1 January 2027, so web search uses Brave behind an adapter (`src/services/search.ts`). The app also links each query to google.com.

## Deploy
**Vercel:** push to a private Git repository, import it, add the variables, set `APP_URL`, deploy. Some plans limit function run time; long AI replies may be cut off.
**Own server:** `npm run build && npm start` behind an HTTPS reverse proxy. Disable response buffering for `/api/ai/chat`.
After deploying, add the domain to Supabase redirect URLs, R2 CORS and the Google OAuth client.

## Install as an app
Needs HTTPS (or localhost) and a production build.
- **Android (Chrome):** open your site → ⋮ menu → **Add to Home screen** / **Install app**. Swipe from the left edge or tap ☰ for the menu; some phones use the edge swipe for Back.
- **Windows / Linux / macOS (Chrome or Edge):** click the install icon in the address bar.
- **macOS Safari:** File → **Add to Dock**.

The app needs a connection; offline it shows a notice.

## Shortcuts
Ctrl/⌘+K search · Ctrl/⌘+B sidebar · Ctrl/⌘+S save project · Ctrl/⌘+Enter run code · editor find/replace as in VS Code.

## Tests
```bash
npm test                                        # unit tests
DATABASE_URL=postgres://... tests/db/run.sh     # EMPTY throwaway Postgres only
```
