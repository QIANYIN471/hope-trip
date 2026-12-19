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
- 旅行聊天室（階段2）：雲端訊息即時同步（Realtime＋輪詢降級），顯示發送者與時間
- 旅行相簿（階段2）：私有 Storage bucket 上傳／顯示（signed URL）／刪除自己照片，照片時間供回顧時間軸
- 碰碰小社群（階段2）：公開貼文未登入可瀏覽，登入可發文、收藏／取消收藏；附近景點定位保留
- 範例旅行模板：京都／台南／花東三趟內建範例與「我的旅行」區隔，可瀏覽行程並一鍵複製（登入建雲端旅行＋複製景點座標；未登入建本機副本）
- 旅行回顧：走了多遠（景點座標直線估算）、景點數、天數、總花費、共有相簿照片時間軸，可分享／複製摘要
- 2026-12-19 大更新：社群編輯／店名搜尋帶地址／屏蔽／檢舉／追蹤／地區與關鍵字搜尋、共享旅行模板（發布＋套用）、手機快捷列、取消邀請、低頻音效、載入優化（地圖延遲載入、圖片 lazy、社群快取、骨架屏）、相簿說明＋大圖、日記照片、預算＋分類統計＋多幣別約略換算＋自訂分攤、回顧分享圖、下一站卡片、打包清單、天氣（Open-Meteo）、行程拖曳排序、PWA 基本離線、Google 登入按鈕（需 Supabase 後台開啟 Google Provider；推播需 VAPID 金鑰與後端排程，尚未開通）
- 2026-12-19 截圖修正：移除夜晚／深色模式（強制淺色並清除舊偏好）、手機側欄可捲動到底且字體加大、旅行頁與回顧頁標題／日期不再被按鈕或插圖蓋住、刪除旅行改為 5 秒倒數＋紅字警告（不再輸入旅行名稱）
- 上述雲端功能需先在 Supabase 執行 `202612160001_stage0_security_hardening.sql`、`202612170001_stage2_chat_album_community.sql` 、`202612170003_invite_unregistered_and_decline.sql` 、`202612170004_trip_icon_cover.sql` 與 `202612170005_chat_features.sql`，否則讀寫會被權限擋下並顯示中文提示

### Demo 階段（存在瀏覽器 localStorage）

- 未登入、或登入但尚無雲端旅行時，行程／記帳／日記／聊天／相簿頁面顯示 Demo 範例並清楚標示「Demo 展示模式」；登入並選定雲端旅行後自動切換為雲端資料，Demo 資料不會寫進雲端。社群未登入可瀏覽公開貼文。
- 標示「範例模板」的三趟內建行程不是使用者的旅行；本機副本與 Demo 資料只存在這台裝置，清除瀏覽器資料就會消失。共用電腦請不要在 Demo 相簿放私人照片。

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
8. `202612170001_stage2_chat_album_community.sql`：相簿 bucket 補 GIF 與 2MB 上限、社群作者欄位權限、Realtime 確認（聊天／相簿／社群）
9. `202612170003_invite_unregistered_and_decline.sql`：可先邀請尚未註冊的朋友（以 Email 待領）、小鈴鐺通知接受／婉拒邀請
10. `202612170004_trip_icon_cover.sql`：旅行標誌 emoji（icon）與封面背景（cover_style）欄位
11. `202612170005_chat_features.sql`：聊天相片／語音／位置／反應／回覆／編輯（messages 新欄位、message_reactions 表、trip-chat 私有 bucket）
12. `202612170006_avatar_trip_cover.sql`：頭像上傳（avatars bucket）＋旅行背景圖上傳（trip-covers bucket、cover_style 允許 custom:upload）
13. `202612170007_trip_settings_delete.sql`：旅行設置與刪除旅行（管理者 update/delete 政策重申、相簿／聊天檔案管理者清理權限）
14. `202612170008_essentials.sql`：必備五項權限（改暱稱、退出旅行／移除成員、記帳編輯刪除、刪自己社群貼文）
15. `202612170009_chat_multi_images.sql`：聊天室多圖傳送（messages.attachment_paths 整組路徑，最多 6 張）
16. `202612180001_upload_size.sql`：上傳圖片原始檔上限放寬到 15MB（前端自動壓縮，各 bucket 上限同步調高）
17. `202612180002_community_status.sql`：社群多圖／地點／反應／留言、旅行狀態（未開始／進行中／已結束）、自我介紹
18. `202612180003_chat_read_receipts.sql`：聊天已讀狀態（trip_members.last_read_at＋mark_trip_chat_read RPC）、未讀紅點、Realtime
19. `202612190001_big_update.sql`：社群編輯／屏蔽／檢舉／追蹤／地區、共享旅行模板、打包清單、旅行預算、日記照片、相簿說明編輯、取消邀請
20. `202612190002_favorite_spots.sql`：收藏景點庫（post_favorites 重申建表／權限／RLS，社群星星收藏、我的收藏、從收藏加入行程）
21. `202612190003_post_categories.sql`：社群分類可複選（categories 陣列＋其他，舊 category 同步相容）

> 省事做法：`202612170002_run_this_once.sql` 已把第 7、8、9、10、11、12、13、14、15、16、17、18、19、20、21 份合併成一份，在 Supabase SQL Editor 整份貼上 Run 一次即可，可重複執行。

## 頁面

- `/` 首頁 Dashboard（含旅行邀請）
- `/login` 登入、`/register` 註冊、`/forgot-password` 忘記密碼、`/reset-password` 設定新密碼
- `/trips` 我的旅行、`/trip/<id>` 旅行空間（成員與邀請）
- `/itinerary` 行程管理（登入＋雲端旅行＝雲端；否則 Demo）
- `/expenses` 共同記帳（登入＋雲端旅行＝雲端；否則 Demo）
- `/album` 旅行相簿（登入＋雲端旅行＝雲端共有相簿；否則 Demo 本機照片）
- `/diary` 每日旅行日記（登入＋雲端旅行＝雲端；否則 Demo）
- `/chat` 旅行聊天室（登入＋雲端旅行＝雲端即時訊息；否則 Demo）
- `/community` 碰碰小社群（公開貼文雲端化＋附近景點；未設定雲端時 Demo）
- `/templates` 範例旅行模板（瀏覽＋一鍵複製）
- `/recap` 旅行回顧（距離／花費／照片時間軸／分享摘要）
- `/profile` 個人資料（可上傳自己的頭像照片，登入後同步給旅伴）

## Demo 操作

- 首頁按「建立新旅行」：登入後建立的是雲端旅行；未登入會先導向登入頁。
- 登入並建立雲端旅行後，「行程管理／共同記帳／每日日記」切換為雲端模式（頁面上方標示「雲端」），有多趟雲端旅行時可用下拉選單切換；記帳結算會算出誰給誰多少。
- 未登入時「共同記帳」為 Demo，可新增支出（新台幣整數），分帳小幫手以均分試算。
- 「旅行相簿」可上傳照片（JPG／PNG／WebP／GIF，每張 2MB 以內）；雲端模式存私有 bucket 供成員查看，本機 Demo 最多保留 12 張。
- 「每日旅行日記」雲端模式每天一篇（同日重複新增會提示改編輯）；「旅伴聊天室」可送出訊息；「碰碰小社群」可發布景點與收藏。
- Demo 資料保存在目前瀏覽器的 localStorage，清除網站資料或換瀏覽器後不會保留。
