/** @type {import('next').NextConfig} */

const nextConfig = {
  output: "export",
  experimental: {
    agentUpgrade: "security"
  },
  images: {
    unoptimized: true,
  },
  transpilePackages: ["@repo/ui", "@repo/contracts", "@repo/api"]
};

export default nextConfig;
