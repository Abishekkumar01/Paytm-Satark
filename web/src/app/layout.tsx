import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Noto_Sans_Devanagari, Noto_Sans_Kannada } from "next/font/google";
import { Toaster } from "sonner";
import { Providers } from "@/components/providers";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });
const deva = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-deva", weight: ["400", "500", "600", "700"], display: "swap" });
const kannada = Noto_Sans_Kannada({ subsets: ["kannada"], variable: "--font-kannada", weight: ["400", "500", "600", "700"], display: "swap" });

export const metadata: Metadata = {
  title: "Paytm Satark · Aware. Assured. Always.",
  description: "A trust-first, conversational money companion for women micro-merchants. Concept demo with synthetic data.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = { colorScheme: "only light", themeColor: "#f2f8fb", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${jakarta.variable} ${deva.variable} ${kannada.variable}`}>
      <body className="min-h-dvh antialiased">
        <Providers>{children}</Providers>
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
