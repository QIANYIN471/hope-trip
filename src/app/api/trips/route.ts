import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError) {
      return NextResponse.json({ error: `無法確認登入狀態：${authError.message}` }, { status: 401 });
    }
    if (!user) {
      return NextResponse.json({ error: "登入狀態已過期，請重新登入後再建立旅行。" }, { status: 401 });
    }

    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "表單資料格式不正確。" }, { status: 400 });
    }

    const values = body as Record<string, unknown>;
    const name = typeof values.name === "string" ? values.name.trim() : "";
    const destination = typeof values.destination === "string" ? values.destination.trim() : "";
    const description = typeof values.description === "string" ? values.description.trim() : "";
    const startDate = typeof values.start_date === "string" && values.start_date ? values.start_date : null;
    const endDate = typeof values.end_date === "string" && values.end_date ? values.end_date : null;

    if (!name || name.length > 100) {
      return NextResponse.json({ error: "旅行名稱必填，且不能超過 100 個字。" }, { status: 400 });
    }
    if (destination.length > 160 || description.length > 2000) {
      return NextResponse.json({ error: "目的地或旅行簡介超過字數限制。" }, { status: 400 });
    }
    if ((startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) || (endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate))) {
      return NextResponse.json({ error: "日期格式不正確，請重新選擇日期。" }, { status: 400 });
    }
    if (startDate && endDate && endDate < startDate) {
      return NextResponse.json({ error: "結束日期要在開始日期之後喔。" }, { status: 400 });
    }

    const tripId = crypto.randomUUID();
    const { error } = await supabase.from("trips").insert({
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
    });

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
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.code === "42501" ? 403 : 400 });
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
        trip_members: [{ count: 1 }],
      },
    }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "建立旅行時發生未知錯誤。";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
