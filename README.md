# 好碰遊 HOPE TRIP

好碰遊是一個為朋友與同學設計的旅行協作網站 MVP。這個階段提供完整的前端 Demo：可以瀏覽旅行空間、建立旅行、記錄花費、寫日記、傳送 Demo 聊天訊息、上傳本機照片，以及分享和收藏景點。

## 技術架構

- Next.js App Router
- React 與 TypeScript
- Tailwind CSS（基礎樣式設定）與專案 CSS
- Lucide React 圖示
- Demo 資料存在目前瀏覽器的 `localStorage`，不會連線至雲端或同步給其他旅伴

## 安裝與啟動

需要 Node.js 22 或更新版本，以及 npm。建議使用 Node.js 24 LTS。

```bash
npm install
npm run dev
```

在瀏覽器開啟 [http://localhost:3000](http://localhost:3000)。停止伺服器時，回到終端機按 `Ctrl + C`。

## 頁面

- `/` 首頁 Dashboard
- `/login` 登入展示頁
- `/register` 註冊展示頁
- `/trips` 我的旅行
- `/trip` 旅行詳細頁
- `/itinerary` 行程管理
- `/expenses` 共同記帳
- `/album` 旅行相簿
- `/diary` 每日旅行日記
- `/chat` 旅行聊天室
- `/community` 碰碰小社群
- `/profile` 個人資料

## Demo 操作

- 首頁按「建立新旅行」，填寫旅行名稱、目的地與日期。
- 在「共同記帳」新增支出；金額以新台幣整數記錄。
- 在「旅行相簿」選擇圖片上傳。本機 Demo 最多保留 12 張，圖片會存在瀏覽器儲存空間。
- 在「每日旅行日記」新增日記，在「旅伴聊天室」送出文字訊息。
- 在「碰碰小社群」發布景點，按愛心收藏或取消收藏。
- 「登入」與「註冊」只提供畫面與表單互動，目前不會建立真實帳號。
- 資料保存在目前瀏覽器的本機儲存空間。清除網站資料或換瀏覽器後，資料不會保留。

## Supabase

目前已建立 Supabase 瀏覽器端 client helper：`src/lib/supabase/client.ts`。連線值放在專案根目錄的 `.env.local`；可參考 `.env.example` 的變數名稱，但請使用自己 Project 的 Project URL 和 Publishable Key。

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your-key
```

`.env.local` 已由 Git 忽略。請勿把實際連線值貼到公開程式碼或聊天訊息，也不要把 Service Role 或 Secret Key 放進 `NEXT_PUBLIC_` 變數。

目前登入與網站資料操作仍是前端 Demo，尚未連到雲端 Auth、資料表、Storage 或 Realtime。接下來需先建立資料表與 RLS 權限，再逐步接上註冊、登入與資料寫入。
