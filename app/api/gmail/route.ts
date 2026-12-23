import { db, getSingletonUser } from "@/lib/db";
import { authUrl, revokeToken, resolveEncryptedRefreshToken } from "@/lib/gmail";

/** GET {connected, email?, source} — DB account or spike token file. */
export async function GET() {
  const user = await getSingletonUser();
  const acct = await db.gmailAccount.findUnique({ where: { userId: user.id } });
  if (acct) return Response.json({ connected: true, email: acct.email, source: "db", connectedAt: acct.connectedAt });
  const spike = await resolveEncryptedRefreshToken(user.id);
  return Response.json({ connected: Boolean(spike), email: null, source: spike ? "spike-token-file" : null });
}

/** Start OAuth (Desktop client, loopback, least scopes — lib/spike/gmail.ts). */
export async function POST() {
  return Response.json({ url: await authUrl("app") });
}

/** Disconnect: revoke at Google + delete stored token. */
export async function DELETE() {
  const user = await getSingletonUser();
  const acct = await db.gmailAccount.findUnique({ where: { userId: user.id } });
  if (acct) {
    await revokeToken(acct.refreshTokenEnc).catch(() => {});
    await db.gmailAccount.delete({ where: { id: acct.id } });
  }
  return Response.json({ ok: true });
}
