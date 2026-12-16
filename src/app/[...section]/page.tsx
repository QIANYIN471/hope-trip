import { Suspense } from "react";
import HopeTripApp from "@/components/hope-trip-app";

export default function SectionPage() {
  return <Suspense fallback={<div className="loading-screen">好碰遊正在整理旅行手帳…</div>}><HopeTripApp /></Suspense>;
}
