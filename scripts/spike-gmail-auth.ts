import { authUrl } from "../lib/spike/gmail";
// Usage: bun run spike:gmail-auth  -> open URL, consent, then hit /api/gmail/callback?code=...
// Callback route (app/api/gmail/callback/route.ts) exchanges + prints encrypted token (spike: copy into data/).
console.log("Open this URL in your browser:\n" + await authUrl());
