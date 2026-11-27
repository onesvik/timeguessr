import os from "os";
import type { NextConfig } from "next";

// Phones open the dev server through this machine's network address.
const lanAddresses = Object.values(os.networkInterfaces())
  .flat()
  .filter((n) => n && n.family === "IPv4" && !n.internal)
  .map((n) => n!.address);

const nextConfig: NextConfig = {
  allowedDevOrigins: lanAddresses,
  serverExternalPackages: ["heic-convert", "libheif-js", "exifr"],
};

export default nextConfig;
