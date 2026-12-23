import { readFile } from "node:fs/promises";
import { authUrl, exchangeCode, encryptToken, decryptToken } from "./spike/gmail";

export { authUrl, exchangeCode, encryptToken, decryptToken };

/** Resolve the encrypted refresh token: DB GmailAccount first, then the S4 spike token file (data/refresh-token.txt). */
export async function resolveEncryptedRefreshToken(userId: string): Promise<string | null> {
  const { db } = await import("./db");
  const acct = await db.gmailAccount.findUnique({ where: { userId } });
  if (acct) return acct.refreshTokenEnc;
  const spike = await readFile("data/refresh-token.txt", "utf8").then((s) => s.trim()).catch(() => "");
  return spike || null;
}

export interface MailAttachment { fileName: string; bytes: Buffer; mimeType: string }

function b64url(buf: Buffer): string { return buf.toString("base64url"); }

/** Minimal MIME builder (multipart/mixed when attachments present). Plain-text body. */
export function buildRawMessage(m: { to: string; subject: string; body: string; attachments?: MailAttachment[] }): string {
  const clean = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
  const headers = `To: ${clean(m.to)}\r\nSubject: ${clean(m.subject)}\r\nMIME-Version: 1.0\r\n`;
  const textPart = `Content-Type: text/plain; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(m.body, "utf8").toString("base64")}`;
  if (!m.attachments?.length) return b64url(Buffer.from(`${headers}${textPart}\r\n`, "utf8"));
  const boundary = `----jobapp-${Date.now()}`;
  const parts = [`${headers}Content-Type: multipart/mixed; boundary="${boundary}"\r\n`, `--${boundary}\r\n${textPart}`];
  for (const a of m.attachments) {
    const name = a.fileName.replace(/["\r\n]/g, "");
    parts.push(
      `--${boundary}\r\nContent-Type: ${a.mimeType}; name="${name}"\r\nContent-Disposition: attachment; filename="${name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${a.bytes.toString("base64")}`,
    );
  }
  parts.push(`--${boundary}--`);
  return b64url(Buffer.from(parts.join("\r\n"), "utf8"));
}

async function gmailClient(refreshTokenEnc: string) {
  const { google } = await import("googleapis");
  const { makeOAuthClient } = await import("./spike/gmail");
  const auth = await makeOAuthClient();
  if (!process.env.GOOGLE_CLIENT_ID) throw new Error("GOOGLE_CLIENT_ID not set");
  auth.setCredentials({ refresh_token: decryptToken(refreshTokenEnc) });
  return google.gmail({ version: "v1", auth });
}

export async function createGmailDraft(refreshTokenEnc: string, msg: { to: string; subject: string; body: string; attachments?: MailAttachment[] }): Promise<string> {
  const gmail = await gmailClient(refreshTokenEnc);
  const res = await gmail.users.drafts.create({ userId: "me", requestBody: { message: { raw: buildRawMessage(msg) } } });
  return res.data.id ?? "";
}

/** SEND — call only from the explicit-approval endpoint (D-4: never automatic, never mass). */
export async function sendGmail(refreshTokenEnc: string, msg: { to: string; subject: string; body: string; attachments?: MailAttachment[] }): Promise<string> {
  const gmail = await gmailClient(refreshTokenEnc);
  const res = await gmail.users.messages.send({ userId: "me", requestBody: { raw: buildRawMessage(msg) } });
  return res.data.id ?? "";
}

export interface InboxMessage { id: string; from: string; subject: string; snippet: string; date: string }

/** Read-only inbox scan for reply detection (needs gmail.readonly scope; fails gracefully if absent). */
export async function listRecentInbox(refreshTokenEnc: string, maxResults = 50): Promise<InboxMessage[]> {
  const gmail = await gmailClient(refreshTokenEnc);
  const list = await gmail.users.messages.list({ userId: "me", q: "in:inbox newer_than:60d", maxResults });
  const out: InboxMessage[] = [];
  for (const m of list.data.messages ?? []) {
    if (!m.id) continue;
    const full = await gmail.users.messages.get({ userId: "me", id: m.id, format: "metadata", metadataHeaders: ["From", "Subject", "Date"] }).catch(() => null);
    const headers = Object.fromEntries((full?.data.payload?.headers ?? []).map((h) => [h.name ?? "", h.value ?? ""]));
    out.push({ id: m.id, from: headers["From"] ?? "", subject: headers["Subject"] ?? "", snippet: full?.data.snippet ?? "", date: headers["Date"] ?? "" });
  }
  return out;
}

export async function revokeToken(refreshTokenEnc: string): Promise<void> {
  const { makeOAuthClient } = await import("./spike/gmail");
  const auth = await makeOAuthClient();
  auth.setCredentials({ refresh_token: decryptToken(refreshTokenEnc) });
  await auth.revokeToken(decryptToken(refreshTokenEnc)).catch(() => {});
}
