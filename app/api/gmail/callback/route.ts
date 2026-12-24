import { db, getSingletonUser } from "@/lib/db";
import { exchangeCode } from "@/lib/gmail";

function getPublicOrigin(req: Request): string {
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = fwdHost || req.headers.get("host")?.trim();
  const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (host && !host.startsWith("0.0.0.0")) {
    const proto = fwdProto || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    return `${proto}://${host}`;
  }
  if (process.env.GOOGLE_REDIRECT_URI) {
    try {
      return new URL(process.env.GOOGLE_REDIRECT_URI).origin;
    } catch { /* ignore */ }
  }
  return new URL(req.url).origin;
}

/** OAuth callback: exchange code, store encrypted refresh token in DB, redirect back to /settings. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const base = getPublicOrigin(req);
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
