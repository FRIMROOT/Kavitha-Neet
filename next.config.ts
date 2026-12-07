import type { NextConfig } from "next";

// Firebase App Hosting supplies the associated web app's public browser configuration at build time.
const firebaseWebApp = process.env.FIREBASE_WEBAPP_CONFIG
  ? JSON.parse(process.env.FIREBASE_WEBAPP_CONFIG) as { apiKey?: string }
  : undefined;

const nextConfig: NextConfig = {
  ...(!process.env.NEXT_PUBLIC_FIREBASE_API_KEY && firebaseWebApp?.apiKey
    ? { env: { NEXT_PUBLIC_FIREBASE_API_KEY: firebaseWebApp.apiKey } }
    : {}),
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  serverExternalPackages: ["sharp", "firebase-admin"],
  images: {
    unoptimized: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
