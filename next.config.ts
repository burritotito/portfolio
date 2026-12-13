import type { NextConfig } from "next";
const nextConfig: NextConfig = { outputFileTracingIncludes: { '/api/private-work/**/*': ['./private-work/**/*'] } };
export default nextConfig;
