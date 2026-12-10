import type { NextConfig } from "next";
import type { RemotePattern } from "next/dist/shared/lib/image-config";

const allowedDevOrigins = [
  "100.73.94.93",
  "100.101.135.45",
  "100.112.71.41",
  "100.67.193.97",
  "100.83.170.1",
  "100.106.106.7",
  "localhost",
  "127.0.0.1",
  "*.ts.net",
  "*.local",
  ...(process.env.ALLOWED_DEV_ORIGINS
    ? process.env.ALLOWED_DEV_ORIGINS.split(",").map((s) => s.trim())
    : []),
];

function parseDynamicRemotePattern(rawUrl: string | undefined): RemotePattern | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return {
      protocol: parsed.protocol === "http:" ? "http" : "https",
      hostname: parsed.hostname,
      ...(parsed.port ? { port: parsed.port } : {}),
      pathname: "/**",
    };
  } catch {
    return null;
  }
}

const dynamicRemotePatterns: RemotePattern[] = [
  parseDynamicRemotePattern(process.env.NEXT_PUBLIC_STATIC_ASSETS_BASE_URL),
  parseDynamicRemotePattern(process.env.S3_PUBLIC_BASE_URL),
].filter((pattern): pattern is RemotePattern => pattern !== null);

const remotePatterns: RemotePattern[] = [
  { protocol: "https", hostname: "*.s3.hf.co", pathname: "/**" },
  { protocol: "https", hostname: "s3.hf.co", pathname: "/**" },
  { protocol: "https", hostname: "huggingface.co", pathname: "/**" },
  { protocol: "https", hostname: "raw.githubusercontent.com", pathname: "/**" },
  { protocol: "https", hostname: "www.dnd5eapi.co", pathname: "/**" },
  { protocol: "https", hostname: "img.youtube.com", pathname: "/**" },
  ...dynamicRemotePatterns,
];

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  images: {
    remotePatterns,
  },
  // Reinicie o servidor dev após alterar esta lista para que a origem VPN seja aplicada.
  allowedDevOrigins,
  // Suprime avisos de hydration mismatch causados por extensões do browser
  // que injetam atributos (ex: bis_skin_checked do BitDefender)
  onDemandEntries: {
    maxInactiveAge: 25 * 1000,
    pagesBufferLength: 2,
  },
};

export default nextConfig;
