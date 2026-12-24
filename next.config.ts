import type { NextConfig } from "next";

// Bind enforced in scripts (dev/start use -H 127.0.0.1).
// Keep heavy server-only packages external so dev compilation stays fast.
const nextConfig: NextConfig = {
  serverExternalPackages: ["sharp", "unpdf", "googleapis"],
};

export default nextConfig;
