import { db, getSingletonUser } from "@/lib/db";
import { exchangeCode } from "@/lib/gmail";

/** Real OAuth callback (replaces spike JSON dump): exchange code, store encrypted refresh token in DB, redirect to /settings. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const base = url.origin;
  if (!code) return Response.redirect(`${base}/settings?gmail=error&reason=missing_code`);
  try {
    const user = await getSingletonUser();
    const { refreshTokenEncrypted, scope } = await exchangeCode(code);
    await db.gmailAccount.upsert({
      where: { userId: user.id },
      update: { refreshTokenEnc: refreshTokenEncrypted, scopes: scope },
      create: { userId: user.id, refreshTokenEnc: refreshTokenEncrypted, scopes: scope },
    });
    return Response.redirect(`${base}/settings?gmail=connected`);
  } catch (e) {
    console.error("[gmail] callback failed:", e);
    return Response.redirect(`${base}/settings?gmail=error&reason=exchange_failed`);
  }
}
