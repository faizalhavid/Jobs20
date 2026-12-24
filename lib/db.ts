import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { neonConfig } from "@neondatabase/serverless";

if (typeof globalThis.WebSocket !== "undefined") {
  neonConfig.webSocketConstructor = globalThis.WebSocket;
}

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (connectionString && (connectionString.includes("neon.tech") || process.env.VERCEL)) {
    const adapter = new PrismaNeon({ connectionString });
    return new PrismaClient({ adapter });
  }
  return new PrismaClient();
}

type CachedUser = { id: string; email: string | null; isUnlimited: boolean; createdAt: Date };

// Singleton Prisma client (Next dev hot-reload safe).
const g = globalThis as unknown as {
  prisma?: PrismaClient;
  userCache?: Map<string, { user: CachedUser; expiresAt: number }>;
};
export const db = g.prisma ?? createPrismaClient();
const userCache = g.userCache ?? new Map<string, { user: CachedUser; expiresAt: number }>();
if (process.env.NODE_ENV !== "production") {
  g.prisma = db;
  g.userCache = userCache;
}

const USER_CACHE_TTL_MS = 5 * 60_000; // 5 min per-instance cache to skip repeated User lookups

/** Resolves the current app User row scoped to the Neon Auth session when available.
 *  Uses a short per-instance cache to avoid redundant roundtrips to Neon Postgres. */
export async function getSingletonUser(): Promise<CachedUser> {
  try {
    const { auth } = await import("@/lib/auth/server");
    const { data: session } = await auth.getSession();
    const email = session?.user?.email?.trim().toLowerCase();
    if (email) {
      const hit = userCache.get(email);
      if (hit && hit.expiresAt > Date.now()) return hit.user;

      const byEmail = await db.user.findFirst({
        where: { email },
        select: { id: true, email: true, isUnlimited: true, createdAt: true },
      });
      if (byEmail) {
        userCache.set(email, { user: byEmail, expiresAt: Date.now() + USER_CACHE_TTL_MS });
        return byEmail;
      }
      const created = await db.user.create({
        data: {
          email,
          profile: { create: { email, fullName: session?.user?.name ?? null } },
          settings: { create: {} },
        },
        select: { id: true, email: true, isUnlimited: true, createdAt: true },
      });
      userCache.set(email, { user: created, expiresAt: Date.now() + USER_CACHE_TTL_MS });
      return created;
    }
  } catch {
    // Outside Next.js request context (e.g. CLI scripts / unit tests)
  }
  const existing = await db.user.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true, email: true, isUnlimited: true, createdAt: true },
  });
  if (existing) return existing;
  return db.user.create({
    data: { profile: { create: {} }, settings: { create: {} } },
    select: { id: true, email: true, isUnlimited: true, createdAt: true },
  });
}
