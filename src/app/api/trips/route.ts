import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const MAX_BODY_BYTES = 16 * 1024;

function isRealCalendarDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return NextResponse.json({ error: "表單資料格式不正確。" }, { status: 415 });
    }

    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "登入狀態已過期，請重新登入後再建立旅行。" }, { status: 401 });
    }

    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "表單資料太大了，請縮短旅行簡介後再試。" }, { status: 413 });
    }
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "表單資料格式不正確。" }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "表單資料格式不正確。" }, { status: 400 });
    }

    const values = body as Record<string, unknown>;
    const name = typeof values.name === "string" ? values.name.trim() : "";
    const destination = typeof values.destination === "string" ? values.destination.trim() : "";
    const description = typeof values.description === "string" ? values.description.trim() : "";
    const iconRaw = typeof values.icon === "string" ? values.icon.trim() : "";
    const icon = iconRaw && iconRaw.length <= 16 && !/[<>]/.test(iconRaw) ? iconRaw : "🧳";
    const coverStyleRaw = typeof values.cover_style === "string" ? values.cover_style.trim() : "";
    const coverStyle = /^(gradient|photo):[a-z-]+$|^custom:upload$/.test(coverStyleRaw) ? coverStyleRaw : "gradient:mint";
    const startDate = typeof values.start_date === "string" && values.start_date ? values.start_date : null;
    const endDate = typeof values.end_date === "string" && values.end_date ? values.end_date : null;

    if (!name || name.length > 100) {
      return NextResponse.json({ error: "旅行名稱必填，且不能超過 100 個字。" }, { status: 400 });
    }
    if (destination.length > 160 || description.length > 2000) {
      return NextResponse.json({ error: "目的地或旅行簡介超過字數限制。" }, { status: 400 });
    }
    if ((startDate && !isRealCalendarDate(startDate)) || (endDate && !isRealCalendarDate(endDate))) {
      return NextResponse.json({ error: "日期格式不正確，請重新選擇日期。" }, { status: 400 });
    }
    if (startDate && endDate && endDate < startDate) {
      return NextResponse.json({ error: "結束日期要在開始日期之後喔。" }, { status: 400 });
    }

    const tripId = crypto.randomUUID();
    const baseRow = {
      id: tripId,
      name,
      destination,
      description,
      start_date: startDate,
      end_date: endDate,
      // Set this explicitly so the INSERT policy can check the same
      // authenticated user returned by auth.getUser(), without relying on
      // a database default that may differ between environments.
      created_by: user.id,
    };
    let { error } = await supabase.from("trips").insert({ ...baseRow, icon, cover_style: coverStyle });
    // 還沒執行最新 migration 時 icon/cover_style 欄位不存在，退回不帶樣式建立，不擋建立旅行。
    if (error && (error.code === "42703" || error.code === "PGRST204" || /icon|cover_style/.test(error.message))) {
      ({ error } = await supabase.from("trips").insert(baseRow));
    }

    if (error) {
      if (error.code === "42501") {
        // Keep diagnostics server-side and never print the access token.
        const { data: { session } } = await supabase.auth.getSession();
        let jwtRole: string | null = null;
        let jwtSubjectMatchesUser: boolean | null = null;
        try {
          const payload = session?.access_token.split(".")[1];
          const claims = payload
            ? JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { role?: unknown; sub?: unknown }
            : null;
          jwtRole = typeof claims?.role === "string" ? claims.role : null;
          jwtSubjectMatchesUser = claims?.sub === user.id;
        } catch {
          // Leave the diagnostic values empty if the token payload is malformed.
        }
        console.error("[api/trips] RLS denied trip insert", {
          code: error.code,
          details: error.details,
          hint: error.hint,
          authenticated: true,
          jwtRole,
          jwtSubjectMatchesUser,
        });
      }
      // Do not leak raw database errors to the client.
      if (error.code !== "42501") {
        console.error("[api/trips] trip insert failed", { code: error.code });
      }
      return NextResponse.json(
        { error: error.code === "42501" ? "你沒有建立這趟旅行的權限，請重新登入後再試。" : "建立旅行失敗，請稍後再試。" },
        { status: error.code === "42501" ? 403 : 400 },
      );
    }

    // Use the minimal INSERT response. Returning the row with `.select()`
    // would also require the newly-created row to pass the SELECT policy.
    return NextResponse.json({
      trip: {
        id: tripId,
        name,
        destination,
        description,
        start_date: startDate,
        end_date: endDate,
        icon,
        cover_style: coverStyle,
        trip_members: [{ count: 1 }],
      },
    }, { status: 201 });
  } catch (error) {
    console.error("[api/trips] unexpected error", {
      name: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json({ error: "建立旅行時發生錯誤，請稍後再試。" }, { status: 500 });
  }
}
