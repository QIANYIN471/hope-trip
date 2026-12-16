# 好碰遊 HOPE TRIP

好碰遊是為朋友與同學設計的旅行協作網站：一起規劃行程、共同記帳、寫旅行日記、分享相簿與景點。目標是解決「一群人出遊，資訊散落在聊天室裡」的問題，把整趟旅行收進同一個手帳空間。

## 目前進度

### 已接雲端（Supabase，換裝置也看得到）

- 註冊／登入／信箱驗證／重寄確認信（Supabase Auth）
- 個人資料讀取（顯示名稱）
- 建立與讀取旅行（標示「雲端」）
- 旅行成員名單
- 以電子郵件邀請旅伴：管理者發出邀請、受邀者在首頁接受後加入
- 行程管理（階段1）：登入並選定雲端旅行後，新增／編輯／刪除行程，依日期與時間排序，成員共同編輯
- 共同記帳（階段1）：新增支出（付款人、分類、分攤成員平均分攤）、刪除、總支出與分帳結算（誰給誰多少，最少轉帳筆數）
- 每日日記（階段1）：每天一篇，新增／編輯／刪除，依日期排序，顯示建立者，成員共同編輯
- 上述三項需先在 Supabase 執行 `202612160001_stage0_security_hardening.sql`（最小權限 grants），否則讀寫會被權限擋下並顯示中文提示

### Demo 階段（存在瀏覽器 localStorage）

- 旅行聊天室、旅行相簿、碰碰小社群（階段2接雲端）
- 未登入、或登入但尚無雲端旅行時，行程／記帳／日記頁面顯示 Demo 範例並清楚標示「Demo 展示模式」；登入並選定雲端旅行後自動切換為雲端資料，Demo 資料不會寫進雲端。
- 標示「Demo」的範例旅行與上述資料只存在這台裝置：清除瀏覽器資料就會消失，也不會同步給旅伴。共用電腦請不要在 Demo 相簿放私人照片。

## 技術架構

- Next.js 16（App Router）＋ React 19 ＋ TypeScript
- Supabase：Auth、Postgres（12 張表＋ RLS）、Storage（私人相簿 bucket）、Realtime（已啟用於協作資料表）
- Tailwind CSS 4（基礎設定）＋專案 CSS
- Lucide React 圖示

## 安裝與啟動

需要 Node.js 22 或更新版本（建議 24 LTS）與 npm。

```bash
npm install
cp .env.example .env.local   # 填入你自己 Supabase Project 的值
npm run dev
```

在瀏覽器開啟 [http://localhost:3000](http://localhost:3000)。停止伺服器時回到終端機按 `Ctrl + C`。

沒有設定 `.env.local` 也能啟動瀏覽 Demo 內容，只是登入與雲端功能會停用並顯示提示。

常用指令：

```bash
npm run lint    # 程式碼檢查
npm run build   # 正式版建置（含 TypeScript 型別檢查）
npm run start   # 啟動正式版（需先 build）
```

## 環境變數與安全

`.env.local` 需要兩個值（範本見 `.env.example`）：

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your-key
```

- 這兩個值會出現在瀏覽器端，**只能放 Publishable Key**。絕對不要把 Service Role Key／Secret Key 放進 `NEXT_PUBLIC_` 變數，也不要貼到公開程式碼或聊天訊息。
- `.env*` 已被 Git 忽略（`.env.example` 除外），填好的 `.env.local` 不會被 commit。
- 資料存取權限由登入狀態與資料庫 RLS 控制：只有旅行成員能讀寫該旅行的內容，公開貼文不暴露作者 UUID，邀請碼欄位不開放瀏覽器讀取。
- 網站已設定 CSP 與其他資安標頭（`next.config.ts`），API 有登入檢查、輸入驗證與錯誤訊息收斂，登入回呼只導向站內固定路徑。

## 資料庫 Migration

`supabase/migrations/` 依檔名順序在 Supabase SQL Editor 執行（或 `supabase db push`）：

1. `202612030001_initial_schema.sql`：12 張表、RLS、Storage bucket、Realtime
2. `202612030002_security_hardening.sql`：函式權限收緊、公開貼文欄位限制
3. `202612030003_trip_table_grants.sql`：旅行建立所需權限
4. `202612030004_trip_creator_default.sql`：建立者預設值
5. `202612070001_trip_member_invitations.sql`：帳號專屬 Email 邀請
6. `202612070002_profiles_select_grant.sql`：成員名單讀取權限
7. `202612160001_stage0_security_hardening.sql`：最小權限 grants、防 created_by 偽造、Storage 路徑檢查、金額上限

## 頁面

- `/` 首頁 Dashboard（含旅行邀請）
- `/login` 登入、`/register` 註冊
- `/trips` 我的旅行、`/trip/<id>` 旅行空間（成員與邀請）
- `/itinerary` 行程管理（登入＋雲端旅行＝雲端；否則 Demo）
- `/expenses` 共同記帳（登入＋雲端旅行＝雲端；否則 Demo）
- `/album` 旅行相簿（Demo，本機照片）
- `/diary` 每日旅行日記（登入＋雲端旅行＝雲端；否則 Demo）
- `/chat` 旅行聊天室（Demo）
- `/community` 碰碰小社群（Demo）
- `/profile` 個人資料

## Demo 操作

- 首頁按「建立新旅行」：登入後建立的是雲端旅行；未登入會先導向登入頁。
- 登入並建立雲端旅行後，「行程管理／共同記帳／每日日記」切換為雲端模式（頁面上方標示「雲端」），有多趟雲端旅行時可用下拉選單切換；記帳結算會算出誰給誰多少。
- 未登入時「共同記帳」為 Demo，可新增支出（新台幣整數），分帳小幫手以均分試算。
- 「旅行相簿」可上傳照片（JPG／PNG／WebP／GIF，每張 2MB 以內），本機最多保留 12 張。
- 「每日旅行日記」雲端模式每天一篇（同日重複新增會提示改編輯）；「旅伴聊天室」可送出訊息；「碰碰小社群」可發布景點與收藏。
- Demo 資料保存在目前瀏覽器的 localStorage，清除網站資料或換瀏覽器後不會保留。
