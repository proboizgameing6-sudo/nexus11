import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "NEXUS 11", description: "All-in-one AI workspace", manifest: "/manifest.webmanifest", icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" }, appleWebApp: { capable: true, title: "NEXUS 11", statusBarStyle: "black" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#000000" };

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en" data-theme="dark" suppressHydrationWarning><body>{children}</body></html>;
}
