import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
/** Slice 0 Gmail spike: Desktop OAuth (loopback), least scopes, encrypted refresh token.
 *  Scopes: gmail.compose (drafts) + gmail.send (send) + gmail.readonly (reply detection sync, #3).
 *  NOTE: tokens issued before readonly was added need a reconnect (Settings → reconnect) to gain it. */
export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
] as const;

export function assertGmailEnv() {
  for (const k of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI", "TOKEN_ENCRYPTION_KEY"] as const)
    if (!process.env[k]) throw new Error(`${k} not set — copy .env.example to .env.local`);
}
function keyBuf(): Buffer {
  const hex = process.env.TOKEN_ENCRYPTION_KEY!;
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("TOKEN_ENCRYPTION_KEY must be 64 hex chars (openssl rand -hex 32)");
  return Buffer.from(hex, "hex");
}
/** AES-256-GCM; stored format: iv.tag.ciphertext (base64url parts). Spike persistence = console/file under data/ (gitignored). */
export function encryptToken(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyBuf(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), ct].map((b) => b.toString("base64url")).join(".");
}
export function decryptToken(packed: string): string {
  const [iv, tag, ct] = packed.split(".").map((s) => Buffer.from(s, "base64url"));
  const d = createDecipheriv("aes-256-gcm", keyBuf(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString("utf8");
}
export async function makeOAuthClient() {
  assertGmailEnv();
  const { google } = await import("googleapis");
  return new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, process.env.GOOGLE_REDIRECT_URI);
}
export function authUrl(state = "spike"): Promise<string> {
  return makeOAuthClient().then((c) => c.generateAuthUrl({
    access_type: "offline", prompt: "consent", scope: [...GMAIL_SCOPES], state,
  }));
}
/** Exchange code -> tokens; caller persists encryptToken(refresh_token). */
export async function exchangeCode(code: string) {
  const client = await makeOAuthClient();
  const { tokens } = await client.getToken(code);
  if (!tokens.refresh_token) throw new Error("No refresh_token returned — use prompt=consent and reconnect");
  return { refreshTokenEncrypted: encryptToken(tokens.refresh_token), scope: tokens.scope ?? "" };
}
/** Create a DRAFT only (spike never sends). refreshTokenEncrypted from exchangeCode(). */
export async function createDraft(refreshTokenEncrypted: string, to: string, subject: string, body: string) {
  const { google } = await import("googleapis");
  const auth = await makeOAuthClient();
  auth.setCredentials({ refresh_token: decryptToken(refreshTokenEncrypted) });
  const gmail = google.gmail({ version: "v1", auth });
  const raw = Buffer.from(`To: ${to}\r\nSubject: ${subject}\r\nContent-Type: text/plain; charset="UTF-8"\r\n\r\n${body}`)
    .toString("base64url");
  const res = await gmail.users.drafts.create({ userId: "me", requestBody: { message: { raw } } });
  return res.data.id ?? null;
}
