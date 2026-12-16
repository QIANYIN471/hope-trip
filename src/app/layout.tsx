import type { Metadata, Viewport } from "next";
import "./globals.css";

const title = "好碰遊 HOPE TRIP｜和朋友一起，把旅行慢慢收進手帳";
const description =
  "好碰遊是為朋友與同學設計的旅行協作網站：一起規劃行程、共同記帳、寫旅行日記、分享相簿與景點。";

export const metadata: Metadata = {
  title,
  description,
  applicationName: "好碰遊 HOPE TRIP",
  keywords: ["旅行協作", "行程規劃", "共同記帳", "旅行日記", "好碰遊"],
  openGraph: {
    title,
    description,
    type: "website",
    locale: "zh_TW",
    siteName: "好碰遊 HOPE TRIP",
  },
  twitter: {
    card: "summary",
    title,
    description,
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#a8d5ba",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  );
}
