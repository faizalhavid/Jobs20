import { NextResponse } from "next/server";
import { SESSION_COOKIE, signWorkspaceSession } from "@/lib/auth";

export async function POST(req: Request) {
  const passcode = process.env.WORKSPACE_PASSCODE;
  if (!passcode) return NextResponse.json({ ok: true, mode: "open" });

  const body = await req.json().catch(() => null);
  const input = typeof body?.passcode === "string" ? body.passcode : "";
  if (input !== passcode) {
    return NextResponse.json({ error: "Invalid passcode." }, { status: 401 });
  }

  const token = await signWorkspaceSession(passcode);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
