import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// 驗證完成後只導向站內固定路徑，永遠不採用網址參數指定的目的地，
// 避免 open redirect 把使用者帶去釣魚網站。
function redirectTo(request: NextRequest, path: string) {
  const response = NextResponse.redirect(new URL(path, request.nextUrl.origin));
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");

  if (code) {
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return redirectTo(request, "/");
    } catch {
      // Fall through to the login page with a generic error flag.
    }
  }

  return redirectTo(request, "/login?auth=callback_error");
}
