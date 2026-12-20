import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Noto_Sans_Devanagari, Noto_Sans_Kannada } from "next/font/google";
import { Toaster } from "sonner";
import { Providers } from "@/components/providers";
import { SatarkWatermark } from "@/components/brand/logo";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });
const deva = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-deva", weight: ["400", "500", "600", "700"], display: "swap" });
const kannada = Noto_Sans_Kannada({ subsets: ["kannada"], variable: "--font-kannada", weight: ["400", "500", "600", "700"], display: "swap" });

export const metadata: Metadata = {
  title: "Paytm Satark · Aware. Assured. Always.",
  description: "A trust-first, conversational money companion for India's women entrepreneurs.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = { colorScheme: "only light", themeColor: "#d8e7f2", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${jakarta.variable} ${deva.variable} ${kannada.variable}`}>
      <body className="min-h-dvh antialiased">
        <SatarkWatermark />
        <Providers>{children}</Providers>
        <Toaster position="top-center" closeButton duration={4200} gap={10} toastOptions={{ classNames: { toast: "satark-toast", title: "satark-toast-title", description: "satark-toast-desc", icon: "satark-toast-icon", closeButton: "satark-toast-close" } }} />
      </body>
    </html>
  );
}
