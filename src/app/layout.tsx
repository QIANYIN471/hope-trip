import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "好碰遊 HOPE TRIP｜和朋友一起，把旅行慢慢收進手帳",
  description: "好碰遊是一個為朋友與同學設計的旅行協作空間。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  );
}
