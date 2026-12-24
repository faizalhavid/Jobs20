import { encryptToken, decryptToken } from "@/lib/spike/gmail";

export interface UserAiKeys {
  geminiApiKey?: string;
  openaiApiKey?: string;
  openaiBaseUrl?: string;
}

export function hasEncryptionKey(): boolean {
  const hex = process.env.TOKEN_ENCRYPTION_KEY ?? "";
  return /^[0-9a-f]{64}$/i.test(hex);
}

export function encryptUserAiKeys(keys: UserAiKeys): string {
  return encryptToken(JSON.stringify(keys));
}

export function decryptUserAiKeys(packed: string | null | undefined): UserAiKeys {
  if (!packed) return {};
  try {
    const parsed = JSON.parse(decryptToken(packed));
    return parsed && typeof parsed === "object" ? (parsed as UserAiKeys) : {};
  } catch {
    return {};
  }
}
