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
  // 只允許站內固定路徑（重設密碼流程），其他 next 一律忽略，防 open redirect。
  const next = request.nextUrl.searchParams.get("next");
  const destination = next === "/reset-password" ? "/reset-password" : "/";

  if (code) {
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return redirectTo(request, destination);
    } catch {
      // Fall through to the login page with a generic error flag.
    }
  }

  return redirectTo(request, "/login?auth=callback_error");
}
