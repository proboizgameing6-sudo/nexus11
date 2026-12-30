# Handoff for Antigravity

## Paste this as your first instruction
> Read README.md, ANTIGRAVITY_HANDOFF.md and docs/SECURITY.md. Run `npm install`, `npm run typecheck`, `npm test`, `npm run build`. Fix every failure with the smallest change. Then work through the verification list below, one item at a time, reporting what you actually observed. Do not add mock data or buttons that do nothing. Do not weaken RLS, auth checks, the preview sandbox or CSP to make something work. Never put secrets in client code or commit `.env.local`.

## What has been tested
- SQL migration and RLS tests on real PostgreSQL, with a stand-in for Supabase's `auth` schema.
- Unit tests: URL signing against AWS's published example, upload part sizes, SSE parsing, preview building, helpers.
- API routes bundled with a fake Supabase: 401, 403, 413, 503 and 400 cases, a mocked AI stream, no secrets in `/api/status`.
- Screens bundled with **stand-ins** for Next.js, Supabase, Monaco and DOMPurify, loaded in headless Chromium at 360px and 1366px: no horizontal overflow, sandbox runs JS and blocks localStorage.
- Type check of `.ts` files only, with a stand-in for Supabase types.

## Not tested (assume there are bugs)
- `npm install`, `next build`, type check of `.tsx` files (packages could not be downloaded).
- Real Monaco, real DOMPurify sanitising, the service worker, PWA installation, the CSP headers.
- Every live service: Supabase, R2, OpenAI, Gemini, custom AI, Brave, YouTube, Judge0, Google OAuth and Maps, image generation, realtime voice.

## Verification order
1. Build and type check. Commit the lockfile. Run `npm audit`.
2. Sign up, confirm, sign in, reset password. A second account must see none of the first's data.
3. Upload 1 MB, 20 MB and 500 MB files; a 501 MB file must be refused. Then rename, move, copy, trash, restore, delete, share, revoke.
4. Editor: save, reopen, edit in two tabs (conflict message), import, export.
5. Each AI provider: stream, stop, regenerate, reload history. Check a model reply containing `<img onerror>` is inert.
6. Java: success, compile error, runtime error, infinite loop.
7. Search, YouTube, images, voice (Chrome on Android), Drive connect and disconnect, Maps.
8. Install the PWA on Android and desktop.

The realtime WebRTC call in `src/hooks/useRealtime.ts` was written without access to OpenAI's WebRTC guide; check it against current docs first. Also confirm the request shapes in `src/services/images.ts`.

## Unfinished or limited
- Language setting translates the menu and dashboard title, and sets voice language. Other text is English.
- "Cloud synchronization" covers projects, settings and history. Runner scratch code stays on the device. No live multi-device merge.
- Web search suggestions need a separate Brave key; otherwise only your history is suggested.
- "Related videos" is a title search run on request (YouTube removed the related-videos API).
- Google Drive is list, search and open only. No import into R2.
- Custom plugins are sandboxed web pages; there is no plugin messaging API.
- Images are not kept until saved to Cloud Files; history stores prompts.
- Code projects hold text files only (1 MB each, 100 files), in a flat explorer.
- Dashboard storage, file and token figures read at most 1,000 rows; the Cloud Files usage meter has the same limit. Server quota enforcement is exact.
- Folder listings show up to 500 items. No pagination.
- Permanently deleting a very large folder is sequential and may time out.
- Abandoned uploads are cleaned at the user's next upload. Also add an R2 lifecycle rule for incomplete multipart uploads.
- No account deletion screen. No malware scanning of uploads or shared files.

## Where things live
`src/app/api` routes · `src/services` providers · `src/lib/server` auth, env, signing · `src/modules` one file per screen · `src/components/Shell.tsx` layout · `database/migrations` schema.
Add an AI provider in `services/ai.ts`; a search provider in `services/search.ts`; a plugin in `lib/plugins.ts`.
