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

// Singleton Prisma client (Next dev hot-reload safe).
const g = globalThis as unknown as { prisma?: PrismaClient };
export const db = g.prisma ?? createPrismaClient();
if (process.env.NODE_ENV !== "production") g.prisma = db;

/** MVP singleton user (local/personal workspace). */
export async function getSingletonUser() {
  const existing = await db.user.findFirst({ orderBy: { createdAt: "asc" } });
  if (existing) return existing;
  return db.user.create({ data: { profile: { create: {} }, settings: { create: {} } }, include: { profile: true, settings: true } });
}
