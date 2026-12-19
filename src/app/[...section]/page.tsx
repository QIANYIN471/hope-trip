import { Suspense } from "react";
import HopeTripApp from "@/components/hope-trip-app";

export default function SectionPage() {
  return <Suspense fallback={<div className="loading-screen" role="status" aria-label="好碰遊載入中"><strong className="loading-brand">好碰遊</strong><small className="loading-brand-en">HOPE TRIP</small><span className="loading-note">正在整理旅行手帳…</span></div>}><HopeTripApp /></Suspense>;
}
