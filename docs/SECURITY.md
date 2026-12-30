# Security model

- **Auth:** every private API route checks the Supabase bearer token (`lib/server/api.ts`). Tokens travel in a header, not a cookie, so cross-site requests cannot use them.
- **Isolation:** Row Level Security on every table. Files, folders, share links and usage totals are read-only to the browser. `tests/db/rls_test.sql` checks this.
- **Secrets:** read only by server code. `/api/config` returns the Supabase URL and anon key, which are public by design. The Google Maps Embed key is visible to the browser by nature: restrict it by referrer and API. A realtime voice secret sent to the browser lasts 60 seconds.
- **Uploads:** size checked on the server, signed into the upload URL, and re-checked after upload. Non-media downloads are forced to attachment.
- **Untrusted code:** web previews run in a sandboxed opaque origin. Java runs only on the remote runner.
- **Allow-list:** set `ALLOWED_EMAILS`, or disable sign-ups in Supabase. Otherwise anyone who registers can spend your AI credit. The allow-list guards the API routes, not direct Supabase database access (still limited to the user's own rows). Keep "Confirm email" on.

## Known gaps
- The main CSP allows inline scripts (Next.js needs them without nonces). Add nonce-based CSP to harden.
- Rate limits are per user per minute. There is no daily spending cap: set budgets with each provider.
- Share-link rate limiting trusts `x-forwarded-for`; put a proxy in front that sets it.
- Previewed code may load https resources from other sites.
- The Supabase session is kept in localStorage, so an XSS in the app would expose it.
