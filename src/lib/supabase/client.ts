import { createBrowserClient } from "@supabase/ssr";

/**
 * 建立可在瀏覽器元件使用的 Supabase client。
 * 只使用 Publishable Key；資料存取權限仍由登入狀態與資料表 RLS 控制。
 */
export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      "Supabase 環境變數尚未設定，請確認專案根目錄的 .env.local。",
    );
  }

  return createBrowserClient(url, publishableKey);
}
