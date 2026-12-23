/** Edge-compatible HMAC-SHA256 token helper for single-user workspace passcode auth. */
export const SESSION_COOKIE = "job20_session";

async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function signWorkspaceSession(passcode: string): Promise<string> {
  return hmacHex(passcode, "job20-workspace-v1");
}

export async function verifyWorkspaceSession(cookieValue: string | undefined, passcode: string): Promise<boolean> {
  if (!cookieValue) return false;
  const expected = await signWorkspaceSession(passcode);
  if (cookieValue.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < cookieValue.length; i++) {
    diff |= cookieValue.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}
