import type { Metadata, Viewport } from "next";
import "./globals.css";

const title = "好碰遊 HOPE TRIP｜和朋友一起，把旅行慢慢收進手帳";
const description =
  "好碰遊是為朋友與同學設計的旅行協作網站：一起規劃行程、共同記帳、寫旅行日記、分享相簿與景點。";

export const metadata: Metadata = {
  metadataBase: new URL("https://hope-trip.vercel.app"),
  title,
  description,
  applicationName: "好碰遊 HOPE TRIP",
  manifest: "/manifest.webmanifest",
  keywords: ["旅行協作", "行程規劃", "共同記帳", "旅行日記", "好碰遊"],
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.png", type: "image/png", sizes: "192x192" },
    ],
    apple: [{ url: "/apple-icon.png", type: "image/png", sizes: "180x180" }],
  },
  openGraph: {
    title,
    description,
    type: "website",
    locale: "zh_TW",
    siteName: "好碰遊 HOPE TRIP",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "好碰遊 HOPE TRIP",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#a8d5ba",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-Hant" style={{ backgroundColor: "#fbfaf5" }}>
      <head><link rel="preload" as="image" href="/illustrations/loading.webp" /></head>
      <body style={{ backgroundColor: "#fbfaf5" }}>{children}</body>
    </html>
  );
}
