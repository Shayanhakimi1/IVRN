import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import { Toaster } from "@/ui/toast";
import "./globals.css";

// Self-hosted (OFL) — no runtime dependency on external font CDNs.
const vazirmatn = localFont({
  src: "./fonts/Vazirmatn-Variable.woff2",
  variable: "--font-vazirmatn",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "پت فیزیو | مدیریت فیزیوتراپی حیوانات خانگی", template: "%s | پت فیزیو" },
  description: "ثبت، ارزیابی و پایش فیزیوتراپی و توان‌بخشی حیوانات خانگی",
  // Absolute URLs for the share image (opengraph-image.png next to this file).
  metadataBase: new URL(process.env.APP_ORIGIN ?? "http://localhost:3000"),
  openGraph: { type: "website", locale: "fa_IR", siteName: "پت فیزیو" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fa" dir="rtl" className={`${vazirmatn.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full bg-surface font-sans text-ink">
        <Script id="reveal-boot" strategy="beforeInteractive">
          {`if(location.pathname==="/"){document.documentElement.dataset.sr="";setTimeout(function(){if(!window.__revealOk)delete document.documentElement.dataset.sr},2500);}`}
        </Script>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
