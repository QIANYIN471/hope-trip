"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  Album, ArrowLeft, ArrowRight, BedDouble, Bell, BookOpen, Bus, Calculator, CalendarDays, CalendarRange, Camera,
  Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Cloud, Compass, Flower2, Hand, Heart,
  CircleAlert, Home, ImageIcon, ImagePlus, Landmark, Laugh, Leaf, LogOut, Mail, MapPin, Menu, MessageCircle, Mic, Navigation, PartyPopper, Plus, Receipt, Reply, ShoppingBag, Square, ThumbsUp,
  Pencil, Search, Send, Settings, Smile, Sprout, Sunset, Ticket, Trash2, UtensilsCrossed, Volume2, VolumeX, Share2, Sparkles, Star, Sun, Users, Wallet, X, EyeOff, Flag, UserPlus, CloudSun, Luggage, GripVertical, Download,
} from "lucide-react";
import dynamic from "next/dynamic";
import type { MapSpot } from "@/components/trip-map";
// 地圖元件延遲載入：只有進出行程/位置訊息時才下載，首頁更快。
const ItineraryMap = dynamic(() => import("@/components/trip-map").then(m => m.ItineraryMap), {
  loading: () => <div className="skeleton" role="status" aria-label="地圖載入中"/>,
});
const LocationThumb = dynamic(() => import("@/components/trip-map").then(m => m.LocationThumb), {
  loading: () => <div className="skeleton" role="status" aria-label="地圖縮圖載入中"/>,
});

type Trip = { id: string | number; name: string; place: string; dates: string; start: string; end: string; people: number; tone: string; emoji: string; description: string; source?: "demo" | "supabase"; isTemplate?: boolean; templateId?: number; budgetEstimate?: number; cover?: string; coverUrl?: string; budget?: number | null; status?: "planned" | "ongoing" | "ended" };
type Expense = { id: number; title: string; amount: number; category: string; payer: string; date: string };
type Diary = { id: number; title: string; day: string; body: string; photo?: string };
type Post = { id: number; place: string; author: string; description: string; emoji: string; liked: boolean; rating: string; category?: string; categories?: string[]; address?: string; region?: string; latitude?: number | null; longitude?: number | null; images?: string[] };
type Message = { id: number; author: string; text: string; time: string; mine?: boolean; kind?: "text" | "image" | "audio" | "location"; image?: string; images?: string[]; audio?: string; audioSeconds?: number; latitude?: number; longitude?: number; replyTo?: number; reactions?: string[]; edited?: boolean };
type Plan = { id: number; tripId?: number; day: number; time: string; name: string; place: string; note: string; emoji: string; latitude?: number | null; longitude?: number | null };
type TripMember = { user_id: string; role: "owner" | "member"; joined_at: string; display_name: string; avatar_url: string | null; last_read_at?: string | null; last_read_message_id?: string | null };
type MyTripInvitation = { invitation_id: string; trip_id: string; trip_name: string; destination: string; owner_name: string; created_at: string; expires_at: string | null };
type OwnerTripInvitation = { invitation_id: string; invitee_email: string; invitee_name: string; created_at: string; expires_at: string | null };
// 階段1 雲端資料型別（對應 itinerary_items / expenses / expense_shares / diary_entries）
type CloudPlan = { id: string; trip_id: string; title: string; visit_date: string; start_time: string | null; end_time: string | null; address: string; latitude: number | null; longitude: number | null; notes: string; created_by: string; sort_order?: number };
type CloudExpense = { id: string; trip_id: string; title: string; amount_twd: number; category: string; payer_id: string; spent_on: string; notes: string; created_by: string };
type CloudShare = { id: string; expense_id: string; user_id: string; share_amount_twd: number };
type CloudDiary = { id: string; trip_id: string; entry_date: string; title: string; content: string; created_by: string; photo_url?: string | null };
// 階段2 雲端資料型別（messages / photos / public_posts / post_favorites）
type CloudMessage = { id: string; trip_id: string; sender_id: string; content: string; created_at: string; type?: string; attachment_path?: string | null; attachment_paths?: string[] | null; latitude?: number | null; longitude?: number | null; audio_seconds?: number | null; reply_to?: string | null; edited_at?: string | null; signedUrl?: string; signedUrls?: string[] };
type CloudReaction = { message_id: string; user_id: string; emoji: string };
type CloudPhoto = { id: string; trip_id: string; uploaded_by: string; storage_path: string; caption: string; taken_at: string | null; created_at: string; signedUrl?: string };
type CloudPost = { id: string; author_id?: string; place_name: string; description: string; address: string; image_url: string | null; image_urls?: string[] | null; latitude?: number | null; longitude?: number | null; category?: string | null; categories?: string[] | null; region?: string | null; created_at: string; author_name?: string; author_avatar_url?: string | null };
// 收藏景點庫：雲端貼文存 post_favorites，未登入／範例貼文存本機快照，統一成 FavoriteSpot。
type FavoriteSpot = { key: string; cloudPostId?: string; name: string; description: string; address: string; category: string; categories?: string[]; region: string; latitude: number | null; longitude: number | null; image: string | null };
type PostReaction = { post_id: string; user_id: string; emoji: string };
type PostComment = { id: string; post_id: string; author_id: string; content: string; created_at: string; author_name?: string; author_avatar_url?: string | null };
type CloudList<T> = { tripId: string | null; items: T[]; loading: boolean; error: string };
const emptyCloudList = <T,>(): CloudList<T> => ({ tripId: null, items: [], loading: false, error: "" });
const EXPENSE_CATEGORIES: Record<string, string> = { food: "餐飲", transport: "交通", lodging: "住宿", tickets: "門票", shopping: "購物", other: "其他" };
const POST_CATEGORIES = ["景點", "美食", "咖啡與甜點", "住宿", "交通", "其他"];
// 社群分類可複選：categories 陣列為主，舊 category 單值同步相容（存第一個）。
function normalizeCategories(input: unknown, fallback?: string | null): string[] {
  const raw = Array.isArray(input) ? input : typeof input === "string" ? input.split(/[、,，/]/) : [];
  const valid = [...new Set(raw.map(v => String(v).trim()).filter(v => POST_CATEGORIES.includes(v)))];
  if (valid.length) return valid;
  return fallback && POST_CATEGORIES.includes(fallback) ? [fallback] : ["景點"];
}
function postCategories(post: { categories?: string[] | null; category?: string | null }): string[] {
  return normalizeCategories(post.categories, post.category);
}
const MAX_EXPENSE_TWD = 10000000;
const REGIONS = ["全部地區", "台北", "新北", "桃園", "台中", "台南", "高雄", "基隆", "新竹", "苗栗", "彰化", "南投", "雲林", "嘉義", "屏東", "宜蘭", "花蓮", "台東", "澎湖", "金門", "馬祖", "日本", "韓國", "其他"];
function regionOf(address?: string | null, region?: string | null) {
  if (region) return region;
  const text = address ?? "";
  return REGIONS.find(r => r !== "全部地區" && r !== "其他" && text.includes(r)) ?? (text ? "其他" : "");
}
const CURRENCIES: Record<string, { label: string; rate: number; symbol: string }> = {
  TWD: { label: "新台幣", rate: 1, symbol: "NT$" },
  JPY: { label: "日圓（約）", rate: 4.7, symbol: "¥" },
  KRW: { label: "韓元（約）", rate: 42, symbol: "₩" },
  USD: { label: "美元（約）", rate: 0.031, symbol: "$" },
  EUR: { label: "歐元（約）", rate: 0.029, symbol: "€" },
}; // 與階段0 migration 的金額上限一致
function todayLocal() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
function tripStatus(trip: Trip): { label: string; cls: string; key: "planned" | "ongoing" | "ended" } {
  if (trip.status === "ended") return { label: "已結束", cls: "planning", key: "ended" };
  if (trip.status === "ongoing") return { label: "進行中", cls: "soon", key: "ongoing" };
  if (trip.status === "planned") return { label: "未開始", cls: "planning", key: "planned" };
  const today = todayLocal();
  if (trip.end && trip.end < today) return { label: "已結束", cls: "planning", key: "ended" };
  if (trip.start && trip.start > today) return { label: "未開始", cls: "planning", key: "planned" };
  if (trip.start && trip.end) return { label: "進行中", cls: "soon", key: "ongoing" };
  return { label: "未開始", cls: "planning", key: "planned" };
}
function dateLabel(value: string) { return value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$1/$2/$3"); }
function shortDate(value: string) { const m = value.match(/^\d{4}-(\d{2})-(\d{2})$/); return m ? `${Number(m[1])}/${Number(m[2])}` : value; }
function timeLabel(value: string | null) { return value ? value.slice(0, 5) : "未定"; }
// 雲端錯誤中文化：不把資料庫原始訊息直接丟給使用者
const CLOUD_SETUP_HINT = "雲端功能還沒開通完成：請到 Supabase 左邊選 SQL Editor，把更新包裡 supabase/migrations/202612170002_run_this_once.sql 整份貼上按 Run，執行完重新整理這一頁就好。";
function friendlyCloudError(error: unknown, fallback: string) {
  const message = errorMessage(error, "");
  // 資料表權限還沒給（階段0 migration 未執行）或函式/資料表不存在：都是還沒跑開通 SQL
  if (/permission denied for (table|function|schema)|42501|does not exist|42P01|42883|PGRST202|PGRST204|PGRST205/i.test(message)) return CLOUD_SETUP_HINT;
  if (/bucket not found/i.test(message)) return "雲端相簿的儲存空間還沒建立：" + CLOUD_SETUP_HINT;
  if (/row-level security/i.test(message)) return "這趟旅行目前不開放你存取：請確認你已加入這趟旅行（被邀請的話先到右上角小鈴鐺接受邀請）。";
  if (/duplicate key|unique/i.test(message)) return "這一天已經有一篇日記了，請改編輯那一篇。";
  if (/check constraint|violates/i.test(message)) return "資料格式不正確，請檢查日期、時間與金額後再試。";
  if (/failed to fetch|network/i.test(message)) return "目前無法連線，請檢查網路後再試。";
  if (/jwt|not authenticated|401/i.test(message)) return "登入狀態已過期，請重新登入。";
  return fallback;
}


// 地圖定位：有座標連座標、沒座標用地址＋標題搜尋（Google Maps 通用連結）
function mapsUrl(title: string, address: string, latitude?: number | null, longitude?: number | null) {
  const query = latitude != null && longitude != null ? `${latitude},${longitude}` : [title, address].filter(Boolean).join(" ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
function parseCoordinate(value: FormDataEntryValue | null, min: number, max: number) {
  const num = Number(value);
  return value && Number.isFinite(num) && num >= min && num <= max ? num : null;
}
type PlaceSuggestion = { place_id: number; display_name: string; lat: string; lon: string; name?: string; namedetails?: Record<string,string> };
// 地址／景點搜尋（OpenStreetMap Nominatim，免金鑰）：debounce 600ms、不逐字狂打；
// 失敗或找不到就降級為純文字地址，不擋儲存。
function PlaceSearchInput({ name, defaultValue = "", defaultLatitude = null, defaultLongitude = null, placeholder, onPick }: {
  name: string; defaultValue?: string; defaultLatitude?: number | null; defaultLongitude?: number | null; placeholder?: string;
  onPick?: (placeName: string, address: string, latitude: number, longitude: number) => void;
}) {
  const [value, setValue] = useState(defaultValue);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    defaultLatitude != null && defaultLongitude != null ? { lat: defaultLatitude, lng: defaultLongitude } : null);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [status, setStatus] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const abort = useRef<AbortController | null>(null);
  const selectedText = useRef(defaultValue);
  useEffect(() => () => { window.clearTimeout(timer.current); abort.current?.abort(); }, []);
  function onChange(text: string) {
    setValue(text);
    if (text !== selectedText.current) setCoords(null);
    window.clearTimeout(timer.current);
    abort.current?.abort();
    if (text.trim().length < 2) { setSuggestions([]); setStatus(""); return; }
    setStatus("正在搜尋地點…");
    timer.current = window.setTimeout(async () => {
      const controller = new AbortController();
      abort.current = controller;
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=1&namedetails=1&accept-language=zh-TW&q=${encodeURIComponent(text.trim())}`;
        const res = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
        if (!res.ok) throw new Error("search failed");
        const data = (await res.json()) as PlaceSuggestion[];
        setSuggestions(Array.isArray(data) ? data : []);
    setStatus(data?.length ?"選一個正確位置，定位會更準" :"找不到建議，沒關係，可直接儲存文字地址。");
      } catch {
        if (!controller.signal.aborted) { setSuggestions([]); setStatus("地點搜尋暫時無法使用，可直接儲存文字地址。"); }
      }
    }, 600);
  }
  function pick(item: PlaceSuggestion) {
    const text = item.display_name.slice(0, 500);
    selectedText.current = text;
    setValue(text);
    setCoords({ lat: Number(item.lat), lng: Number(item.lon) });
    onPick?.(item.name || item.namedetails?.["name:zh"] || item.namedetails?.name || text.split(",")[0], text, Number(item.lat), Number(item.lon));
    setSuggestions([]);
  setStatus("已定位到這個位置");
  }
  return <span className="place-search">
    <input name={name} maxLength={500} value={value} placeholder={placeholder} autoComplete="off"
      onChange={e => onChange(e.target.value)} aria-label="地址或景點搜尋"/>
    <input type="hidden" name="latitude" value={coords?.lat ?? ""}/>
    <input type="hidden" name="longitude" value={coords?.lng ?? ""}/>
    {suggestions.length > 0 && <span className="place-suggestions" role="listbox">
      {suggestions.map(item => <button type="button" key={item.place_id} role="option" aria-selected="false" onClick={() => pick(item)}>
        <MapPin size={13}/><span>{item.name ? <><b>{item.name}</b><small>{item.display_name}</small></> : item.display_name}</span>
      </button>)}
    </span>}
    {status && <small className="place-search-status" role="status">{status}</small>}
  </span>;
}

const starterTrips: Trip[] = [
  { id: 1, name: "京都慢慢散步", place: "日本・京都", dates: "2026/12/18 — 12/22", start: "2026-12-18", end: "2026-12-22", people: 4, tone: "lavender", emoji: "⛩️", cover: "photo:kyoto", description: "一起迷路、一起吃抹茶的冬日旅行。", source: "demo", isTemplate: true, templateId: 1, budgetEstimate: 25000 },
  { id: 2, name: "台南吃吃喝喝", place: "台灣・台南", dates: "2027/01/08 — 01/10", start: "2027-01-08", end: "2027-01-10", people: 3, tone: "peach", emoji: "🍮", cover: "photo:tainan", description: "把口袋名單通通吃一遍！", source: "demo", isTemplate: true, templateId: 2, budgetEstimate: 6000 },
  { id: 3, name: "花東看海計畫", place: "台灣・花蓮", dates: "2027/02/14 — 02/16", start: "2027-02-14", end: "2027-02-16", people: 5, tone: "blue", emoji: "🌊", cover: "photo:sea", description: "沿著海線收集陽光與風景。", source: "demo", isTemplate: true, templateId: 3, budgetEstimate: 8000 },
];
const startExpenses: Expense[] = [
  { id: 1, title: "京都町家民宿", amount: 8400, category: "住宿", payer: "小安", date: "12/18" },
  { id: 2, title: "機場巴士車票", amount: 920, category: "交通", payer: "阿哲", date: "12/18" },
  { id: 3, title: "抹茶拿鐵和點心", amount: 680, category: "餐飲", payer: "小安", date: "12/19" },
];
const startPosts: Post[] = [
  { id: 1, place: "京都・哲學之道", author: "小安", description: "早上人很少，沿著水道散步超療癒，記得帶一杯熱咖啡。", emoji: "🍁", liked: false, rating: "散步推薦", categories: ["景點"], category: "景點" },
  { id: 2, place: "台南・漁光島", author: "米米", description: "夕陽把整片海染成橘色，坐在沙灘上發呆就是最好的行程。", emoji: "🌅", liked: true, rating: "私房景點", categories: ["景點"], category: "景點" },
  { id: 3, place: "花蓮・山度空間", author: "阿哲", description: "海景咖啡配上山線的風，窗邊的位置一定要先預約！", emoji: "☕", liked: false, rating: "咖啡地圖", categories: ["景點", "咖啡與甜點"], category: "景點" },
];
const DEMO_DATA_VERSION = 2;
const startPlans: Plan[] = [
  { id: 1, tripId: 1, day: 1, time: "09:30", name: "抵達關西國際機場", place: "大阪府泉佐野市泉州空港北1番地", emoji: "✈️", note: "搭乘 HARUKA 前往京都", latitude: 34.4320, longitude: 135.2304 },
  { id: 2, tripId: 1, day: 1, time: "13:00", name: "錦市場吃午餐", place: "京都市中京區錦小路通", emoji: "🍡", note: "先吃豆乳甜甜圈！", latitude: 35.0050, longitude: 135.7648 },
  { id: 3, tripId: 1, day: 1, time: "15:30", name: "清水寺散步", place: "京都市東山區清水1丁目294", emoji: "⛩️", note: "沿著二年坂慢慢走", latitude: 34.9949, longitude: 135.7850 },
  { id: 4, tripId: 1, day: 2, time: "10:00", name: "嵐山竹林小徑", place: "京都市右京區嵯峨天龍寺芒ノ馬場町", emoji: "🎋", note: "想搭小火車的要提早買票", latitude: 35.0167, longitude: 135.6711 },
  { id: 5, tripId: 1, day: 2, time: "13:30", name: "渡月橋與午餐", place: "京都市右京區嵯峨中之島町", emoji: "🍱", note: "試試看湯豆腐料理", latitude: 35.0128, longitude: 135.6778 },
  // 台南吃吃喝喝（2027/01/08–01/10）
  { id: 11, tripId: 2, day: 1, time: "10:00", name: "赤崁樓", place: "台南市中西區民族路二段212號", emoji: "🏯", note: "先看荷蘭時期古蹟，旁邊就是武廟", latitude: 22.9972744, longitude: 120.2027032 },
  { id: 12, tripId: 2, day: 1, time: "12:00", name: "國華街吃午餐", place: "台南市中西區國華街二段", emoji: "🍜", note: "碗粿、春捲、牛肉湯排隊名店都在這條", latitude: 22.9975, longitude: 120.1965 },
  { id: 13, tripId: 2, day: 1, time: "15:00", name: "台南孔廟與府中街", place: "台南市中西區南門路2號", emoji: "🌳", note: "全台首學，府中街買椪餅當伴手禮", latitude: 22.9903049, longitude: 120.2042518 },
  { id: 14, tripId: 2, day: 1, time: "17:30", name: "神農街散步", place: "台南市中西區神農街", emoji: "🏮", note: "傍晚燈籠亮起來最漂亮，老屋小店慢慢逛", latitude: 22.9978048, longitude: 120.1960119 },
  { id: 15, tripId: 2, day: 2, time: "09:30", name: "安平古堡", place: "台南市安平區國勝路82號", emoji: "🧱", note: "登瞭望台看安平港，記得吃蝦餅", latitude: 23.0016115, longitude: 120.1605683 },
  { id: 16, tripId: 2, day: 2, time: "11:00", name: "安平樹屋", place: "台南市安平區古堡街194號", emoji: "🌿", note: "榕樹包住老倉庫，空中步道很好拍", latitude: 23.0040325, longitude: 120.1597397 },
  { id: 17, tripId: 2, day: 2, time: "14:00", name: "四草綠色隧道", place: "台南市安南區大眾路360號", emoji: "🛶", note: "搭竹筏看紅樹林，戴帽子防曬", latitude: 23.0192700, longitude: 120.1358900 },
  { id: 18, tripId: 2, day: 2, time: "17:30", name: "漁光島看夕陽", place: "台南市安平區漁光路", emoji: "🌅", note: "坐在沙灘上等夕陽把海染成橘色", latitude: 22.9820, longitude: 120.1580 },
  { id: 19, tripId: 2, day: 3, time: "10:00", name: "奇美博物館", place: "台南市仁德區文華路二段66號", emoji: "🏛️", note: "先在阿波羅噴泉拍照，再進去看展", latitude: 22.9344589, longitude: 120.2264620 },
  { id: 20, tripId: 2, day: 3, time: "15:00", name: "藍晒圖文創園區", place: "台南市南區西門路一段689巷", emoji: "🎨", note: "回程前逛文創小店、喝杯咖啡", latitude: 22.9867716, longitude: 120.1968249 },
  // 花東看海計畫（2027/02/14–02/16）
  { id: 21, tripId: 3, day: 1, time: "09:00", name: "七星潭看海", place: "花蓮縣新城鄉七星街", emoji: "🌊", note: "疊石頭許願，海浪聲超療癒", latitude: 24.0250, longitude: 121.6310 },
  { id: 22, tripId: 3, day: 1, time: "11:00", name: "清水斷崖", place: "花蓮縣秀林鄉崇德村", emoji: "⛰️", note: "蘇花公路最美的海景，停匯德景觀步道", latitude: 24.2104174, longitude: 121.6791859 },
  { id: 23, tripId: 3, day: 1, time: "14:30", name: "太魯閣國家公園遊客中心", place: "花蓮縣秀林鄉富世村富世291號", emoji: "🏞️", note: "先看展覽了解峽谷，再走砂卡礑步道", latitude: 24.1587, longitude: 121.6216 },
  { id: 24, tripId: 3, day: 1, time: "18:30", name: "東大門夜市晚餐", place: "花蓮市中山路50號", emoji: "🍢", note: "烤玉米、棺材板、炸彈蔥油餅", latitude: 23.9725428, longitude: 121.6113112 },
  { id: 25, tripId: 3, day: 2, time: "10:00", name: "伯朗大道騎單車", place: "台東縣池上鄉伯朗大道", emoji: "🚲", note: "在金城武樹下拍照，租電動車比較輕鬆", latitude: 23.0996631, longitude: 121.2175333 },
  { id: 26, tripId: 3, day: 2, time: "12:30", name: "池上飯包文化故事館", place: "台東縣池上鄉忠孝路259號", emoji: "🍱", note: "午餐吃正宗池上便當", latitude: 23.1242919, longitude: 121.2208113 },
  { id: 27, tripId: 3, day: 2, time: "15:30", name: "鹿野高台", place: "台東縣鹿野鄉高台路42巷", emoji: "🪂", note: "看飛行傘起飛，草原上野餐", latitude: 22.9128610, longitude: 121.1194541 },
  { id: 28, tripId: 3, day: 3, time: "09:30", name: "三仙台", place: "台東縣成功鎮基翬路74號", emoji: "🌉", note: "走八拱跨海步橋到離岸小島", latitude: 23.1252812, longitude: 121.4177581 },
  { id: 29, tripId: 3, day: 3, time: "14:00", name: "台東森林公園", place: "台東市馬亨亨大道", emoji: "🌲", note: "琵琶湖畔騎單車，黑森林裡乘涼", latitude: 22.7628438, longitude: 121.1573406 },
  { id: 30, tripId: 3, day: 3, time: "16:30", name: "台東鐵道藝術村", place: "台東市鐵花路371號", emoji: "🚂", note: "舊火車站改造的市集，回程前逛逛", latitude: 22.7521040, longitude: 121.1466686 },
];

// 範例模板與旅行回顧
type RecapPhoto = { id: string; tripKey: string; src: string; caption: string; takenAt: string; author?: string; sample?: boolean; timeNote?: string };
type PhotoMeta = { src: string; tripKey: string; uploadedAt: string };
const TEMPLATE_IDS = [1, 2, 3];
function isTemplateTrip(trip: Trip) {
  return Boolean(trip.isTemplate) || (trip.source === "demo" && TEMPLATE_IDS.includes(Number(trip.id)) && starterTrips.some(t => t.id === Number(trip.id) && t.name === trip.name));
}
function tripDayCount(trip: Trip) {
  if (!trip.start || !trip.end) return 0;
  const diff = Math.round((new Date(`${trip.end}T00:00:00`).getTime() - new Date(`${trip.start}T00:00:00`).getTime()) / 86400000);
  return diff >= 0 ? diff + 1 : 0;
}
function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
type RecapSpot = { name: string; date: string; time: string; latitude?: number | null; longitude?: number | null };
function routeDistanceKm(spots: RecapSpot[]) {
  let total = 0; let prev: RecapSpot | null = null;
  for (const spot of spots) {
    if (spot.latitude == null || spot.longitude == null) continue;
    if (prev?.latitude != null && prev?.longitude != null) total += haversineKm(prev.latitude, prev.longitude, spot.latitude, spot.longitude);
    prev = spot;
  }
  return total;
}
function formatKm(km: number) { return km >= 100 ? `${Math.round(km).toLocaleString()} 公里` : `${km.toFixed(1)} 公里`; }
function formatPhotoDateTime(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
// 範例回顧照片（示意圖＋範例時間點，之後接雲端 photos 表時以 taken_at 為準）
const sampleRecapPhotos: RecapPhoto[] = [
  { id: "sample-kyoto-1", tripKey: "demo:1", src: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=800&q=80", caption: "清水寺的午後", takenAt: "2026-12-18T15:42:00", author: "小安", sample: true },
  { id: "sample-kyoto-2", tripKey: "demo:1", src: "https://images.unsplash.com/photo-1478436127897-769e1b3f0f36?auto=format&fit=crop&w=800&q=80", caption: "錦市場的午餐", takenAt: "2026-12-18T13:18:00", author: "米米", sample: true },
  { id: "sample-kyoto-3", tripKey: "demo:1", src: "https://images.unsplash.com/photo-1528360983277-13d401cdc186?auto=format&fit=crop&w=800&q=80", caption: "嵐山竹林小徑", takenAt: "2026-12-19T10:26:00", author: "阿哲", sample: true },
  { id: "sample-kyoto-4", tripKey: "demo:1", src: "https://images.unsplash.com/photo-1524413840807-0c3cb6fa808d?auto=format&fit=crop&w=800&q=80", caption: "渡月橋邊的合照", takenAt: "2026-12-19T14:05:00", author: "小安", sample: true },
  { id: "sample-tainan-1", tripKey: "demo:2", src: "https://images.unsplash.com/photo-1545569341-9eb8b30979d9?auto=format&fit=crop&w=800&q=80", caption: "赤崁樓的紅磚", takenAt: "2027-01-08T10:24:00", author: "米米", sample: true },
  { id: "sample-tainan-2", tripKey: "demo:2", src: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=800&q=80", caption: "漁光島的夕陽", takenAt: "2027-01-09T17:48:00", author: "小安", sample: true },
  { id: "sample-tainan-3", tripKey: "demo:2", src: "https://images.unsplash.com/photo-1492571350019-22de08371fd3?auto=format&fit=crop&w=800&q=80", caption: "神農街的燈籠", takenAt: "2027-01-08T18:12:00", author: "阿哲", sample: true },
  { id: "sample-huadong-1", tripKey: "demo:3", src: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=800&q=80", caption: "七星潭的海", takenAt: "2027-02-14T09:31:00", author: "小安", sample: true },
  { id: "sample-huadong-2", tripKey: "demo:3", src: "https://images.unsplash.com/photo-1478436127897-769e1b3f0f36?auto=format&fit=crop&w=800&q=80", caption: "伯朗大道的稻田", takenAt: "2027-02-15T10:44:00", author: "米米", sample: true },
  { id: "sample-huadong-3", tripKey: "demo:3", src: "https://images.unsplash.com/photo-1528164344705-47542687000d?auto=format&fit=crop&w=800&q=80", caption: "三仙台跨海步橋", takenAt: "2027-02-16T09:57:00", author: "阿哲", sample: true },
];
const navItems = [
  { href: "/", label: "首頁", icon: Home }, { href: "/trips", label: "我的旅行", icon: Compass },
  { href: "/itinerary", label: "行程管理", icon: CalendarDays }, { href: "/expenses", label: "共同記帳", icon: Wallet },
  { href: "/album", label: "旅行相簿", icon: Album }, { href: "/diary", label: "每日日記", icon: BookIcon },
  { href: "/chat", label: "旅行聊天室", icon: MessageCircle }, { href: "/community", label: "碰碰小社群", icon: Heart },
  { href: "/templates", label: "範例模板", icon: Sparkles }, { href: "/recap", label: "旅行回顧", icon: Camera },
];
function BookIcon(props: React.ComponentProps<"svg">) { return <BookOpen {...props} />; }
const imageFor = (place: string) => place.includes("京都") ? "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1200&q=85" : place.includes("台南") ? "https://images.unsplash.com/photo-1545569341-9eb8b30979d9?auto=format&fit=crop&w=1200&q=85" : "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=85";

// 建立旅行選標誌與背景（像 Notion：emoji 圖示＋封面）
const TRIP_EMOJIS = ["🧳","⛩️","🏖️","🗻","🌸","🍜","🚗","✈️","🏕️","🌊","🎡","🏯","🌆","🍁","❄️","🎒","📸","🌅","🏝️","🚂","🍮","🎋","🏮","🌲","⛰️","🛶","🎨","☕","🍱","🌻","⭐","❤️"];
const TRIP_COVER_GRADIENTS: Record<string, { label: string; css: string }> = {
  "gradient:mint": { label: "薄荷綠", css: "linear-gradient(135deg,#bfe3c8,#6fae86)" },
  "gradient:peach": { label: "蜜桃橘", css: "linear-gradient(135deg,#ffd9b8,#f29b76)" },
  "gradient:lavender": { label: "薰衣草", css: "linear-gradient(135deg,#ddd3f5,#9a86c8)" },
  "gradient:blue": { label: "海空藍", css: "linear-gradient(135deg,#bcdcf2,#6d9fc4)" },
  "gradient:sunset": { label: "夕陽", css: "linear-gradient(135deg,#ffd29d,#ef7d7d)" },
  "gradient:forest": { label: "森林", css: "linear-gradient(135deg,#9dbf9f,#476b52)" },
  "gradient:rose": { label: "玫瑰粉", css: "linear-gradient(135deg,#f7cfd8,#d98aa5)" },
  "gradient:sand": { label: "沙灘米", css: "linear-gradient(135deg,#f2e3c2,#c9a86a)" },
};
const TRIP_COVER_PHOTOS: Record<string, { label: string; url: string }> = {
  "photo:kyoto": { label: "京都", url: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1200&q=85" },
  "photo:tainan": { label: "台南", url: "https://images.unsplash.com/photo-1545569341-9eb8b30979d9?auto=format&fit=crop&w=1200&q=85" },
  "photo:sea": { label: "看海", url: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=85" },
  "photo:sakura": { label: "櫻花", url: "https://images.unsplash.com/photo-1522383225653-ed111181a951?auto=format&fit=crop&w=1200&q=85" },
  "photo:mountain": { label: "山景", url: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=85" },
  "photo:city": { label: "城市", url: "https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?auto=format&fit=crop&w=1200&q=85" },
};
function coverBackground(cover: string | undefined, place: string, overlay: string, coverUrl?: string | null) {
  const custom = safeCoverUrl(coverUrl);
  if (custom) return `${overlay}, url("${custom}")`;
  const photo = cover ? TRIP_COVER_PHOTOS[cover] : undefined;
  if (photo) return `${overlay}, url("${photo.url}")`;
  const gradient = cover ? TRIP_COVER_GRADIENTS[cover] : undefined;
  if (gradient) return `${overlay}, ${gradient.css}`;
  return `${overlay}, url("${imageFor(place)}")`;
}
function defaultEmojiFor(place: string) {
  if (/京都|日本|東京|大阪|神社|寺/.test(place)) return "⛩️";
  if (/海|島|沖繩|墾丁|花蓮|台東|花東/.test(place)) return "🌊";
  if (/台南|美食|夜市|吃/.test(place)) return "🍜";
  if (/山|阿里山|合歡|登山|露營/.test(place)) return "🏕️";
  if (/雪|北海道|滑雪/.test(place)) return "❄️";
  if (/櫻|花/.test(place)) return "🌸";
  return "🧳";
}
function TripStylePicker({ emoji, setEmoji, cover, setCover, previewName, previewPlace, initialCoverUrl }: {
  emoji: string; setEmoji: (v: string) => void; cover: string; setCover: (v: string) => void;
  previewName: string; previewPlace: string; initialCoverUrl?: string;
}) {
  const [customPreview, setCustomPreview] = useState<string | null>(initialCoverUrl ?? null);
  const [coverFileError, setCoverFileError] = useState("");
  const pickPreset = (key: string) => { setCover(key); setCoverFileError(""); };
  return <div className="trip-style-picker">
    <div className="trip-style-preview" style={{ backgroundImage: coverBackground(cover, previewPlace, "linear-gradient(90deg, rgba(39,52,45,.55), rgba(39,52,45,.05))", cover === "custom:upload" ? customPreview : null) }}>
      <span className="trip-style-preview-emoji">{emoji || "🧳"}</span>
      <span className="trip-style-preview-name">{previewName || "我的小旅行"}</span>
    </div>
    <fieldset className="emoji-fieldset">
      <legend>旅行標誌（選一個 emoji）</legend>
      <div className="emoji-grid" role="radiogroup" aria-label="旅行標誌">
        {TRIP_EMOJIS.map(item => <button type="button" key={item} role="radio" aria-checked={emoji === item}
          className={emoji === item ? "emoji-option selected" : "emoji-option"} onClick={() => setEmoji(item)}>{item}</button>)}
      </div>
      <label className="custom-emoji">或自己輸入<input aria-label="自訂 emoji" placeholder="貼上一個 emoji" maxLength={8}
        onChange={e => { const v = [...e.target.value.trim()][0]; if (v) setEmoji(v); }}/></label>
    </fieldset>
    <fieldset className="emoji-fieldset">
      <legend>封面背景</legend>
      <div className="cover-grid" role="radiogroup" aria-label="封面背景">
        {Object.entries(TRIP_COVER_GRADIENTS).map(([key, item]) => <button type="button" key={key} role="radio" aria-checked={cover === key}
          aria-label={item.label} title={item.label} className={cover === key ? "cover-option selected" : "cover-option"}
          style={{ backgroundImage: item.css }} onClick={() => pickPreset(key)}/>)}
        {Object.entries(TRIP_COVER_PHOTOS).map(([key, item]) => <button type="button" key={key} role="radio" aria-checked={cover === key}
          aria-label={item.label} title={item.label} className={cover === key ? "cover-option photo selected" : "cover-option photo"}
          style={{ backgroundImage: `url("${item.url}")` }} onClick={() => pickPreset(key)}><span>{item.label}</span></button>)}
        <label className={cover === "custom:upload" ? "cover-option cover-upload selected" : "cover-option cover-upload"}
          style={customPreview ? { backgroundImage: `url("${customPreview}")` } : undefined}>
          <span className="cover-upload-label"><ImagePlus size={15}/> {customPreview ? "我的圖片" : "上傳圖片"}</span>
          <input type="file" name="cover_file" accept="image/jpeg,image/png,image/webp,image/gif" hidden
            onChange={e => {
              const file = e.target.files?.[0];
              if (!file) return;
              const problem = validateUploadImage(file);
              if (problem) { setCoverFileError(problem); e.target.value = ""; return; }
              setCoverFileError("");
              setCustomPreview(URL.createObjectURL(file));
              setCover("custom:upload");
            }}/>
        </label>
      </div>
      <p className="cover-upload-note">也可以上傳自己的背景圖（JPG／PNG／WebP／GIF，15MB 以內，會自動壓縮）。</p>
      {coverFileError && <p className="auth-feedback error" role="alert">{coverFileError}</p>}
    </fieldset>
    <input type="hidden" name="icon" value={emoji}/>
    <input type="hidden" name="cover_style" value={cover}/>
  </div>;
}
function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  if (typeof error === "string" && error) return error;
  return fallback;
}

// 沒有設定 Supabase 連線值時，網站仍可瀏覽 Demo 內容，
// 只是雲端功能停用，而不是直接崩潰。
const supabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);
const SUPABASE_NOT_CONFIGURED = "雲端功能尚未設定（缺少 Supabase 連線值），目前只能瀏覽 Demo 內容。";

function friendlyAuthError(error: unknown) {
  const message = errorMessage(error, "");
  if (/invalid login credentials/i.test(message)) return "電子郵件或密碼不正確，請再確認一次。";
  if (/email not confirmed/i.test(message)) return "這個帳號還沒完成信箱驗證，請先點確認信裡的連結。";
  if (/user already registered/i.test(message)) return "這個電子郵件已經註冊過了，請直接登入。";
  if (/password should be at least/i.test(message)) return "密碼太短了，請至少輸入 8 個字元。";
  if (/rate limit|too many/i.test(message)) return "操作太頻繁了，請稍等一下再試。";
  if (/failed to fetch|network/i.test(message)) return "目前無法連線，請檢查網路後再試。";
  return message || "目前無法完成，請稍後再試。";
}

// 只接受 https 圖片網址，避免把任意字串塞進 CSS background。
function safeImageUrl(value: string | null | undefined) {
  if (!value) return null;
  if (value.startsWith("data:image/")) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}


function safeCoverUrl(value: string | null | undefined) {
  const url = safeImageUrl(value);
  return url && !url.includes('"') ? url : null;
}

// 所有圖片上傳共用：原始檔上限 15MB，上傳前在瀏覽器自動壓縮
// （最長邊依用途縮小、品質調整，目標約 1MB；GIF 保留動畫不壓縮）。
const UPLOAD_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const UPLOAD_IMAGE_MAX_BYTES = 15 * 1024 * 1024;
function validateUploadImage(file: File): string {
  if (!UPLOAD_IMAGE_TYPES.includes(file.type)) return "只支援 JPG、PNG、WebP、GIF 圖片喔。";
  if (file.size > UPLOAD_IMAGE_MAX_BYTES) return "這張圖超過 15MB 太大了，換一張小一點的試試（15MB 以內會自動幫你壓縮）。";
  return "";
}
type CompressionMode = "original" | "balanced" | "saver";
const COMPRESSION_KEY = "hope-trip-compression";
function getCompressionMode(): CompressionMode {
  try {
    const value = localStorage.getItem(COMPRESSION_KEY);
    return value === "original" || value === "saver" ? value : "balanced";
  } catch { return "balanced"; }
}
function setCompressionMode(mode: CompressionMode) {
  try { localStorage.setItem(COMPRESSION_KEY, mode); } catch { /* 忽略 */ }
  window.dispatchEvent(new CustomEvent("hope-trip-compression", { detail: mode }));
}
async function downscaleImage(file: File, maxDim: number, force = false): Promise<Blob> {
  if (file.type === "image/gif") return file; // 保留動畫
  const mode = force ? "balanced" : getCompressionMode();
  if (mode === "original") return file; // 原圖不壓縮（15MB 上限內）
  const targetBytes = mode === "saver" ? 300 * 1024 : 1024 * 1024;
  if (mode === "saver") maxDim = Math.min(maxDim, 1280);
  try {
    const bitmap = await createImageBitmap(file);
    let scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    if (scale >= 1 && file.size <= targetBytes) return file;
    const type = file.type === "image/png" || file.type === "image/webp" ? "image/webp" : "image/jpeg";
    let best: Blob | null = null;
    for (let round = 0; round < 4; round++) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.75, 0.65, 0.55]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality));
        if (blob && (!best || blob.size < best.size)) best = blob;
        if (blob && blob.size <= targetBytes) return blob;
      }
      scale *= 0.8;
    }
    return best && best.size < file.size ? best : file;
  } catch { return file; }
}
function CompressionPicker({ compact = false }: { compact?: boolean }) {
  const mode = useSyncExternalStore(
    onStoreChange => {
      window.addEventListener("hope-trip-compression", onStoreChange);
      return () => window.removeEventListener("hope-trip-compression", onStoreChange);
    },
    getCompressionMode,
    () => "balanced" as CompressionMode,
  );
  return <label className={compact ? "compression-picker compact" : "compression-picker"}>
    <span>圖片壓縮</span>
    <select aria-label="圖片壓縮方式" value={mode} onChange={e => setCompressionMode(e.target.value as CompressionMode)}>
      <option value="original">原圖（不壓縮，最清楚）</option>
      <option value="balanced">均衡（預設，約 1MB）</option>
      <option value="saver">省流量（約 300KB）</option>
    </select>
    {!compact && <small>原圖最清楚但傳比較久；均衡適合大多數照片；省流量在山區或網路慢時更快。選擇會記在這台裝置。</small>}
  </label>;
}
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("讀取失敗"));
    reader.onerror = () => reject(new Error("讀取失敗"));
    reader.readAsDataURL(blob);
  });
}
function uploadExt(file: File, blob: Blob) {
  if (blob.type === "image/gif") return "gif";
  if (blob.type === "image/png") return "png";
  if (blob.type === "image/webp") return "webp";
  return "jpg";
}
async function uploadPublicImage(bucket: string, folder: string, file: File, maxDim: number): Promise<string> {
  const blob = await downscaleImage(file, maxDim, true);
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${uploadExt(file, blob)}`;
  const supabase = createClient();
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: blob.type || file.type, upsert: false });
  if (error) throw error;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}
function AvatarImg({ src, fallback, className }: { src: string | null | undefined; fallback: string; className?: string }) {
  const url = safeImageUrl(src);
  return url
    ? <span className={className} role="img" aria-label="頭像" style={{ backgroundImage: `url("${url}")`, backgroundSize: "cover", backgroundPosition: "center" }}/>
    : <span className={className}>{fallback}</span>;
}

// 簡單音效：WebAudio 即時合成，不用外部音檔。AudioContext 在第一次互動後才建立。
let audioCtx: AudioContext | null = null;
let soundEnabled = true;
function tone(freq: number, startOffset: number, duration: number, gainValue = 0.05, type: OscillatorType = "sine") {
  if (!soundEnabled || typeof window === "undefined") return;
  try {
    audioCtx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const t = audioCtx.currentTime + startOffset;
    const osc = audioCtx.createOscillator(); const gain = audioCtx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(gainValue, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t); osc.stop(t + duration + 0.02);
  } catch { /* 音效失敗不影響功能 */ }
}
const playSound = {
  // 低頻柔和版：頻率降到約一半、音量更小、包絡更慢，不刺耳。
  pop: () => tone(320, 0, 0.11, 0.022, "sine"),
  success: () => { tone(392, 0, 0.14, 0.03); tone(523, 0.1, 0.18, 0.03); },
  error: () => tone(174, 0, 0.22, 0.028, "sine"),
  remove: () => { tone(262, 0, 0.12, 0.026); tone(196, 0.09, 0.16, 0.026); },
  slide: () => tone(294, 0, 0.1, 0.016, "sine"),
};

export default function HopeTripApp() {
  const pathname = usePathname();
  const router = useRouter();
  const section = pathname.split("/").filter(Boolean)[0] || "home";
  const authPage = section === "login" || section === "register" || section === "forgot-password" || section === "reset-password";
  const [trips, setTrips] = useState<Trip[]>(starterTrips);
  const [expenses, setExpenses] = useState<Expense[]>(startExpenses);
  const [plans, setPlans] = useState<Plan[]>(startPlans);
  const [posts, setPosts] = useState<Post[]>(startPosts);
  const [messages, setMessages] = useState<Message[]>([
  { id: 1, author:"小安", text:"民宿訂好囉！離車站走路大概 8 分鐘", time:"10:24" },
    { id: 2, author: "米米", text: "太棒了～我來整理附近早餐店的口袋名單！", time: "10:31" },
    { id: 3, author: "阿哲", text: "大家想不想找一天去嵐山？聽說冬天很美", time: "10:42" },
  { id: 4, author:"你", text:"想！我把竹林小徑加進行程", time:"10:45", mine: true },
  ]);
  const [diaries, setDiaries] = useState<Diary[]>([
    { id: 1, title: "抵達京都的第一天", day: "Day 1・12 月 18 日", body: "一下飛機就感受到京都清涼的冬風。放好行李後，我們鑽進巷子裡找到一間小小的烏龍麵店。熱呼呼的湯，讓旅程正式開始了。" },
    { id: 2, title: "在清水寺遇見楓紅", day: "Day 2・12 月 19 日", body: "今天的陽光剛剛好。沿著二年坂慢慢走，轉角的烤糰子香氣讓我們又停下來了。" },
  ]);
  const [modal, setModal] = useState("");
  const [toast, setToast] = useState("");
  const [chatText, setChatText] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  useEffect(() => {
    // 音效偏好：存過就照存的；沒存過且使用者偏好減少動態，預設關閉。
    try {
      const saved = localStorage.getItem("hope-trip-sound");
      const initial = saved !== null ? saved === "on" : !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      soundEnabled = initial;
      queueMicrotask(() => setSoundOn(initial));
    } catch { /* 忽略 */ }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("button, a")) playSound.pop();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);
  const firstRenderRef = useRef(true);
  useEffect(() => {
    if (firstRenderRef.current) { firstRenderRef.current = false; return; }
    playSound.slide();
  }, [pathname]);
  const toggleSound = () => {
    const next = !soundOn;
    soundEnabled = next; setSoundOn(next);
    try { localStorage.setItem("hope-trip-sound", next ? "on" : "off"); } catch { /* 忽略 */ }
    if (next) playSound.success();
  };
  const [avatar, setAvatar] = useState("🌼");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [savedPhotos, setSavedPhotos] = useState<string[]>([]);
  const [photoMeta, setPhotoMeta] = useState<PhotoMeta[]>([]);
  const [copyingTemplateId, setCopyingTemplateId] = useState<number | null>(null);
  const [recapTripKey, setRecapTripKey] = useState("demo:1");
  const [cloudRecapPhotos, setCloudRecapPhotos] = useState<RecapPhoto[]>([]);
  const [activeDay, setActiveDay] = useState(1);
  const [demoTripId, setDemoTripId] = useState(1);
  const [hydrated, setHydrated] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [profileDisplayName, setProfileDisplayName] = useState("旅伴");
  const [profileBio, setProfileBio] = useState("");
  const [bioSaving, setBioSaving] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [cloudTrips, setCloudTrips] = useState<Trip[]>([]);
  const [cloudTripsLoading, setCloudTripsLoading] = useState(false);
  const [cloudTripsError, setCloudTripsError] = useState("");
  const [tripSaving, setTripSaving] = useState(false);
  const [styleSaving, setStyleSaving] = useState(false);
  const [styleError, setStyleError] = useState("");
  const [ownerTripIds, setOwnerTripIds] = useState<string[]>([]);
  const [settingsTrip, setSettingsTrip] = useState<Trip | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Trip | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [tripError, setTripError] = useState("");
  const [tripRefreshVersion, setTripRefreshVersion] = useState(0);
  const [myInvitations, setMyInvitations] = useState<MyTripInvitation[]>([]);
  const [myInvitationsLoading, setMyInvitationsLoading] = useState(false);
  const [myInvitationsError, setMyInvitationsError] = useState("");
  const [tripMembers, setTripMembers] = useState<TripMember[]>([]);
  const [tripMembersTripId, setTripMembersTripId] = useState<string | null>(null);
  const [tripMembersLoading, setTripMembersLoading] = useState(false);
  const [tripMembersError, setTripMembersError] = useState("");
  const [ownerInvitations, setOwnerInvitations] = useState<OwnerTripInvitation[]>([]);
  const [ownerInvitationsError, setOwnerInvitationsError] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteError, setInviteError] = useState("");
  const [inviteSaving, setInviteSaving] = useState(false);
  const [lastInvitedEmail, setLastInvitedEmail] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [invitationActionId, setInvitationActionId] = useState<string | null>(null);
  const notificationRef = useRef<HTMLDivElement>(null);
  // 階段1：雲端行程／記帳／日記（與 Demo localStorage 完全分離）
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [cloudPlans, setCloudPlans] = useState<CloudList<CloudPlan>>(emptyCloudList);
  const [cloudExpenses, setCloudExpenses] = useState<CloudList<CloudExpense>>(emptyCloudList);
  const [cloudShares, setCloudShares] = useState<CloudShare[]>([]);
  const [cloudDiaries, setCloudDiaries] = useState<CloudList<CloudDiary>>(emptyCloudList);
  const [cloudSaving, setCloudSaving] = useState(false);
  const [cloudFormError, setCloudFormError] = useState("");
  const [editingPlan, setEditingPlan] = useState<CloudPlan | null>(null);
  const [editingDiary, setEditingDiary] = useState<CloudDiary | null>(null);
  const [editingExpense, setEditingExpense] = useState<CloudExpense | null>(null);
  const [editingDemoExpense, setEditingDemoExpense] = useState<Expense | null>(null);
  const [memberSaving, setMemberSaving] = useState(false);
  const [nameSaving, setNameSaving] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);
  const [cloudPlanDate, setCloudPlanDate] = useState("");
  // 階段2：雲端聊天／相簿／社群
  const [cloudMessages, setCloudMessages] = useState<CloudList<CloudMessage>>(emptyCloudList);
  const [cloudPhotos, setCloudPhotos] = useState<CloudList<CloudPhoto>>(emptyCloudList);
  const [cloudPosts, setCloudPosts] = useState<{ items: CloudPost[]; loading: boolean; error: string; loaded: boolean }>({ items: [], loading: false, error: "", loaded: false });
  const [favoritePostIds, setFavoritePostIds] = useState<string[]>([]);
  const [cloudFavoritePosts, setCloudFavoritePosts] = useState<CloudPost[]>([]);
  const [localFavorites, setLocalFavorites] = useState<FavoriteSpot[]>(() => {
    try { const raw = JSON.parse(localStorage.getItem("hope-trip-favorite-spots") || "[]") as FavoriteSpot[]; return Array.isArray(raw) ? raw.filter(f => f && typeof f.key === "string" && typeof f.name === "string") : []; } catch { return []; }
  });
  const [stage2Saving, setStage2Saving] = useState(false);
  const [chatSending, setChatSending] = useState(false);
  const [cloudReactions, setCloudReactions] = useState<CloudReaction[]>([]);
  const [unreadByTrip, setUnreadByTrip] = useState<Record<string, number>>({});
  const markedReadRef = useRef<Record<string, string>>({});
  const [chatVisibilityTick, setChatVisibilityTick] = useState(0);
  const [editingPost, setEditingPost] = useState<CloudPost | null>(null);
  const [editingDemoPost, setEditingDemoPost] = useState<Post | null>(null);
  const postsFetchedAtRef = useRef(0);
  useEffect(() => {
    // 已移除夜晚模式：強制淺色，並清掉舊版留下的主題偏好。
    try { localStorage.removeItem("hope-trip-theme"); } catch { /* 忽略 */ }
    delete document.documentElement.dataset.theme;
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);
  useEffect(() => {
    if (!supabaseConfigured) {
      queueMicrotask(() => setAuthReady(true));
      return;
    }
    const supabase = createClient();
    let active = true;
    let profileRequest = 0;
    const loadProfileName = (userId: string | null, metadataName: unknown, email: string | undefined) => {
      const requestId = ++profileRequest;
      const authName = typeof metadataName === "string" ? metadataName.trim() : "";
      const fallbackName = authName || email?.split("@")[0]?.trim() || "旅伴";
      setProfileDisplayName(fallbackName || "旅伴");

      if (!userId) {
        setAvatarUrl(null);
        try {
          const demoName = localStorage.getItem("hope-trip-display-name")?.trim();
          if (demoName) setProfileDisplayName(demoName.slice(0, 60));
          setProfileBio(localStorage.getItem("hope-trip-bio") || "");
        } catch { /* 忽略 */ }
        return;
      }

      Promise.resolve(supabase.from("profiles").select("display_name, avatar_url, bio").eq("id", userId).maybeSingle()).catch(() => supabase.from("profiles").select("display_name, avatar_url").eq("id", userId).maybeSingle())
        .then(({ data }) => {
          if (!active || requestId !== profileRequest) return;
          const savedName = data?.display_name?.trim();
          setProfileDisplayName(savedName || fallbackName || "旅伴");
          setAvatarUrl(safeImageUrl(data?.avatar_url));
          setProfileBio((data as { bio?: string } | null)?.bio || "");
        })
        .catch(() => {
          if (active && requestId === profileRequest) setProfileDisplayName(fallbackName || "旅伴");
        });
    };

    let activeUserId: string | null = null;
    const syncAuthUser = (user: { id: string; user_metadata?: Record<string, unknown>; email?: string } | null) => {
      const nextUserId = user?.id ?? null;
      if (activeUserId !== nextUserId) {
        activeUserId = nextUserId;
        setCloudTrips([]);
        setOwnerTripIds([]);
        setCloudTripsLoading(false);
        setMyInvitations([]);
        setMyInvitationsLoading(false);
        setMyInvitationsError("");
        setTripMembers([]);
        setTripMembersTripId(null);
        setOwnerInvitations([]);
        setSelectedTripId(null);
        setCloudPlans(emptyCloudList());
        setCloudExpenses(emptyCloudList());
        setCloudShares([]);
        setCloudDiaries(emptyCloudList());
        setCloudMessages(emptyCloudList());
        setCloudPhotos(emptyCloudList());
        setFavoritePostIds([]);
        setUnreadByTrip({});
        markedReadRef.current = {};
        setCloudPosts({ items: [], loading: false, error: "", loaded: false });
      }
      setAuthUserId(nextUserId);
      loadProfileName(nextUserId, user?.user_metadata?.display_name, user?.email);
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      syncAuthUser(user);
      setAuthReady(true);
    });

    supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      if (error) setCloudTripsError(`確認登入狀態失敗：${error.message}`);
      const user = data.user;
      syncAuthUser(user);
      setAuthReady(true);
    }).catch(() => {
      if (!active) return;
      setCloudTripsError("目前無法確認登入狀態，請重新整理頁面再試一次。");
      setAuthReady(true);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!notificationsOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target as Node)) setNotificationsOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setNotificationsOpen(false); };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("mousedown", onPointerDown); document.removeEventListener("keydown", onKeyDown); };
  }, [notificationsOpen]);

  useEffect(() => {
    if (!authReady) return;
    if (!authUserId) return;

    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setCloudTripsLoading(true);
      setCloudTripsError("");
      Promise.resolve((async () => {
        const base = "id, name, destination, description, start_date, end_date, created_at, trip_members(count)";
        const withStyle = await createClient().from("trips")
          .select(`${base}, icon, cover_style, cover_url, status, budget_twd`)
          .order("created_at", { ascending: false });
        // 還沒執行最新 migration 時 icon/cover_style 欄位不存在，退回舊欄位不擋讀取。
        if (withStyle.error && /icon|cover_style|status|budget|column|42703|PGRST204/i.test(withStyle.error.message)) {
          return createClient().from("trips").select(base).order("created_at", { ascending: false }) as unknown as typeof withStyle;
        }
        return withStyle;
      })())
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setCloudTripsError(`讀取 Supabase 旅行失敗：${error.message}`);
          setCloudTripsLoading(false);
          return;
        }
        const rows = (data ?? []) as Array<{
          id: string; name: string; destination: string; description: string;
          start_date: string | null; end_date: string | null;
          icon?: string | null; cover_style?: string | null; cover_url?: string | null; status?: string | null; budget_twd?: number | null;
          trip_members: Array<{ count: number }>;
        }>;
        setCloudTrips(rows.map((row, index) => {
          const displayDate = (value: string | null) => value ? value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$1/$2/$3") : "";
          const start = row.start_date ?? "";
          const end = row.end_date ?? "";
          return {
            id: row.id,
            name: row.name,
            place: row.destination || "目的地待補",
            dates: start || end ? [displayDate(start), displayDate(end)].filter(Boolean).join(" — ") : "日期待補",
            start,
            end,
            people: row.trip_members?.[0]?.count ?? 1,
            tone: ["mint", "peach", "blue"][index % 3],
            emoji: row.icon || "🧳",
            cover: row.cover_style || undefined,
            coverUrl: safeImageUrl(row.cover_url) ?? undefined,
            status: row.status === "ongoing" || row.status === "ended" || row.status === "planned" ? row.status : undefined, budget: row.budget_twd ?? null,
            description: row.description || "一起出發，慢慢收集旅途回憶。",
            source: "supabase" as const,
          };
        }));
        setCloudTripsLoading(false);
      })
      .catch(error => {
        if (!active) return;
        setCloudTripsError(`讀取 Supabase 旅行失敗：${errorMessage(error, "連線失敗")}`);
        setCloudTripsLoading(false);
      });
    });
    return () => { active = false; };
  }, [authReady, authUserId, tripRefreshVersion]);

  useEffect(() => {
    if (!authReady || !authUserId) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setMyInvitationsLoading(true);
      setMyInvitationsError("");
      Promise.resolve(createClient().rpc("list_my_trip_invitations"))
      .then(({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        setMyInvitations((data ?? []) as MyTripInvitation[]);
      })
      .catch(error => {
        if (active) setMyInvitationsError(`讀取旅行邀請失敗：${errorMessage(error, "請稍後再試。")}`);
      })
      .finally(() => { if (active) setMyInvitationsLoading(false); });
    });
    return () => { active = false; };
  }, [authReady, authUserId, tripRefreshVersion]);

  // 我是哪些雲端旅行的管理者（列表上顯示「旅行設置／刪除」入口用）
  useEffect(() => {
    if (!authReady || !authUserId) return;
    let active = true;
    Promise.resolve(createClient().from("trip_members").select("trip_id, role").eq("user_id", authUserId))
      .then(({ data, error }) => {
        if (!active || error) return;
        const rows = (data ?? []) as Array<{ trip_id: string; role: string }>;
        setOwnerTripIds(rows.filter(row => row.role === "owner").map(row => row.trip_id));
      })
      .catch(() => { /* 讀不到就先不顯示管理入口，旅行頁仍以成員名單判斷 */ });
    return () => { active = false; };
  }, [authReady, authUserId, tripRefreshVersion]);

  useEffect(() => {
    // Demo 資料只存在這台裝置的瀏覽器。讀取時驗證形狀，
    // 資料損壞或被竄改時回到範例值，不讓畫面崩潰。
    const isRecord = (value: unknown): value is Record<string, unknown> =>
      Boolean(value) && typeof value === "object" && !Array.isArray(value);
    const loadList = <T,>(key: string, setter: (v: T[]) => void, fallback: T[], valid: (item: Record<string, unknown>) => boolean) => {
      try {
        const raw = localStorage.getItem(`hope-trip-${key}`);
        const parsed: unknown = raw ? JSON.parse(raw) : null;
        if (Array.isArray(parsed) && parsed.every(item => isRecord(item) && valid(item))) {
          setter(parsed as T[]);
        } else {
          setter(fallback);
        }
      } catch { setter(fallback); }
    };
    const hasStrings = (...fields: string[]) => (item: Record<string, unknown>) =>
      fields.every(field => typeof item[field] === "string");
    loadList("trips", setTrips, starterTrips, item =>
      hasStrings("name", "place", "dates", "emoji", "description")(item) &&
      (typeof item.id === "string" || typeof item.id === "number"));
    loadList("expenses", setExpenses, startExpenses, item =>
      hasStrings("title", "category", "payer", "date")(item) &&
      typeof item.amount === "number" && Number.isFinite(item.amount));
    // Demo 範例行程版本升級：舊版範例（id 為範例編號）換成新版真景點，
    // 使用者自己新增的行程（id 為時間戳）保留不動。
    try {
      const version = Number(localStorage.getItem("hope-trip-demo-version") || "1");
      const rawPlans = localStorage.getItem("hope-trip-plans");
      const parsedPlans: unknown = rawPlans ? JSON.parse(rawPlans) : null;
      const validPlans = Array.isArray(parsedPlans)
        ? (parsedPlans as Plan[]).filter(item => isRecord(item) &&
            hasStrings("time", "name", "place", "note", "emoji")(item) && typeof item.day === "number")
        : null;
      if (validPlans && version >= DEMO_DATA_VERSION) {
        queueMicrotask(() => setPlans(validPlans));
      } else if (validPlans) {
        const starterIds = new Set(startPlans.map(item => item.id));
        const userPlans = validPlans.filter(item => !starterIds.has(item.id) && item.id > 1000)
          .map(item => ({ ...item, tripId: item.tripId ?? 1 }));
        queueMicrotask(() => setPlans([...startPlans, ...userPlans]));
      } else {
        queueMicrotask(() => setPlans(startPlans));
      }
      localStorage.setItem("hope-trip-demo-version", String(DEMO_DATA_VERSION));
    } catch { queueMicrotask(() => setPlans(startPlans)); }
    loadList("posts", setPosts, startPosts, item =>
      hasStrings("place", "author", "description", "emoji", "rating")(item));
    loadList("diaries", setDiaries, diaries, hasStrings("title", "day", "body"));
    loadList("messages", setMessages, messages, hasStrings("author", "text", "time"));
    try {
      const rawPhotos = localStorage.getItem("hope-trip-photos");
      const parsedPhotos: unknown = rawPhotos ? JSON.parse(rawPhotos) : [];
      const validPhotos = Array.isArray(parsedPhotos)
        ? parsedPhotos.filter((photo): photo is string =>
            typeof photo === "string" && photo.startsWith("data:image/")).slice(0, 12)
        : [];
      queueMicrotask(() => setSavedPhotos(validPhotos));
      try {
        const rawMeta = localStorage.getItem("hope-trip-photo-meta");
        const parsedMeta: unknown = rawMeta ? JSON.parse(rawMeta) : [];
        if (Array.isArray(parsedMeta)) queueMicrotask(() => setPhotoMeta(parsedMeta.filter((m): m is PhotoMeta => isRecord(m) && typeof m.src === "string" && typeof m.tripKey === "string" && typeof m.uploadedAt === "string").slice(0, 12)));
        const savedRecapKey = localStorage.getItem("hope-trip-recap-trip");
        if (savedRecapKey) queueMicrotask(() => setRecapTripKey(savedRecapKey));
      } catch { /* 忽略 */ }
      const rawAvatar = localStorage.getItem("hope-trip-avatar");
      const parsedAvatar: unknown = rawAvatar ? JSON.parse(rawAvatar) : null;
      if (typeof parsedAvatar === "string" && (parsedAvatar.length <= 8 || (parsedAvatar.startsWith("data:image/") && parsedAvatar.length <= 600000))) queueMicrotask(() => setAvatar(parsedAvatar));
    } catch {
      queueMicrotask(() => setSavedPhotos([]));
    }
    const timer = window.setTimeout(() => setHydrated(true), 0);
    return () => window.clearTimeout(timer);
  // Load demo data once on first browser render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    // 照片 data URL 很容易塞爆 localStorage 配額；寫入失敗就略過，
    // 不要讓例外中斷整個畫面。
    const save = (key: string, value: unknown) => {
      try { localStorage.setItem(`hope-trip-${key}`, JSON.stringify(value)); } catch { /* quota exceeded */ }
    };
    save("trips", trips);
    save("expenses", expenses);
    save("plans", plans);
    save("posts", posts);
    save("diaries", diaries);
    save("messages", messages);
    save("photos", savedPhotos);
    save("photo-meta", photoMeta);
    save("avatar", avatar);
  }, [hydrated, trips, expenses, plans, posts, diaries, messages, savedPhotos, photoMeta, avatar]);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(""), 2600); return () => clearTimeout(id); }, [toast]);
  useEffect(() => {
    if (!modal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !tripSaving && !inviteSaving && !cloudSaving && !styleSaving && !deleteSaving) setModal("");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modal, tripSaving, inviteSaving, cloudSaving, styleSaving, deleteSaving]);

  const visibleTrips = [...cloudTrips, ...trips];
  const tripPathId = section === "trip" ? pathname.split("/").filter(Boolean)[1] : undefined;
  const activeTrip = (tripPathId ? visibleTrips.find(trip => String(trip.id) === tripPathId) : undefined)
    || visibleTrips.find(trip => trip.source === "supabase" && String(trip.id) === selectedTripId)
    || visibleTrips.find(trip => trip.source === "supabase")
    || starterTrips[0];
  const currentTripId = activeTrip.source === "supabase" ? String(activeTrip.id) : null;
  const cloudMode = Boolean(authUserId && currentTripId);
  const unreadChatCount = Object.values(unreadByTrip).reduce((sum, count) => sum + count, 0);
  const tripRosterReady = Boolean(currentTripId && tripMembersTripId === currentTripId);
  const isTripOwner = tripRosterReady && tripMembers.some(member => member.role === "owner" && member.user_id === authUserId);
  const title = section === "trip" ? activeTrip.name : ({ home: "我的小旅行", trips: "我的旅行", itinerary: "每日行程", expenses: "一起記帳", album: "旅行相簿", diary: "旅行日記", chat: "旅伴聊天室", community: "碰碰小社群", templates: "範例旅行模板", recap: "旅行回顧", profile: "我的個人資料" } as Record<string, string>)[section] || "我的小旅行";
  const totalExpense = expenses.reduce((sum, item) => sum + item.amount, 0);
  const members = ["小安", "阿哲", "米米", "你"];
  const showToast = (message: string) => {
    setToast(message);
    if (/失敗|錯誤|不足|無法/.test(message)) playSound.error();
    else if (/刪除/.test(message)) playSound.remove();
    else playSound.success();
  };

  useEffect(() => {
    if (!authUserId || !currentTripId) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setTripMembersTripId(currentTripId);
      setTripMembers([]);
      setOwnerInvitations([]);
      setTripMembersLoading(true);
      setTripMembersError("");
      setOwnerInvitationsError("");
      const supabase = createClient();
      Promise.resolve((async () => {
        const withRead = await supabase.from("trip_members")
          .select("user_id, role, joined_at, last_read_at, last_read_message_id")
          .eq("trip_id", currentTripId).order("joined_at", { ascending: true });
        // 還沒執行已讀 migration 時退回舊欄位，聊天照常使用、只是不顯示已讀。
        if (withRead.error && /last_read|column|42703|PGRST204/i.test(withRead.error.message)) {
          return supabase.from("trip_members").select("user_id, role, joined_at")
            .eq("trip_id", currentTripId).order("joined_at", { ascending: true }) as unknown as typeof withRead;
        }
        return withRead;
      })())
      .then(async ({ data, error }) => {
        if (error) throw error;
        const rows = (data ?? []) as Array<{ user_id: string; role: "owner" | "member"; joined_at: string; last_read_at?: string | null; last_read_message_id?: string | null }>;
        const memberIds = rows.map(row => row.user_id);
        const { data: profileRows, error: profileError } = memberIds.length
          ? await supabase.from("profiles").select("id, display_name, avatar_url").in("id", memberIds)
          : { data: [], error: null };
        if (profileError) throw profileError;
        if (!active) return;
        const profiles = new Map((profileRows ?? []).map(profile => [profile.id, profile]));
        const membersWithProfiles = rows.map(row => {
          const profile = profiles.get(row.user_id);
          return { ...row, display_name: profile?.display_name?.trim() || "旅伴", avatar_url: profile?.avatar_url ?? null };
        });
        setTripMembers(membersWithProfiles);
        if (membersWithProfiles.some(member => member.user_id === authUserId && member.role === "owner")) {
          const { data: inviteRows, error: inviteListError } = await supabase.rpc("list_trip_invitations_for_owner", { p_trip_id: currentTripId });
          if (inviteListError) {
            if (active) setOwnerInvitationsError(`讀取待接受邀請失敗：${inviteListError.message}`);
          } else if (active) setOwnerInvitations((inviteRows ?? []) as OwnerTripInvitation[]);
        } else {
          setOwnerInvitations([]);
        }
      })
      .catch(error => {
        if (active) setTripMembersError(`讀取旅行成員失敗：${errorMessage(error, "請稍後重新整理。")}`);
      })
      .finally(() => { if (active) setTripMembersLoading(false); });
    });
    return () => { active = false; };
  }, [authUserId, currentTripId, tripRefreshVersion]);


  // 階段1：選定雲端旅行後，一次讀取行程／記帳（含分攤）／日記。
  // 資料以 tripId 標記，切換旅行時不會把上一趟的資料誤顯示或誤寫。
  useEffect(() => {
    if (!authUserId || !currentTripId) return;
    let active = true;
    const tripId = currentTripId;
    queueMicrotask(() => {
      if (!active) return;
      setCloudPlans({ tripId, items: [], loading: true, error: "" });
      setCloudExpenses({ tripId, items: [], loading: true, error: "" });
      setCloudShares([]);
      setCloudDiaries({ tripId, items: [], loading: true, error: "" });
      const supabase = createClient();
      Promise.resolve(supabase.from("itinerary_items")
        .select("id, trip_id, title, visit_date, start_time, end_time, address, latitude, longitude, notes, created_by, sort_order")
        .eq("trip_id", tripId)
        .order("visit_date", { ascending: true })
        .order("sort_order", { ascending: true })
        .order("start_time", { ascending: true, nullsFirst: false }))
        .then(({ data, error }) => {
          if (!active) return;
          if (error) throw error;
          setCloudPlans({ tripId, items: (data ?? []) as CloudPlan[], loading: false, error: "" });
        })
        .catch(error => { if (active) setCloudPlans({ tripId, items: [], loading: false, error: friendlyCloudError(error, "讀取雲端行程失敗，請重新整理再試。") }); });
      Promise.resolve(supabase.from("expenses")
        .select("id, trip_id, title, amount_twd, category, payer_id, spent_on, notes, created_by")
        .eq("trip_id", tripId)
        .order("spent_on", { ascending: false })
        .order("created_at", { ascending: false }))
        .then(async ({ data, error }) => {
          if (error) throw error;
          const rows = (data ?? []) as CloudExpense[];
          const { data: shareRows, error: shareError } = rows.length
            ? await supabase.from("expense_shares").select("id, expense_id, user_id, share_amount_twd").in("expense_id", rows.map(row => row.id))
            : { data: [], error: null };
          if (shareError) throw shareError;
          if (!active) return;
          setCloudExpenses({ tripId, items: rows, loading: false, error: "" });
          setCloudShares((shareRows ?? []) as CloudShare[]);
        })
        .catch(error => { if (active) setCloudExpenses({ tripId, items: [], loading: false, error: friendlyCloudError(error, "讀取雲端記帳失敗，請重新整理再試。") }); });
      Promise.resolve((async () => {
        const withPhoto = await supabase.from("diary_entries")
          .select("id, trip_id, entry_date, title, content, created_by, photo_url")
          .eq("trip_id", tripId).order("entry_date", { ascending: false });
        if (withPhoto.error && /photo_url|column|42703|PGRST204/i.test(withPhoto.error.message)) {
          return supabase.from("diary_entries").select("id, trip_id, entry_date, title, content, created_by")
            .eq("trip_id", tripId).order("entry_date", { ascending: false }) as unknown as typeof withPhoto;
        }
        return withPhoto;
      })())
        .then(({ data, error }) => {
          if (!active) return;
          if (error) throw error;
          setCloudDiaries({ tripId, items: (data ?? []) as CloudDiary[], loading: false, error: "" });
        })
        .catch(error => { if (active) setCloudDiaries({ tripId, items: [], loading: false, error: friendlyCloudError(error, "讀取雲端日記失敗，請重新整理再試。") }); });
    });
    return () => { active = false; };
  }, [authUserId, currentTripId, tripRefreshVersion]);

  function openCloudModal(type: string) {
    setCloudFormError("");
    setModal(type);
  }

  async function reorderCloudPlans(ordered: CloudPlan[]) {
    if (!currentTripId) return;
    const orderMap = new Map(ordered.map((plan, i) => [plan.id, i]));
    setCloudPlans(current => current.tripId !== currentTripId ? current : {
      ...current,
      items: [...current.items].sort((a, b) => a.visit_date.localeCompare(b.visit_date)
        || ((orderMap.get(a.id) ?? a.sort_order ?? 0) - (orderMap.get(b.id) ?? b.sort_order ?? 0))),
    });
    const supabase = createClient();
    const results = await Promise.all(ordered.map((plan, i) =>
      supabase.from("itinerary_items").update({ sort_order: i }).eq("id", plan.id).eq("trip_id", currentTripId)));
    if (results.some(r => r.error)) showToast("排序先顯示在畫面上，雲端儲存失敗，請稍後再試");
    else showToast("行程順序已更新，旅伴看得到");
  }
  function reorderDemoPlans(orderedIds: number[]) {
    setPlans(current => {
      const byId = new Map(current.map(plan => [plan.id, plan]));
      const ordered = orderedIds.map(id => byId.get(id)).filter((p): p is Plan => Boolean(p));
      const rest = current.filter(plan => !orderedIds.includes(plan.id));
      return [...rest, ...ordered];
    });
    showToast("行程順序已更新（本機）");
  }

  async function submitCloudPlan(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!currentTripId || !authUserId) return;
    const d = new FormData(e.currentTarget);
    const title = String(d.get("title") || "").trim();
    const visitDate = String(d.get("visit_date") || "");
    const startTime = String(d.get("start_time") || "") || null;
    const endTime = String(d.get("end_time") || "") || null;
    const address = String(d.get("address") || "").trim();
    const notes = String(d.get("notes") || "").trim();
    if (!title || title.length > 160) { setCloudFormError("景點名稱必填，最多 160 個字。"); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) { setCloudFormError("請選擇行程日期。"); return; }
    if (startTime && endTime && endTime < startTime) { setCloudFormError("結束時間要在開始時間之後喔。"); return; }
    if (address.length > 500 || notes.length > 4000) { setCloudFormError("地址或備註太長了，請縮短一點。"); return; }
    setCloudSaving(true);
    setCloudFormError("");
    try {
      const supabase = createClient();
      const latitude = parseCoordinate(d.get("latitude"), -90, 90);
      const longitude = parseCoordinate(d.get("longitude"), -180, 180);
      const payload = { trip_id: currentTripId, title, visit_date: visitDate, start_time: startTime, end_time: endTime, address, latitude, longitude, notes };
      const query = editingPlan
        ? supabase.from("itinerary_items").update(payload).eq("id", editingPlan.id).eq("trip_id", currentTripId)
        : supabase.from("itinerary_items").insert({ ...payload, created_by: authUserId });
      const { data, error } = await query.select("id, trip_id, title, visit_date, start_time, end_time, address, latitude, longitude, notes, created_by").single();
      if (error) throw error;
      const saved = data as CloudPlan;
      setCloudPlans(current => current.tripId !== currentTripId ? current : {
        ...current,
        items: [...current.items.filter(item => item.id !== saved.id), saved]
          .sort((a, b) => a.visit_date.localeCompare(b.visit_date) || (a.start_time ?? "99").localeCompare(b.start_time ?? "99")),
      });
      setCloudPlanDate(saved.visit_date);
      setEditingPlan(null);
      setModal("");
   showToast(editingPlan ?"行程已更新到雲端" :"行程已存進雲端，旅伴也看得到");
    } catch (error) {
      setCloudFormError(friendlyCloudError(error, "儲存行程失敗，請稍後再試。"));
    } finally {
      setCloudSaving(false);
    }
  }

  async function deleteCloudPlan(plan: CloudPlan) {
    if (!currentTripId) return;
    setCloudSaving(true);
    try {
      const { error } = await createClient().from("itinerary_items").delete().eq("id", plan.id).eq("trip_id", currentTripId);
      if (error) throw error;
      setCloudPlans(current => current.tripId !== currentTripId ? current : { ...current, items: current.items.filter(item => item.id !== plan.id) });
   showToast("行程已從雲端刪除");
    } catch (error) {
      showToast(friendlyCloudError(error, "刪除行程失敗，請稍後再試。"));
    } finally {
      setCloudSaving(false);
    }
  }

  async function submitCloudExpense(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!currentTripId || !authUserId) return;
    const d = new FormData(e.currentTarget);
    const title = String(d.get("title") || "").trim();
    const amount = Number(d.get("amount"));
    const category = String(d.get("category") || "other");
    const payerId = String(d.get("payer_id") || "");
    const spentOn = String(d.get("spent_on") || "") || todayLocal();
    const notes = String(d.get("notes") || "").trim();
    const shareMemberIds = d.getAll("share_member_ids").map(value => String(value));
    if (!title || title.length > 160) { setCloudFormError("支出名稱必填，最多 160 個字。"); return; }
    if (!Number.isInteger(amount) || amount < 1 || amount > MAX_EXPENSE_TWD) { setCloudFormError(`金額請輸入 1 到 ${MAX_EXPENSE_TWD.toLocaleString()} 之間的整數。`); return; }
    if (!EXPENSE_CATEGORIES[category]) { setCloudFormError("請選擇正確的分類。"); return; }
    if (!tripMembers.some(member => member.user_id === payerId)) { setCloudFormError("付款人要是這趟旅行的成員。"); return; }
    const splitMethod = String(d.get("split_method") || "equal");
    const customAmounts = new Map<string, number>();
    if (splitMethod === "custom") {
      tripMembers.forEach(member => {
        const value = Number(d.get(`share_amount_${member.user_id}`));
        if (Number.isInteger(value) && value > 0) customAmounts.set(member.user_id, value);
      });
      const customTotal = [...customAmounts.values()].reduce((sum, v) => sum + v, 0);
      if (!customAmounts.size) { setCloudFormError("自訂分攤至少要填一位成員的金額。"); return; }
      if (customTotal !== amount) { setCloudFormError(`自訂分攤加總是 NT$ ${customTotal.toLocaleString()}，要跟支出金額 NT$ ${amount.toLocaleString()} 一樣喔。`); return; }
    }
    const validShareIds = splitMethod === "custom" ? [...customAmounts.keys()]
      : shareMemberIds.filter(id => tripMembers.some(member => member.user_id === id));
    if (!validShareIds.length) { setCloudFormError("至少勾選一位分攤成員。"); return; }
    const buildShareRows = (expenseId: string) => {
      if (splitMethod === "custom") return validShareIds.map(userId => ({ expense_id: expenseId, user_id: userId, share_amount_twd: customAmounts.get(userId)! }));
      const base = Math.floor(amount / validShareIds.length);
      const remainder = amount - base * validShareIds.length;
      return validShareIds.map((userId, index) => ({ expense_id: expenseId, user_id: userId, share_amount_twd: base + (index < remainder ? 1 : 0) }));
    };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(spentOn)) { setCloudFormError("請選擇支出日期。"); return; }
    if (notes.length > 2000) { setCloudFormError("備註太長了，請縮短一點。"); return; }
    setCloudSaving(true);
    setCloudFormError("");
    const supabase = createClient();
    let createdExpenseId: string | null = null;
    try {
      if (editingExpense) {
        // 編輯既有支出：更新支出列，再整批換掉分攤；分攤寫入失敗就還原舊資料。
        const oldShares = cloudShares.filter(share => share.expense_id === editingExpense.id);
        const { data, error } = await supabase.from("expenses")
          .update({ title, amount_twd: amount, category, payer_id: payerId, spent_on: spentOn, notes })
          .eq("id", editingExpense.id).eq("trip_id", currentTripId)
          .select("id, trip_id, title, amount_twd, category, payer_id, spent_on, notes, created_by").single();
        if (error) throw error;
        const saved = data as CloudExpense;
        const shareRows = buildShareRows(saved.id);
        const { error: deleteShareError } = await supabase.from("expense_shares").delete().eq("expense_id", saved.id);
        if (deleteShareError) throw deleteShareError;
        const { data: savedShares, error: shareError } = await supabase.from("expense_shares").insert(shareRows)
          .select("id, expense_id, user_id, share_amount_twd");
        if (shareError) {
          // 盡力還原：舊支出欄位＋舊分攤，避免留下沒有分攤的半套資料。
          await supabase.from("expenses").update({
            title: editingExpense.title, amount_twd: editingExpense.amount_twd, category: editingExpense.category,
            payer_id: editingExpense.payer_id, spent_on: editingExpense.spent_on, notes: editingExpense.notes,
          }).eq("id", editingExpense.id).eq("trip_id", currentTripId);
          if (oldShares.length) {
            await supabase.from("expense_shares").insert(oldShares.map(share => ({
              expense_id: share.expense_id, user_id: share.user_id, share_amount_twd: share.share_amount_twd,
            })));
          }
          throw shareError;
        }
        setCloudExpenses(current => current.tripId !== currentTripId ? current
          : { ...current, items: current.items.map(item => item.id === saved.id ? saved : item) });
        setCloudShares(current => [...current.filter(share => share.expense_id !== saved.id), ...((savedShares ?? []) as CloudShare[])]);
        setEditingExpense(null);
        setModal("");
    showToast("支出已更新，分帳結算重新算好了");
        return;
      }
      const { data, error } = await supabase.from("expenses").insert({
        trip_id: currentTripId, title, amount_twd: amount, category,
        payer_id: payerId, spent_on: spentOn, notes, split_method: splitMethod === "custom" ? "custom" : "equal", created_by: authUserId,
      }).select("id, trip_id, title, amount_twd, category, payer_id, spent_on, notes, created_by").single();
      if (error) throw error;
      const saved = data as CloudExpense;
      createdExpenseId = saved.id;
      const shareRows = buildShareRows(saved.id);
      const { data: savedShares, error: shareError } = await supabase.from("expense_shares").insert(shareRows)
        .select("id, expense_id, user_id, share_amount_twd");
      if (shareError) throw shareError;
      setCloudExpenses(current => current.tripId !== currentTripId ? current : { ...current, items: [saved, ...current.items] });
      setCloudShares(current => [...current, ...((savedShares ?? []) as CloudShare[])]);
      setModal("");
   showToast("支出已存進雲端，分帳自動算好了");
    } catch (error) {
      // 分攤寫入失敗時把剛建立的支出刪掉，避免留下沒有分攤的半套資料。
      if (createdExpenseId) {
        await supabase.from("expenses").delete().eq("id", createdExpenseId).eq("trip_id", currentTripId);
      }
      setCloudFormError(friendlyCloudError(error, "儲存支出失敗，請稍後再試。"));
    } finally {
      setCloudSaving(false);
    }
  }

  async function deleteCloudExpense(expense: CloudExpense) {
    if (!currentTripId) return;
    setCloudSaving(true);
    try {
      const { error } = await createClient().from("expenses").delete().eq("id", expense.id).eq("trip_id", currentTripId);
      if (error) throw error;
      setCloudExpenses(current => current.tripId !== currentTripId ? current : { ...current, items: current.items.filter(item => item.id !== expense.id) });
      setCloudShares(current => current.filter(share => share.expense_id !== expense.id));
   showToast("支出已從雲端刪除");
    } catch (error) {
      showToast(friendlyCloudError(error, "刪除支出失敗，請稍後再試。"));
    } finally {
      setCloudSaving(false);
    }
  }

  async function submitCloudDiary(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!currentTripId || !authUserId) return;
    const d = new FormData(e.currentTarget);
    const title = String(d.get("title") || "").trim();
    const entryDate = String(d.get("entry_date") || "");
    const content = String(d.get("content") || "").trim();
    if (!title || title.length > 160) { setCloudFormError("日記標題必填，最多 160 個字。"); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) { setCloudFormError("請選擇日記日期。"); return; }
    if (content.length > 12000) { setCloudFormError("日記內容太長了（上限 12000 字）。"); return; }
    setCloudSaving(true);
    setCloudFormError("");
    try {
      const supabase = createClient();
      let photoUrl: string | null = editingDiary?.photo_url ?? null;
      const photoFile = d.get("diary_photo") as File | null;
      if (photoFile && photoFile.size > 0) {
        const bad = validateUploadImage(photoFile);
        if (bad) { setCloudFormError(bad); return; }
        const blob = await downscaleImage(photoFile, 1920);
        const path = `${authUserId}/diary-${crypto.randomUUID()}.${uploadExt(photoFile, blob)}`;
        const { error: uploadError } = await supabase.storage.from("post-images")
          .upload(path, blob, { contentType: blob.type || photoFile.type, upsert: false });
        if (uploadError) throw uploadError;
        photoUrl = supabase.storage.from("post-images").getPublicUrl(path).data.publicUrl;
      }
      const payload = { trip_id: currentTripId, entry_date: entryDate, title, content, photo_url: photoUrl };
      let query = editingDiary
        ? supabase.from("diary_entries").update(payload).eq("id", editingDiary.id).eq("trip_id", currentTripId)
        : supabase.from("diary_entries").insert({ ...payload, created_by: authUserId });
      let { data, error } = await query.select("id, trip_id, entry_date, title, content, created_by, photo_url").single();
      if (error && /photo_url|column|42703|PGRST204/i.test(errorMessage(error, ""))) {
        const legacy = { trip_id: currentTripId, entry_date: entryDate, title, content };
        query = editingDiary
          ? supabase.from("diary_entries").update(legacy).eq("id", editingDiary.id).eq("trip_id", currentTripId)
          : supabase.from("diary_entries").insert({ ...legacy, created_by: authUserId });
        ({ data, error } = await query.select("id, trip_id, entry_date, title, content, created_by").single() as typeof query extends never ? never : { data: typeof data; error: typeof error });
        if (!error && photoUrl) showToast("日記已儲存；執行合併 SQL 後照片會顯示");
      }
      if (error) throw error;
      const saved = data as CloudDiary;
      setCloudDiaries(current => current.tripId !== currentTripId ? current : {
        ...current,
        items: [...current.items.filter(item => item.id !== saved.id), saved]
          .sort((a, b) => b.entry_date.localeCompare(a.entry_date)),
      });
      setEditingDiary(null);
      setModal("");
   showToast(editingDiary ?"日記已更新到雲端" :"日記已存進雲端手帳");
    } catch (error) {
      setCloudFormError(friendlyCloudError(error, "儲存日記失敗，請稍後再試。"));
    } finally {
      setCloudSaving(false);
    }
  }

  async function deleteCloudDiary(diary: CloudDiary) {
    if (!currentTripId) return;
    setCloudSaving(true);
    try {
      const { error } = await createClient().from("diary_entries").delete().eq("id", diary.id).eq("trip_id", currentTripId);
      if (error) throw error;
      setCloudDiaries(current => current.tripId !== currentTripId ? current : { ...current, items: current.items.filter(item => item.id !== diary.id) });
   showToast("日記已從雲端刪除");
    } catch (error) {
      showToast(friendlyCloudError(error, "刪除日記失敗，請稍後再試。"));
    } finally {
      setCloudSaving(false);
    }
  }

  async function submitInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setInviteError("");
    if (!currentTripId || !isTripOwner) {
      setInviteError("只有這趟旅行的管理者可以邀請旅伴。");
      return;
    }
    const normalizedEmail = inviteEmail.trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setInviteError("請輸入正確的電子郵件格式。");
      return;
    }
    setInviteSaving(true);
    try {
      const { data, error } = await createClient().rpc("create_trip_invitation", {
        p_trip_id: currentTripId,
        p_invitee_email: normalizedEmail,
      });
      if (error) throw error;
      const invitation = (data as OwnerTripInvitation[] | null)?.[0];
      if (!invitation) throw new Error("邀請沒有成功建立，請再試一次。");
      setOwnerInvitations(current => [invitation, ...current.filter(item => item.invitation_id !== invitation.invitation_id)]);
      setLastInvitedEmail(invitation.invitee_email);
      setInviteEmail("");
   showToast(`已向 ${invitation.invitee_email} 發出待接受邀請 `);
    } catch (error) {
      setInviteError(errorMessage(error, "邀請失敗，請稍後再試。"));
    } finally {
      setInviteSaving(false);
    }
  }

  async function acceptTripInvitation(invitationId: string) {
    if (invitationActionId) return;
    setInvitationActionId(invitationId);
    try {
      const { data, error } = await createClient().rpc("accept_trip_invitation_by_id", { p_invitation_id: invitationId });
      if (error) throw error;
      if (!data) throw new Error("邀請沒有完成，請重新整理後再試。");
      setMyInvitations(current => current.filter(invitation => invitation.invitation_id !== invitationId));
      setSelectedTripId(String(data));
      setTripRefreshVersion(version => version + 1);
      setNotificationsOpen(false);
   showToast("已加入旅行！正在帶你進旅行空間");
      router.push(`/trip/${data}`);
    } catch (error) {
      showToast(errorMessage(error, "接受邀請失敗，請稍後再試。"));
    } finally {
      setInvitationActionId(null);
    }
  }

  async function declineTripInvitation(invitationId: string) {
    if (invitationActionId) return;
    setInvitationActionId(invitationId);
    try {
      const { error } = await createClient().rpc("decline_trip_invitation_by_id", { p_invitation_id: invitationId });
      if (error) throw error;
      setMyInvitations(current => current.filter(invitation => invitation.invitation_id !== invitationId));
   showToast("已婉拒這份旅行邀請");
    } catch (error) {
      showToast(errorMessage(error, "婉拒邀請失敗，請稍後再試（可能尚未執行最新 migration）。"));
    } finally {
      setInvitationActionId(null);
    }
  }

  async function cancelInvitation(invitationId: string) {
    if (invitationActionId) return;
    setInvitationActionId(invitationId);
    try {
      const { data, error } = await createClient().rpc("cancel_trip_invitation", { p_invitation_id: invitationId });
      if (error) throw error;
      if (!data) throw new Error("這份邀請已經不能取消了（可能已被接受或取消）。");
      setOwnerInvitations(current => current.filter(item => item.invitation_id !== invitationId));
      showToast("邀請已取消，輸錯的信箱不會再收到這趟旅行");
    } catch (error) {
      showToast(friendlyCloudError(error, "取消邀請失敗，請先執行合併 SQL 再試。"));
    } finally { setInvitationActionId(null); }
  }

  async function copyInviteMessage(tripName: string, email: string) {
    const url = typeof window !== "undefined" ? window.location.origin : "https://hope-trip.vercel.app";
  const text = `嗨！我邀請你一起加入好碰遊的旅行「${tripName}」\n請打開 ${url}，用 ${email ||"我邀請你的那個 Email"} 註冊或登入，然後點右上角小鈴鐺通知，按「接受邀請」就可以一起規劃行程、記帳、聊天和看相簿了！`;
    try {
      await navigator.clipboard.writeText(text);
   showToast("邀請訊息已複製，貼給朋友吧");
    } catch {
      showToast("複製失敗，請手動把網站網址傳給朋友");
    }
  }

  async function uploadAvatar(file: File) {
    const problem = validateUploadImage(file);
    if (problem) { showToast(problem); return; }
    if (!authUserId) {
      try {
        const dataUrl = await blobToDataUrl(await downscaleImage(file, 512, true));
        setAvatar(dataUrl);
    showToast("頭像換好了（Demo 只存在這台裝置）");
      } catch { showToast("頭像讀取失敗，請換一張圖片再試。"); }
      return;
    }
    setAvatarSaving(true);
    try {
      const url = await uploadPublicImage("avatars", authUserId, file, 512);
      const { error } = await createClient().from("profiles").update({ avatar_url: url }).eq("id", authUserId);
      if (error) throw error;
      setAvatarUrl(url);
      setTripMembers(current => current.map(m => m.user_id === authUserId ? { ...m, avatar_url: url } : m));
   showToast("頭像換好了，旅伴都看得到");
    } catch (error) {
      showToast(friendlyCloudError(error, "頭像上傳失敗，請稍後再試。"));
    } finally { setAvatarSaving(false); }
  }
  async function removeAvatar() {
  if (!authUserId) { setAvatar(""); showToast("頭像已移除"); return; }
    setAvatarSaving(true);
    try {
      const { error } = await createClient().from("profiles").update({ avatar_url: null }).eq("id", authUserId);
      if (error) throw error;
      setAvatarUrl(null);
      setTripMembers(current => current.map(m => m.user_id === authUserId ? { ...m, avatar_url: null } : m));
   showToast("頭像已移除");
    } catch (error) {
      showToast(friendlyCloudError(error, "移除頭像失敗，請稍後再試。"));
    } finally { setAvatarSaving(false); }
  }

  // 改暱稱：登入時寫 profiles.display_name（RLS 只准改自己），
  // 頂欄／聊天／成員／社群同步更新；Demo 只存這台裝置。
  async function saveDisplayName(rawName: string) {
    const name = rawName.trim();
    if (!name || name.length > 60) { showToast("暱稱請輸入 1 到 60 個字，不能只輸入空白。"); return; }
    if (!authUserId) {
      setProfileDisplayName(name);
      try { localStorage.setItem("hope-trip-display-name", name); } catch { /* 忽略 */ }
   showToast("暱稱換好了（Demo 只存在這台裝置）");
      return;
    }
    setNameSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("profiles").update({ display_name: name }).eq("id", authUserId);
      if (error) throw error;
      // 同步 Auth metadata，之後登入顯示才不會被舊暱稱蓋掉（失敗不擋已存好的 profiles）。
      await supabase.auth.updateUser({ data: { display_name: name } }).catch(() => undefined);
      setProfileDisplayName(name);
      setTripMembers(current => current.map(m => m.user_id === authUserId ? { ...m, display_name: name } : m));
      setCloudPosts(current => ({ ...current, items: current.items.map(post => post.author_id === authUserId ? { ...post, author_name: name } : post) }));
   showToast("暱稱換好了，旅伴都看得到");
    } catch (error) {
      showToast(friendlyCloudError(error, "改暱稱失敗，請稍後再試。"));
    } finally { setNameSaving(false); }
  }

  async function saveBio(rawBio: string) {
    const bio = rawBio.trim().slice(0, 200);
    if (!authUserId) {
      setProfileBio(bio);
      try { localStorage.setItem("hope-trip-bio", bio); } catch { /* 忽略 */ }
      showToast("自我介紹換好了（Demo 只存在這台裝置）");
      return;
    }
    setBioSaving(true);
    try {
      const { error } = await createClient().from("profiles").update({ bio }).eq("id", authUserId);
      if (error) throw error;
      setProfileBio(bio);
      showToast("自我介紹換好了");
    } catch (error) {
      showToast(friendlyCloudError(error, "儲存自我介紹失敗，請先執行合併 SQL 再試。"));
    } finally { setBioSaving(false); }
  }

  // 退出旅行（一般成員）／移除成員（管理者）：RLS 只准刪自己的成員列，
  // 或管理者刪非管理者成員；管理者自己要結束旅行請用刪除旅行。
  async function leaveTrip() {
    if (!currentTripId || !authUserId || isTripOwner) return;
    setMemberSaving(true);
    try {
      const { error } = await createClient().from("trip_members").delete()
        .eq("trip_id", currentTripId).eq("user_id", authUserId);
      if (error) throw error;
      setCloudTrips(current => current.filter(trip => String(trip.id) !== currentTripId));
      setTripMembers([]); setTripMembersTripId(null); setSelectedTripId(null);
   showToast("已退出這趟旅行，之後想回來請管理者再邀請你");
      router.push("/trips");
    } catch (error) {
      showToast(friendlyCloudError(error, "退出旅行失敗，請稍後再試。"));
    } finally { setMemberSaving(false); }
  }
  async function removeMember(member: TripMember) {
    if (!currentTripId || !isTripOwner || member.role === "owner" || member.user_id === authUserId) return;
    setMemberSaving(true);
    try {
      const { error } = await createClient().from("trip_members").delete()
        .eq("trip_id", currentTripId).eq("user_id", member.user_id);
      if (error) throw error;
      setTripMembers(current => current.filter(m => m.user_id !== member.user_id));
      setCloudTrips(current => current.map(trip => String(trip.id) === currentTripId
        ? { ...trip, people: Math.max(1, trip.people - 1) } : trip));
      showToast(`已把 ${member.display_name || "旅伴"} 移出這趟旅行。`);
    } catch (error) {
      showToast(friendlyCloudError(error, "移除成員失敗，請稍後再試。"));
    } finally { setMemberSaving(false); }
  }

  // 刪自己社群貼文：RLS 只准作者刪自己的，別人貼文不會出現刪除入口。
  async function deleteCloudPost(post: CloudPost) {
    if (!authUserId || post.author_id !== authUserId) return;
    setDeletingPost(true);
    try {
      const { error } = await createClient().from("public_posts").delete()
        .eq("id", post.id).eq("author_id", authUserId);
      if (error) throw error;
      setCloudPosts(current => ({ ...current, items: current.items.filter(item => item.id !== post.id) }));
      setFavoritePostIds(current => current.filter(id => id !== post.id));
   showToast("貼文已刪除");
    } catch (error) {
      showToast(friendlyCloudError(error, "刪除貼文失敗，請稍後再試。"));
    } finally { setDeletingPost(false); }
  }

  // 旅行設置／刪除：範例模板不可改不可刪；雲端旅行只有管理者可以，本機副本自己可以。
  function canManageTrip(trip: Trip) {
    if (isTemplateTrip(trip)) return false;
    if (trip.source !== "supabase") return true;
    return ownerTripIds.includes(String(trip.id)) || (String(trip.id) === currentTripId && isTripOwner);
  }
  function openTripSettings(trip: Trip) {
    if (!canManageTrip(trip)) return;
    setSettingsTrip(trip); setStyleError(""); setModal("trip-settings");
  }
  function openDeleteTrip(trip: Trip) {
    if (!canManageTrip(trip)) return;
    setDeleteTarget(trip); setDeleteError(""); setModal("trip-delete");
  }

  async function submitTripSettings(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trip = settingsTrip;
    if (!trip) return;
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name") || "").trim();
    const destination = String(data.get("destination") || "").trim();
    const description = String(data.get("description") || "").trim();
    const start = String(data.get("start_date") || "");
    const end = String(data.get("end_date") || "");
    const icon = String(data.get("icon") || "🧳").trim() || "🧳";
    const coverStyle = String(data.get("cover_style") || "gradient:mint");
    const coverFile = data.get("cover_file");
    const hasCoverFile = coverFile instanceof File && coverFile.size > 0;
    if (!name) { setStyleError("請先替旅行取個名字。"); return; }
    if (start && end && end < start) { setStyleError("結束日期要在開始日期之後喔。"); return; }
    if (hasCoverFile) {
      const problem = validateUploadImage(coverFile);
      if (problem) { setStyleError(problem); return; }
    }
    const dates = start || end ? [dateLabel(start), dateLabel(end)].filter(Boolean).join(" — ") : "日期待補";
    const updated: Trip = {
      ...trip, name, place: destination || "目的地待補", description: description || "一起出發，慢慢收集旅途回憶。",
      start, end, dates, emoji: icon, cover: coverStyle,
    };
    if (trip.source === "supabase") {
      setStyleSaving(true); setStyleError("");
      try {
        let coverUrl: string | null = coverStyle === "custom:upload" ? (trip.coverUrl ?? null) : null;
        if (coverStyle === "custom:upload" && hasCoverFile) {
          coverUrl = await uploadPublicImage("trip-covers", String(trip.id), coverFile, 1600);
        }
        const { data: rows, error } = await createClient().from("trips")
          .update({
            name, destination, description,
            start_date: start || null, end_date: end || null,
            icon, cover_style: coverStyle, cover_url: coverUrl,
          })
          .eq("id", String(trip.id)).select("id");
        if (error) throw error;
        if (!rows?.length) throw new Error("只有這趟旅行的管理者可以修改旅行設置。");
        setCloudTrips(current => current.map(item => item.id === trip.id
          ? { ...updated, coverUrl: coverUrl ?? undefined } : item));
    setModal(""); setSettingsTrip(null); showToast("旅行設置已儲存");
      } catch (error) {
        setStyleError(friendlyCloudError(error, errorMessage(error, "儲存失敗，請稍後再試。")));
      } finally { setStyleSaving(false); }
    } else {
      let coverUrl: string | undefined = coverStyle === "custom:upload" ? trip.coverUrl : undefined;
      if (coverStyle === "custom:upload" && hasCoverFile) {
        try { coverUrl = await blobToDataUrl(await downscaleImage(coverFile, 1200, true)); }
        catch { setStyleError("背景圖讀取失敗，請換一張圖片再試。"); return; }
      }
      setTrips(current => current.map(item => item.id === trip.id ? { ...updated, coverUrl } : item));
   setModal(""); setSettingsTrip(null); showToast("旅行設置已儲存");
    }
  }

  async function deleteTrip() {
    const trip = deleteTarget;
    if (!trip || deleteSaving) return;
    if (trip.source !== "supabase") {
      // 本機副本：連同它自己的行程一起移除（範例模板進不來這裡）
      setTrips(current => current.filter(item => item.id !== trip.id));
      setPlans(current => current.filter(plan => (plan.tripId ?? 1) !== Number(trip.id)));
      if (demoTripId === Number(trip.id)) setDemoTripId(1);
      setModal(""); setDeleteTarget(null);
   showToast(`「${trip.name}」已刪除 `);
      if (section === "trip") router.push("/trips");
      return;
    }
    setDeleteSaving(true); setDeleteError("");
    const tripId = String(trip.id);
    const supabase = createClient();
    try {
      // 先盡力清 Storage 檔案（刪掉旅行後就沒有權限清了）：
      // 相簿／聊天附件路徑在 photos／messages 表，背景圖在 trip-covers/<tripId>/。
      // 清不掉不擋刪除旅行本身。
      try {
        const [{ data: photoRows }, { data: messageRows }, { data: coverFiles }] = await Promise.all([
          supabase.from("photos").select("storage_path").eq("trip_id", tripId),
          supabase.from("messages").select("attachment_path, attachment_paths").eq("trip_id", tripId),
          supabase.storage.from("trip-covers").list(tripId),
        ]);
        const photoPaths = ((photoRows ?? []) as Array<{ storage_path: string }>).map(row => row.storage_path).filter(Boolean);
        const chatPaths = [...new Set(((messageRows ?? []) as Array<{ attachment_path: string | null; attachment_paths?: string[] | null }>)
          .flatMap(row => row.attachment_paths?.length ? row.attachment_paths : row.attachment_path ? [row.attachment_path] : []))];
        const coverPaths = ((coverFiles ?? []) as Array<{ name: string }>).map(file => `${tripId}/${file.name}`);
        await Promise.all([
          photoPaths.length ? supabase.storage.from("trip-photos").remove(photoPaths) : Promise.resolve(),
          chatPaths.length ? supabase.storage.from("trip-chat").remove(chatPaths) : Promise.resolve(),
          coverPaths.length ? supabase.storage.from("trip-covers").remove(coverPaths) : Promise.resolve(),
        ]);
      } catch { /* 盡力清，失敗不擋刪除 */ }
      // trips 一刪，成員／邀請／行程／記帳／日記／聊天／相簿紀錄都由外鍵 cascade 一起刪。
      const { data: rows, error } = await supabase.from("trips").delete().eq("id", tripId).select("id");
      if (error) throw error;
      if (!rows?.length) throw new Error("只有這趟旅行的管理者可以刪除旅行。");
      setCloudTrips(current => current.filter(item => String(item.id) !== tripId));
      setOwnerTripIds(current => current.filter(id => id !== tripId));
      if (selectedTripId === tripId) setSelectedTripId(null);
      setModal(""); setDeleteTarget(null);
   showToast(`「${trip.name}」已刪除 `);
      if (section === "trip") router.push("/trips");
    } catch (error) {
      setDeleteError(friendlyCloudError(error, errorMessage(error, "刪除失敗，請稍後再試。")));
    } finally { setDeleteSaving(false); }
  }

  function openTripCreator() {
    setTripError("");
    if (!authReady) {
   showToast("正在確認登入狀態，請稍候一下");
      return;
    }
    if (!authUserId) {
      router.push("/login");
      return;
    }
    setModal("trip");
  }

  async function submitTrip(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTripError("");
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name") || "").trim();
    const destination = String(data.get("destination") || "").trim();
    const description = String(data.get("description") || "").trim();
    const icon = String(data.get("icon") || "🧳").trim() || "🧳";
    const coverStyle = String(data.get("cover_style") || "gradient:mint");
    const start = String(data.get("start_date") || "") || null;
    const end = String(data.get("end_date") || "") || null;
    const coverFile = data.get("cover_file");
    const hasCoverFile = coverStyle === "custom:upload" && coverFile instanceof File && coverFile.size > 0;
    if (hasCoverFile) {
      const problem = validateUploadImage(coverFile as File);
      if (problem) { setTripError(problem); return; }
    }

    if (!name) {
      setTripError("請先替旅行取個名字。 ");
      return;
    }
    if (start && end && end < start) {
      setTripError("結束日期要在開始日期之後喔。");
      return;
    }

    setTripSaving(true);
    try {
      const response = await fetch("/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, destination, description, start_date: start, end_date: end, icon, cover_style: coverStyle }),
      });
      const result = await response.json() as { trip?: {
        id: string; name: string; destination: string; description: string;
        start_date: string | null; end_date: string | null;
        trip_members: Array<{ count: number }>;
      }; error?: string };
      if (response.status === 401) {
        setModal("");
        router.push("/login");
        return;
      }
      if (!response.ok || !result.trip) {
        throw new Error(result.error || "建立旅行失敗，請稍後再試。");
      }

      const row = result.trip;
      let uploadedCoverUrl: string | undefined;
      if (hasCoverFile) {
        try {
          uploadedCoverUrl = await uploadPublicImage("trip-covers", row.id, coverFile as File, 1600);
          const { error: coverError } = await createClient().from("trips")
            .update({ cover_url: uploadedCoverUrl }).eq("id", row.id);
          if (coverError) throw coverError;
        } catch {
          uploadedCoverUrl = undefined;
     showToast("旅行建立好了，但背景圖上傳失敗，可到「 旅行設置」再試一次");
        }
      }
      const dateLabel = (value: string | null) => value ? value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$1/$2/$3") : "";
      setCloudTrips(current => [{
        id: row.id,
        name: row.name,
        place: row.destination || "目的地待補",
        dates: start || end ? [dateLabel(row.start_date), dateLabel(row.end_date)].filter(Boolean).join(" — ") : "日期待補",
        start: row.start_date ?? "",
        end: row.end_date ?? "",
        people: row.trip_members?.[0]?.count ?? 1,
        tone: "mint",
        emoji: icon,
        cover: coverStyle,
        coverUrl: uploadedCoverUrl,
        description: row.description || "一起出發，慢慢收集旅途回憶。",
        source: "supabase",
      }, ...current.filter(trip => trip.id !== row.id)]);
      setModal("");
   showToast("旅行已建立並存進雲端，出發吧");
    } catch (error) {
      setTripError(`建立失敗：${errorMessage(error, "未知錯誤，請稍後再試。")}`);
    } finally {
      setTripSaving(false);
    }
  }
  function submitExpense(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget); const amount = Math.round(Number(d.get("amount")));
    const title = String(d.get("title") || "").trim();
    if (!title || amount <= 0) return;
    if (editingDemoExpense) {
      setExpenses(expenses.map(item => item.id === editingDemoExpense.id
        ? { ...item, title, amount, category: String(d.get("category")), payer: String(d.get("payer")) } : item));
   setEditingDemoExpense(null); setModal(""); showToast("支出已更新");
      return;
    }
  setExpenses([{ id: Date.now(), title, amount, category: String(d.get("category")), payer: String(d.get("payer")), date:"今天" }, ...expenses]); setModal(""); showToast("支出新增完成");
  }
  function deleteDemoExpense(id: number) {
    setExpenses(expenses.filter(item => item.id !== id));
  showToast("支出已刪除");
  }
  async function submitDiary(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget); const titleText = String(d.get("title") || "").trim(); const body = String(d.get("body") || "").trim();
    if (!titleText || !body) return;
    const file = d.get("diary_photo") as File | null;
    let photo: string | undefined;
    if (file && file.size > 0 && !validateUploadImage(file)) {
      photo = await downscaleImage(file, 1600).then(blobToDataUrl).catch(() => undefined);
    }
    setDiaries(current => [{ id: Date.now(), title: titleText, day: `Day ${current.length + 1}・今天`, body, photo }, ...current]);
    setModal(""); showToast("日記已收進旅行手帳");
  }
  function submitPlan(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget); const name = String(d.get("name") || "").trim();
    if (!name) return;
    setPlans([...plans, { id: Date.now(), tripId: demoTripId, day: activeDay, time: String(d.get("time") || "10:00"), name, place: String(d.get("place") || "京都"), note: String(d.get("note") || ""), emoji: "📍", latitude: parseCoordinate(d.get("latitude"), -90, 90), longitude: parseCoordinate(d.get("longitude"), -180, 180) }]);
  setModal(""); showToast(`已加入 Day ${activeDay} 行程 `);
  }
  async function submitPost(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget); const place = String(d.get("place") || "").trim(); const description = String(d.get("description") || "").trim();
    if (!place || !description) return;
    const files = (d.getAll("post_images") as File[]).filter(file => file.size > 0 && !validateUploadImage(file)).slice(0, 6);
    const images = await Promise.all(files.map(file => downscaleImage(file, 1920).then(blobToDataUrl).catch(() => "")));
    const categories = normalizeCategories(d.getAll("categories").map(String), null);
    if (!d.getAll("categories").length) { showToast("請至少選一個分類（可複選）"); return; }
    const address = String(d.get("address") || "").trim();
    const region = String(d.get("region") || "") || regionOf(address);
    const newImages = images.filter(Boolean);
    if (editingDemoPost) {
      setPosts(current => current.map(p => p.id === editingDemoPost.id ? { ...p, place, description,
        category: categories[0], categories, address, region,
        latitude: parseCoordinate(d.get("latitude"), -90, 90), longitude: parseCoordinate(d.get("longitude"), -180, 180),
        images: newImages.length ? newImages : p.images } : p));
      setEditingDemoPost(null); setModal(""); showToast("貼文已更新"); return;
    }
    setPosts([{ id: Date.now(), place, author: "你", description, emoji: "📍", liked: false, rating: "新分享",
      category: categories[0], categories, address, region,
      latitude: parseCoordinate(d.get("latitude"), -90, 90), longitude: parseCoordinate(d.get("longitude"), -180, 180),
      images: newImages }, ...posts]);
    setModal(""); showToast("景點分享已發布");
  }
  function sendMessage(e: FormEvent<HTMLFormElement>, replyTo?: number) { e.preventDefault(); if (!chatText.trim()) return; setMessages([...messages, { id: Date.now(), author: "你", text: chatText.trim(), time: new Date().toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" }), mine: true, kind: "text", replyTo }]); setChatText(""); }
  function demoChatTime() { return new Date().toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" }); }
  function sendDemoChatFile(file: File, kind: "image" | "audio", audioSeconds?: number, replyTo?: number) {
    if (kind === "audio") {
      const url = URL.createObjectURL(file);
      setMessages(current => [...current, { id: Date.now(), author: "你", text: "", time: demoChatTime(), mine: true, kind, audio: url, audioSeconds, replyTo }]);
      return;
    }
    downscaleImage(file, 1920).then(blobToDataUrl).then(src => {
      setMessages(current => [...current, { id: Date.now(), author: "你", text: chatText.trim(), time: demoChatTime(), mine: true, kind, image: src, replyTo }]);
      setChatText("");
    }).catch(() => showToast("相片讀取失敗，請換一張再試"));
  }
  function sendDemoChatImages(files: File[], replyTo?: number) {
    const caption = chatText.trim();
    Promise.all(files.map(file => downscaleImage(file, 1920).then(blobToDataUrl).catch(() => null))).then(images => {
      const valid = images.filter((src): src is string => Boolean(src));
   if (!valid.length) { showToast("相片讀取失敗，請換一張再試"); return; }
      const totalChars = valid.reduce((sum, src) => sum + src.length, 0);
      setMessages(current => [...current, { id: Date.now(), author: "你", text: caption, time: demoChatTime(), mine: true, kind: "image", image: valid[0], images: valid, replyTo }]);
      setChatText("");
   if (totalChars > 3_500_000) showToast("這組相片比較大，本機容量可能存不下，重新整理後可能消失");
    });
  }
  function locationErrorText(error: GeolocationPositionError) {
  if (!window.isSecureContext) return"定位需要 HTTPS 安全連線，請用正式網址開啟";
  if (error.code === error.PERMISSION_DENIED) return"你沒有允許定位，位置沒有送出。可以到瀏覽器網站設定開啟定位";
  if (error.code === error.TIMEOUT) return"定位逾時了，訊號可能不好，請到空曠處再試";
  return"目前抓不到位置，請確認裝置定位已開啟";
  }
  function sendDemoLocation(replyTo?: number) {
  if (!("geolocation" in navigator)) { showToast("這台裝置不支援定位"); return; }
    navigator.geolocation.getCurrentPosition(pos => {
   setMessages(current => [...current, { id: Date.now(), author:"你", text:" 目前位置", time: demoChatTime(), mine: true, kind:"location", latitude: pos.coords.latitude, longitude: pos.coords.longitude, replyTo }]);
    }, error => showToast(locationErrorText(error)), { timeout: 15000, maximumAge: 60000, enableHighAccuracy: false });
  }
  function toggleDemoReaction(id: number, emoji: string) {
    setMessages(current => current.map(m => m.id !== id ? m : {
      ...m, reactions: (m.reactions ?? []).includes(emoji)
        ? (m.reactions ?? []).filter(item => item !== emoji)
        : [...(m.reactions ?? []), emoji],
    }));
  }
  function deleteDemoMessage(id: number) {
    setMessages(current => current.filter(m => m.id !== id));
  showToast("訊息已刪除");
  }
  function editDemoMessage(id: number, content: string) {
    const text = content.trim(); if (!text) return;
    setMessages(current => current.map(m => m.id === id ? { ...m, text, edited: true } : m));
  showToast("訊息已更新");
  }
  async function submitAuth(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supabaseConfigured) {
      setAuthError(SUPABASE_NOT_CONFIGURED);
      return;
    }
    setAuthError("");
    setAuthMessage("");
    setAuthLoading(true);
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") || "").trim();
    const password = String(form.get("password") || "");
    const displayName = String(form.get("display_name") || "").trim();
    if (section === "register" && (!displayName || displayName.length > 60)) {
      setAuthError("暱稱必填，請輸入 1 到 60 個字，且不能只輸入空白。 ");
      setAuthLoading(false);
      return;
    }
    setAuthEmail(email);
    try {
      const supabase = createClient();
      if (section === "forgot-password") {
        // 不洩漏帳號是否存在：不管信箱有沒有註冊，都顯示同一句話。
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
        });
        if (error && !/rate limit|too many/i.test(error.message)) {
          // 其他錯誤也用同一句中性訊息，避免用錯誤差異猜帳號是否存在。
          console.warn("resetPasswordForEmail failed");
        } else if (error) {
          throw error;
        }
        setAuthMessage("若這個信箱有註冊帳號，重設密碼信已寄出。請查看收件匣和垃圾郵件，點信裡的連結設定新密碼。");
      } else if (section === "reset-password") {
        const confirm = String(form.get("password_confirm") || "");
        if (password.length < 8) { setAuthError("密碼太短了，請至少輸入 8 個字元。"); return; }
        if (password !== confirm) { setAuthError("兩次輸入的新密碼不一樣，請再確認一次。"); return; }
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session) {
          setAuthError("重設連結已失效或還沒完成驗證，請重新寄一封重設密碼信。");
          return;
        }
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
    showToast("新密碼設定好了，歡迎回來");
        router.push("/");
        router.refresh();
      } else if (section === "register") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: displayName },
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (error) throw error;
        if (data.session) {
          router.push("/");
          router.refresh();
        } else {
          setAuthMessage("註冊資料已送出！請查看電子郵件並點選確認連結完成驗證。驗證完成後就能登入。");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.push("/");
        router.refresh();
      }
    } catch (error) {
      setAuthError(friendlyAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  }
  async function signInWithGoogle() {
    if (!supabaseConfigured) { setAuthError(SUPABASE_NOT_CONFIGURED); return; }
    setAuthError(""); setAuthLoading(true);
    try {
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) throw error;
    } catch {
      setAuthError("Google 登入還沒開通：請先到 Supabase 後台 Authentication → Providers 開啟 Google 並填入 Google 的 Client ID／Secret，再試一次。");
      setAuthLoading(false);
    }
  }
  async function resendConfirmation() {
    const email = authEmail.trim();
    setAuthError("");
    setAuthMessage("");
    if (!email) {
      setAuthError("請先輸入註冊時使用的電子郵件。");
      return;
    }
    setAuthLoading(true);
    try {
      const { error } = await createClient().auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) throw error;
      setAuthMessage("若這個信箱有尚未驗證的帳號，新的確認信已寄出。請查看收件匣和垃圾郵件；若帳號已驗證，請改用登入。");
    } catch (error) {
      setAuthError(friendlyAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  }
  async function signOut() {
    if (!supabaseConfigured) {
      router.push("/login");
      return;
    }
    try {
      const { error } = await createClient().auth.signOut();
      if (error) throw error;
      router.push("/login");
      router.refresh();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "登出失敗，請再試一次。");
    }
  }
  function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    // Demo 相簿把照片以 data URL 存在 localStorage，必須限制型別與大小，
    // 否則大圖會塞爆瀏覽器配額，任意檔案也不該被當圖片讀進來。
    const selected = Array.from(files).slice(0, 6);
    const accepted = selected.filter(file => !validateUploadImage(file));
    if (!accepted.length) {
   showToast("請選擇 15MB 以內的 JPG、PNG、WebP 或 GIF 照片，會自動幫你壓縮");
      return;
    }
    if (accepted.length < selected.length) {
   showToast("有些照片格式或大小不符，已略過，只加入符合的照片");
    }
    const tripKey = activeTrip.source === "supabase" ? `cloud:${activeTrip.id}` : `demo:${activeTrip.id}`;
    const readers = accepted.map(async file => {
      try {
        const src = await blobToDataUrl(await downscaleImage(file, 1600));
        return { src, uploadedAt: new Date(file.lastModified || Date.now()).toISOString() };
      } catch { return null; }
    });
    Promise.all(readers).then(images => {
      const valid = images.filter((image): image is { src: string; uploadedAt: string } => Boolean(image));
      if (!valid.length) {
    showToast("照片讀取失敗，請換一張再試");
        return;
      }
      setSavedPhotos(current => [...valid.map(v => v.src), ...current].slice(0, 12));
      setPhotoMeta(current => [...valid.map(v => ({ src: v.src, tripKey, uploadedAt: v.uploadedAt })), ...current].slice(0, 12));
   showToast("照片已加入本機相簿，旅行回顧也會用到");
    });
  }


  // 階段2：雲端聊天／相簿。Realtime 即時更新＋輪詢降級（沒開 Realtime 也能用）。
  useEffect(() => {
    if (!authUserId || !currentTripId) return;
    let active = true;
    const tripId = currentTripId;
    const supabase = createClient();
    const loadMessages = async () => {
      const base = "id, trip_id, sender_id, content, created_at";
      let result = await supabase.from("messages")
        .select(`${base}, type, attachment_path, attachment_paths, latitude, longitude, audio_seconds, reply_to, edited_at`)
        .eq("trip_id", tripId).order("created_at", { ascending: true }).limit(200);
      // 還沒執行聊天 migration 時新欄位不存在，退回舊欄位先顯示文字訊息。
      if (result.error && /type|attachment_path|attachment_paths|latitude|reply_to|column|42703|PGRST204/i.test(result.error.message)) {
        result = await supabase.from("messages").select(base)
          .eq("trip_id", tripId).order("created_at", { ascending: true }).limit(200) as typeof result;
      }
      if (!active) return;
      if (result.error) {
        setCloudMessages({ tripId, items: [], loading: false, error: friendlyCloudError(result.error, "讀取雲端訊息失敗，請重新整理再試。") });
        return;
      }
      const rows = (result.data ?? []) as CloudMessage[];
      const paths = [...new Set(rows.flatMap(row => row.attachment_paths?.length ? row.attachment_paths : row.attachment_path ? [row.attachment_path] : []))];
      let signed = new Map<string, string>();
      if (paths.length) {
        const { data: urls } = await supabase.storage.from("trip-chat").createSignedUrls(paths, 3600);
        signed = new Map((urls ?? []).flatMap(u => u.signedUrl && u.path ? [[u.path, u.signedUrl] as [string, string]] : []));
      }
      if (!active) return;
      setCloudMessages({ tripId, items: rows.map(row => {
        const rowPaths = row.attachment_paths?.length ? row.attachment_paths : row.attachment_path ? [row.attachment_path] : [];
        const urls = rowPaths.map(path => signed.get(path)).filter((url): url is string => Boolean(url));
        return { ...row, signedUrl: urls[0], signedUrls: urls };
      }), loading: false, error: "" });
      // 反應（表不存在時安靜降級）
      const { data: reactionRows, error: reactionError } = await supabase.from("message_reactions")
        .select("message_id, user_id, emoji").in("message_id", rows.map(row => row.id));
      if (active && !reactionError) setCloudReactions((reactionRows ?? []) as CloudReaction[]);
    };
    const loadPhotos = async () => {
      const { data, error } = await supabase.from("photos")
        .select("id, trip_id, uploaded_by, storage_path, caption, taken_at, created_at")
        .eq("trip_id", tripId).order("taken_at", { ascending: true, nullsFirst: false }).order("created_at", { ascending: true });
      if (!active) return;
      if (error) { setCloudPhotos({ tripId, items: [], loading: false, error: friendlyCloudError(error, "讀取雲端相簿失敗，請重新整理再試。") }); return; }
      const rows = (data ?? []) as CloudPhoto[];
      let signed = new Map<string, string>();
      if (rows.length) {
        const { data: urls } = await supabase.storage.from("trip-photos")
          .createSignedUrls(rows.map(row => row.storage_path), 3600);
        signed = new Map((urls ?? []).flatMap(u => u.signedUrl && u.path ? [[u.path, u.signedUrl] as [string, string]] : []));
      }
      if (!active) return;
      setCloudPhotos({ tripId, items: rows.map(row => ({ ...row, signedUrl: signed.get(row.storage_path) })), loading: false, error: "" });
    };
    queueMicrotask(() => {
      if (!active) return;
      setCloudMessages({ tripId, items: [], loading: true, error: "" });
      setCloudPhotos({ tripId, items: [], loading: true, error: "" });
      void loadMessages();
      void loadPhotos();
    });
    const channel = supabase.channel(`trip-${tripId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `trip_id=eq.${tripId}` }, () => { void loadMessages(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "message_reactions" }, () => { void loadMessages(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "photos", filter: `trip_id=eq.${tripId}` }, () => { void loadPhotos(); })
      .subscribe();
    // 輪詢降級：Realtime 未啟用或斷線時，聊天頁每 15 秒、相簿/回顧頁每 30 秒更新。
    const poll = window.setInterval(() => {
      if (section === "chat") void loadMessages();
      if (section === "album" || section === "recap") void loadPhotos();
    }, 15000);
    return () => { active = false; window.clearInterval(poll); void supabase.removeChannel(channel); };
  }, [authUserId, currentTripId, section, tripRefreshVersion]);

  // 聊天未讀紅點：統計我所有雲端旅行中，別人傳的、晚於我的 last_read_at 的訊息。
  // 還沒執行已讀 migration 時查詢會失敗，安靜降級為沒有紅點，不擋其他功能。
  useEffect(() => {
    if (!authUserId) return;
    let active = true;
    let timer: number | undefined;
    const supabase = createClient();
    const loadUnread = async () => {
      const { data: memberships, error } = await supabase.from("trip_members")
        .select("trip_id, last_read_at").eq("user_id", authUserId);
      if (!active) return;
      if (error) { setUnreadByTrip({}); return; }
      const counts = await Promise.all(((memberships ?? []) as Array<{ trip_id: string; last_read_at: string | null }>).map(async membership => {
        let query = supabase.from("messages").select("id", { count: "exact", head: true })
          .eq("trip_id", membership.trip_id).neq("sender_id", authUserId);
        if (membership.last_read_at) query = query.gt("created_at", membership.last_read_at);
        const { count, error: countError } = await query;
        return [membership.trip_id, countError ? 0 : count ?? 0] as const;
      }));
      if (active) setUnreadByTrip(Object.fromEntries(counts.filter(([, count]) => count > 0)));
    };
    const scheduleLoad = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { void loadUnread(); }, 300);
    };
    void loadUnread();
    const channel = supabase.channel(`chat-unread-${authUserId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, scheduleLoad)
      .on("postgres_changes", { event: "*", schema: "public", table: "trip_members", filter: `user_id=eq.${authUserId}` }, scheduleLoad)
      .subscribe();
    const poll = window.setInterval(() => { void loadUnread(); }, 15000);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [authUserId, tripRefreshVersion]);

  // 已讀狀態：聊天頁即時讀取各成員 last_read_at（Realtime＋15 秒輪詢降級）。
  useEffect(() => {
    if (!authUserId || !currentTripId || section !== "chat") return;
    let active = true;
    const tripId = currentTripId;
    const supabase = createClient();
    const loadReceipts = async () => {
      const { data, error } = await supabase.from("trip_members")
        .select("user_id, last_read_at, last_read_message_id").eq("trip_id", tripId);
      if (!active || error) return;
      const receipts = new Map(((data ?? []) as Array<{ user_id: string; last_read_at: string | null; last_read_message_id: string | null }>)
        .map(row => [row.user_id, row]));
      setTripMembers(current => current.map(member => {
        const receipt = receipts.get(member.user_id);
        return receipt ? { ...member, last_read_at: receipt.last_read_at, last_read_message_id: receipt.last_read_message_id } : member;
      }));
    };
    void loadReceipts();
    const channel = supabase.channel(`chat-reads-${tripId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "trip_members", filter: `trip_id=eq.${tripId}` }, () => { void loadReceipts(); })
      .subscribe();
    const poll = window.setInterval(() => { void loadReceipts(); }, 15000);
    return () => { active = false; window.clearInterval(poll); void supabase.removeChannel(channel); };
  }, [authUserId, currentTripId, section, tripRosterReady]);

  // 進聊天室且畫面可見時，把最新訊息標記已讀，紅點隨即消失。
  useEffect(() => {
    const onVisible = () => { if (!document.hidden) setChatVisibilityTick(tick => tick + 1); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, []);
  useEffect(() => {
    if (section !== "chat" || !cloudMode || !currentTripId || !authUserId) return;
    if (cloudMessages.tripId !== currentTripId || cloudMessages.loading || cloudMessages.error) return;
    if (typeof document !== "undefined" && document.hidden) return;
    const latest = cloudMessages.items[cloudMessages.items.length - 1];
    if (!latest || markedReadRef.current[currentTripId] === latest.id) return;
    markedReadRef.current[currentTripId] = latest.id;
    let active = true;
    Promise.resolve(createClient().rpc("mark_trip_chat_read", {
      p_trip_id: currentTripId,
      p_message_id: latest.id,
    })).then(({ data, error }) => {
      if (!active) return;
      if (error) return; // 未跑 SQL 時安靜降級，不跳錯誤打擾聊天。
      const readAt = typeof data === "string" ? data : latest.created_at;
      setUnreadByTrip(current => {
        if (!current[currentTripId]) return current;
        const next = { ...current };
        delete next[currentTripId];
        return next;
      });
      setTripMembers(current => current.map(member => member.user_id === authUserId
        ? { ...member, last_read_at: readAt, last_read_message_id: latest.id }
        : member));
    }).catch(() => { /* 已讀標記失敗不影響聊天 */ });
    return () => { active = false; };
  }, [section, cloudMode, currentTripId, authUserId, cloudMessages, chatVisibilityTick]);

  // 階段2：碰碰小社群公開貼文（未登入也可瀏覽，anon 欄位權限）＋我的收藏。
  useEffect(() => {
    if (!["community", "profile", "itinerary"].includes(section) || !supabaseConfigured || !authReady) return;
    // 60 秒內回社群頁直接用快取，減少重複請求（發文/編輯會即時更新列表）。
    const postsFresh = cloudPosts.loaded && Date.now() - postsFetchedAtRef.current < 60000;
    if (section !== "community" && !authUserId) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (section === "community" && !postsFresh) setCloudPosts(current => ({ ...current, loading: true, error: "" }));
      const supabase = createClient();
      const columns = authUserId
        ? "id, author_id, place_name, description, address, image_url, image_urls, latitude, longitude, category, categories, region, created_at"
        : "id, place_name, description, address, image_url, image_urls, latitude, longitude, category, categories, region, created_at";
      const legacyColumns = authUserId
        ? "id, author_id, place_name, description, address, image_url, created_at"
        : "id, place_name, description, address, image_url, created_at";
      (section === "community" && !postsFresh ? Promise.resolve(supabase.from("public_posts").select(columns as never).order("created_at", { ascending: false }).limit(50)) : Promise.resolve({ data: null, error: null }))
        .then(async result => {
          if (!result.error) return result;
          const midColumns = authUserId
            ? "id, author_id, place_name, description, address, image_url, image_urls, latitude, longitude, category, region, created_at"
            : "id, place_name, description, address, image_url, image_urls, latitude, longitude, category, region, created_at";
          const mid = await supabase.from("public_posts").select(midColumns as never).order("created_at", { ascending: false }).limit(50);
          return mid.error
            ? supabase.from("public_posts").select(legacyColumns as never).order("created_at", { ascending: false }).limit(50)
            : mid;
        })
        .then(async result => { if (!result.data && !result.error) return result; return result; })
        .then(async ({ data, error }) => {
          if (error) throw error;
          if (!data) return;
          const rows = (data ?? []) as unknown as CloudPost[];
          const authorIds = [...new Set(rows.map(row => row.author_id).filter(Boolean))] as string[];
          let names = new Map<string, string>();
          let avatars = new Map<string, string | null>();
          if (authorIds.length) {
            const { data: profiles } = await supabase.from("profiles").select("id, display_name, avatar_url").in("id", authorIds);
            names = new Map((profiles ?? []).map(profile => [profile.id, profile.display_name?.trim() || "旅伴"]));
            avatars = new Map((profiles ?? []).map(profile => [profile.id, profile.avatar_url ?? null]));
          }
          if (!active) return;
          postsFetchedAtRef.current = Date.now();
          setCloudPosts({ items: rows.map(row => ({ ...row, author_name: row.author_id ? names.get(row.author_id) || "旅伴" : "旅伴", author_avatar_url: row.author_id ? avatars.get(row.author_id) ?? null : null })), loading: false, error: "", loaded: true });
        })
        .catch(error => {
          if (active && section === "community") setCloudPosts({ items: [], loading: false, error: friendlyCloudError(error, "讀取社群貼文失敗，請稍後再試。"), loaded: true });
        });
      if (authUserId) {
        Promise.resolve(supabase.from("post_favorites").select("post_id, created_at").eq("user_id", authUserId).order("created_at", { ascending: false }))
          .then(async ({ data, error }) => {
            if (!active || error) return;
            const ids = (data ?? []).map(row => row.post_id as string);
            setFavoritePostIds(ids);
            if (!ids.length) { setCloudFavoritePosts([]); return; }
            const cols = "id, author_id, place_name, description, address, image_url, image_urls, latitude, longitude, category, categories, region, created_at";
            let result = await supabase.from("public_posts").select(cols as never).in("id", ids);
            if (result.error) result = await supabase.from("public_posts").select("id, author_id, place_name, description, address, image_url, image_urls, latitude, longitude, category, region, created_at" as never).in("id", ids) as typeof result;
            if (result.error) result = await supabase.from("public_posts").select("id, author_id, place_name, description, address, image_url, created_at" as never).in("id", ids) as typeof result;
            if (!active || result.error || !result.data) return;
            const rows = result.data as unknown as CloudPost[];
            setCloudFavoritePosts(ids.map(id => rows.find(r => r.id === id)).filter((r): r is CloudPost => Boolean(r)));
          })
          .catch(() => { /* 收藏讀取失敗不擋瀏覽 */ });
      } else { setFavoritePostIds([]); setCloudFavoritePosts([]); }
    });
    return () => { active = false; };
  }, [section, authReady, authUserId, tripRefreshVersion, cloudPosts.loaded]);

  async function insertCloudMessage(row: Record<string, unknown>) {
    const { data, error } = await createClient().from("messages")
      .insert(row)
      .select("id, trip_id, sender_id, content, created_at, type, attachment_path, latitude, longitude, audio_seconds, reply_to, edited_at").single();
    if (error) throw error;
    const message = data as CloudMessage;
    if (Array.isArray(row.attachment_paths)) message.attachment_paths = row.attachment_paths as string[];
    const messagePaths = message.attachment_paths?.length ? message.attachment_paths : message.attachment_path ? [message.attachment_path] : [];
    if (messagePaths.length) {
      const { data: signed } = await createClient().storage.from("trip-chat")
        .createSignedUrls(messagePaths, 3600);
      const urls = (signed ?? []).flatMap(u => u.signedUrl ? [u.signedUrl] : []);
      message.signedUrl = urls[0];
      message.signedUrls = urls;
    }
    setCloudMessages(current => current.tripId !== currentTripId ? current
      : { ...current, items: [...current.items.filter(m => m.id !== message.id), message] });
    return message;
  }

  async function sendCloudMessage(e: FormEvent<HTMLFormElement>, replyTo?: string) {
    e.preventDefault();
    const content = chatText.trim();
    if (!content || !currentTripId || !authUserId || chatSending) return;
  if (content.length > 4000) { showToast("訊息太長了，最多 4000 個字"); return; }
    setChatSending(true);
    try {
      try {
        await insertCloudMessage({ trip_id: currentTripId, sender_id: authUserId, content, type: "text", reply_to: replyTo || null });
      } catch (error) {
        // 還沒執行聊天 migration 時退回純文字欄位。
        if (!/type|reply_to|column|42703|PGRST204/i.test(errorMessage(error, ""))) throw error;
        const { data, error: retryError } = await createClient().from("messages")
          .insert({ trip_id: currentTripId, sender_id: authUserId, content })
          .select("id, trip_id, sender_id, content, created_at").single();
        if (retryError) throw retryError;
        setCloudMessages(current => current.tripId !== currentTripId ? current
          : { ...current, items: [...current.items.filter(m => m.id !== (data as CloudMessage).id), data as CloudMessage] });
      }
      setChatText("");
    } catch (error) {
      showToast(friendlyCloudError(error, "訊息送出失敗，請稍後再試。"));
    } finally { setChatSending(false); }
  }

  async function sendCloudChatFile(file: File, kind: "image" | "audio", audioSeconds?: number, replyTo?: string) {
    if (!currentTripId || !authUserId || chatSending) return;
    setChatSending(true);
    const supabase = createClient();
    const uploadBlob: Blob = kind === "image" ? await downscaleImage(file, 1920) : file;
    const ext = kind === "image" ? uploadExt(file, uploadBlob)
      : (file.name.split(".").pop() || "webm").toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    const path = `${currentTripId}/${authUserId}/${crypto.randomUUID()}.${ext}`;
    try {
      const { error: uploadError } = await supabase.storage.from("trip-chat")
        .upload(path, uploadBlob, { contentType: uploadBlob.type || file.type || undefined, upsert: false });
      if (uploadError) throw uploadError;
      try {
        await insertCloudMessage({
          trip_id: currentTripId, sender_id: authUserId, content: kind === "image" ? chatText.trim() : "",
          type: kind, attachment_path: path, audio_seconds: audioSeconds ?? null, reply_to: replyTo || null,
        });
        if (kind === "image") setChatText("");
      } catch (error) {
        await supabase.storage.from("trip-chat").remove([path]).catch(() => undefined);
        throw error;
      }
    } catch (error) {
      showToast(friendlyCloudError(error, kind === "image" ? "相片送出失敗，請稍後再試。" : "語音送出失敗，請稍後再試。"));
    } finally { setChatSending(false); }
  }

  async function sendCloudChatImages(files: File[], replyTo?: string) {
    if (!currentTripId || !authUserId || chatSending || !files.length) return;
    setChatSending(true);
    const supabase = createClient();
    const caption = chatText.trim();
    const paths: string[] = [];
    try {
      for (const file of files) {
        const blob = await downscaleImage(file, 1920);
        const path = `${currentTripId}/${authUserId}/${crypto.randomUUID()}.${uploadExt(file, blob)}`;
        const { error: uploadError } = await supabase.storage.from("trip-chat")
          .upload(path, blob, { contentType: blob.type || file.type, upsert: false });
        if (uploadError) throw uploadError;
        paths.push(path);
      }
      try {
        await insertCloudMessage({
          trip_id: currentTripId, sender_id: authUserId, content: caption,
          type: "image", attachment_path: paths[0], attachment_paths: paths, reply_to: replyTo || null,
        });
      } catch (error) {
        // 合併 SQL 還沒執行（沒有 attachment_paths 欄位）時，退回逐張送出、附帶訊息放在第一張。
        if (!/attachment_paths|column|42703|PGRST204/i.test(errorMessage(error, ""))) throw error;
        for (const [index, path] of paths.entries()) {
          await insertCloudMessage({
            trip_id: currentTripId, sender_id: authUserId, content: index === 0 ? caption : "",
            type: "image", attachment_path: path, reply_to: index === 0 ? replyTo || null : null,
          });
        }
    showToast("相片已逐張送出；執行合併 SQL 後就能整組顯示");
      }
      setChatText("");
    } catch (error) {
      if (paths.length) await supabase.storage.from("trip-chat").remove(paths).catch(() => undefined);
      showToast(friendlyCloudError(error, "相片送出失敗，請稍後再試。"));
    } finally { setChatSending(false); }
  }

  async function sendCloudLocation(replyTo?: string) {
    if (!currentTripId || !authUserId || chatSending) return;
  if (!("geolocation" in navigator)) { showToast("這台裝置不支援定位"); return; }
    setChatSending(true);
    navigator.geolocation.getCurrentPosition(async pos => {
      try {
        await insertCloudMessage({
     trip_id: currentTripId, sender_id: authUserId, content:" 目前位置", type:"location",
          latitude: pos.coords.latitude, longitude: pos.coords.longitude, reply_to: replyTo || null,
        });
      } catch (error) {
        showToast(friendlyCloudError(error, "位置送出失敗，請稍後再試。"));
      } finally { setChatSending(false); }
    }, error => {
      setChatSending(false);
      showToast(locationErrorText(error));
    }, { timeout: 15000, maximumAge: 60000, enableHighAccuracy: false });
  }

  async function toggleCloudReaction(messageId: string, emoji: string) {
    if (!authUserId) return;
    const mine = cloudReactions.some(r => r.message_id === messageId && r.user_id === authUserId && r.emoji === emoji);
    setCloudReactions(current => mine
      ? current.filter(r => !(r.message_id === messageId && r.user_id === authUserId && r.emoji === emoji))
      : [...current, { message_id: messageId, user_id: authUserId, emoji }]);
    try {
      const supabase = createClient();
      const { error } = mine
        ? await supabase.from("message_reactions").delete()
            .eq("message_id", messageId).eq("user_id", authUserId).eq("emoji", emoji)
        : await supabase.from("message_reactions").insert({ message_id: messageId, user_id: authUserId, emoji });
      if (error) throw error;
    } catch (error) {
      setCloudReactions(current => mine
        ? [...current, { message_id: messageId, user_id: authUserId, emoji }]
        : current.filter(r => !(r.message_id === messageId && r.user_id === authUserId && r.emoji === emoji)));
      showToast(friendlyCloudError(error, "反應失敗，請稍後再試。"));
    }
  }

  async function deleteCloudMessage(message: CloudMessage) {
    if (!currentTripId || message.sender_id !== authUserId) return;
    try {
      const supabase = createClient();
      const { error } = await supabase.from("messages").delete().eq("id", message.id).eq("sender_id", authUserId);
      if (error) throw error;
      const deletePaths = message.attachment_paths?.length ? message.attachment_paths : message.attachment_path ? [message.attachment_path] : [];
      if (deletePaths.length) await supabase.storage.from("trip-chat").remove(deletePaths).catch(() => undefined);
      setCloudMessages(current => current.tripId !== currentTripId ? current
        : { ...current, items: current.items.filter(m => m.id !== message.id) });
   showToast("訊息已刪除");
    } catch (error) {
      showToast(friendlyCloudError(error, "刪除訊息失敗，請稍後再試。"));
    }
  }

  async function editCloudMessage(messageId: string, content: string) {
    const text = content.trim();
    if (!text || !authUserId) return;
    try {
      const { error } = await createClient().from("messages")
        .update({ content: text, edited_at: new Date().toISOString() })
        .eq("id", messageId).eq("sender_id", authUserId);
      if (error) throw error;
      setCloudMessages(current => ({ ...current, items: current.items.map(m =>
        m.id === messageId ? { ...m, content: text, edited_at: new Date().toISOString() } : m) }));
   showToast("訊息已更新");
    } catch (error) {
      showToast(friendlyCloudError(error, "編輯訊息失敗，請稍後再試。"));
    }
  }

  async function uploadCloudPhotos(files: FileList | null) {
    if (!files?.length || !currentTripId || !authUserId) return;
    const selected = Array.from(files).slice(0, 6);
    const accepted = selected.filter(file => !validateUploadImage(file));
  if (!accepted.length) { showToast("請選擇 15MB 以內的 JPG、PNG、WebP 或 GIF 照片，會自動幫你壓縮"); return; }
  if (accepted.length < selected.length) showToast("有些照片格式或大小不符，已略過，只上傳符合的照片");
    setStage2Saving(true);
    const supabase = createClient();
    let uploaded = 0;
    try {
      for (const file of accepted) {
        const blob = await downscaleImage(file, 1920);
        const path = `${currentTripId}/${authUserId}/${crypto.randomUUID()}.${uploadExt(file, blob)}`;
        const { error: uploadError } = await supabase.storage.from("trip-photos")
          .upload(path, blob, { contentType: blob.type || file.type, upsert: false });
        if (uploadError) throw uploadError;
        const { error: insertError } = await supabase.from("photos").insert({
          trip_id: currentTripId, uploaded_by: authUserId, storage_path: path,
          caption: file.name.replace(/\.[^.]+$/, "").slice(0, 200),
          taken_at: new Date(file.lastModified || Date.now()).toISOString(),
        });
        if (insertError) {
          // 回滾剛上傳的檔案，不留孤兒物件。
          await supabase.storage.from("trip-photos").remove([path]).catch(() => undefined);
          throw insertError;
        }
        uploaded += 1;
      }
   showToast(`已上傳 ${uploaded} 張照片到雲端相簿，旅伴看得到 `);
      setTripRefreshVersion(version => version + 1);
    } catch (error) {
      showToast(friendlyCloudError(error, uploaded ? `已上傳 ${uploaded} 張，其餘失敗，請稍後再試。` : "照片上傳失敗，請稍後再試。"));
      if (uploaded) setTripRefreshVersion(version => version + 1);
    } finally { setStage2Saving(false); }
  }

  async function savePhotoCaption(photo: CloudPhoto, caption: string) {
    const { error } = await createClient().from("photos").update({ caption: caption.slice(0, 1000) }).eq("id", photo.id);
    if (error) { showToast(friendlyCloudError(error, "說明儲存失敗，請先執行合併 SQL 再試。")); return; }
    setCloudPhotos(current => ({ ...current, items: current.items.map(item => item.id === photo.id ? { ...item, caption } : item) }));
    showToast("照片說明已儲存");
  }

  async function deleteCloudPhoto(photo: CloudPhoto) {
    if (!currentTripId) return;
    setStage2Saving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("photos").delete().eq("id", photo.id).eq("trip_id", currentTripId);
      if (error) throw error;
      await supabase.storage.from("trip-photos").remove([photo.storage_path]).catch(() => undefined);
      setCloudPhotos(current => current.tripId !== currentTripId ? current
        : { ...current, items: current.items.filter(item => item.id !== photo.id) });
   showToast("照片已從雲端相簿刪除");
    } catch (error) {
      showToast(friendlyCloudError(error, "刪除照片失敗，請稍後再試。"));
    } finally { setStage2Saving(false); }
  }

  async function submitCloudPost(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!authUserId) { router.push("/login"); return; }
    const d = new FormData(e.currentTarget);
    const place = String(d.get("place") || "").trim();
    const description = String(d.get("description") || "").trim();
    const address = String(d.get("address") || "").trim().slice(0, 500);
    const categories = normalizeCategories(d.getAll("categories").map(String), null);
    if (!d.getAll("categories").length) { showToast("請至少選一個分類（可複選）"); return; }
    const category = categories[0];
    const region = String(d.get("region") || "") || regionOf(address);
    const latitude = parseCoordinate(d.get("latitude"), -90, 90);
    const longitude = parseCoordinate(d.get("longitude"), -180, 180);
    const files = (d.getAll("post_images") as File[]).filter(file => file.size > 0).slice(0, 6);
    const bad = files.find(file => validateUploadImage(file));
    if (!place || place.length > 160 || description.length > 4000) { showToast("景點名稱必填（最多 160 字），描述最多 4000 字"); return; }
    if (bad) { showToast(validateUploadImage(bad)); return; }
    setStage2Saving(true);
    const supabase = createClient();
    const uploadedPaths: string[] = [];
    try {
      const imageUrls: string[] = [];
      for (const file of files) {
        const blob = await downscaleImage(file, 1920);
        const path = `${authUserId}/${crypto.randomUUID()}.${uploadExt(file, blob)}`;
        const { error: uploadError } = await supabase.storage.from("post-images")
          .upload(path, blob, { contentType: blob.type || file.type, upsert: false });
        if (uploadError) throw uploadError;
        uploadedPaths.push(path);
        imageUrls.push(supabase.storage.from("post-images").getPublicUrl(path).data.publicUrl);
      }
      const keepImages = editingPost ? (editingPost.image_urls?.length ? editingPost.image_urls : editingPost.image_url ? [editingPost.image_url] : []) : [];
      const finalImages = imageUrls.length ? imageUrls : keepImages;
      const row = { author_id: authUserId, place_name: place, description, address,
        image_url: finalImages[0] ?? null, image_urls: finalImages, latitude, longitude, category, categories, region };
      const selectCols = "id, author_id, place_name, description, address, image_url, image_urls, latitude, longitude, category, categories, region, created_at";
      let result = editingPost
        ? await supabase.from("public_posts").update(row).eq("id", editingPost.id).eq("author_id", authUserId).select(selectCols as never).single()
        : await supabase.from("public_posts").insert(row).select(selectCols as never).single();
      if (result.error && /categories/i.test(errorMessage(result.error, ""))) {
        const { categories: _omit, ...rowNoCategories } = row;
        void _omit;
        result = editingPost
          ? await supabase.from("public_posts").update(rowNoCategories).eq("id", editingPost.id).eq("author_id", authUserId).select("id, author_id, place_name, description, address, image_url, image_urls, latitude, longitude, category, region, created_at" as never).single()
          : await supabase.from("public_posts").insert(rowNoCategories).select("id, author_id, place_name, description, address, image_url, image_urls, latitude, longitude, category, region, created_at" as never).single();
        if (!result.error) {
          (result.data as unknown as CloudPost).categories = categories;
          showToast("貼文已儲存；執行合併 SQL 後多個分類會完整保存");
        }
      }
      if (result.error && /image_urls|latitude|longitude|category|region|column|42703|PGRST204/i.test(errorMessage(result.error, ""))) {
        const legacyRow = { author_id: authUserId, place_name: place, description, address, image_url: finalImages[0] ?? null };
        result = editingPost
          ? await supabase.from("public_posts").update(legacyRow).eq("id", editingPost.id).eq("author_id", authUserId).select("id, author_id, place_name, description, address, image_url, created_at").single()
          : await supabase.from("public_posts").insert(legacyRow).select("id, author_id, place_name, description, address, image_url, created_at").single();
        if (!result.error) showToast("貼文已儲存；執行合併 SQL 後多圖、地點與地區會完整顯示");
      }
      if (result.error) throw result.error;
      const saved = { ...(result.data as unknown as CloudPost), author_name: profileDisplayName, author_avatar_url: avatarUrl };
      setCloudPosts(current => ({ ...current, items: editingPost
        ? current.items.map(item => item.id === saved.id ? saved : item)
        : [saved, ...current.items] }));
      setEditingPost(null);
      setModal("");
      showToast(editingPost ? "貼文已更新" : "景點分享已發布到碰碰小社群");
    } catch (error) {
      if (uploadedPaths.length) await supabase.storage.from("post-images").remove(uploadedPaths).catch(() => undefined);
      showToast(friendlyCloudError(error, "發布失敗，請稍後再試（若剛更新，請先執行合併 SQL）。"));
    } finally { setStage2Saving(false); }
  }

  const favoriteSpots: FavoriteSpot[] = [
    ...cloudFavoritePosts.map(post => ({
      key: post.id, cloudPostId: post.id, name: post.place_name, description: post.description || "",
      address: post.address || "", category: postCategories(post).join("、"), categories: postCategories(post), region: regionOf(post.address, post.region),
      latitude: post.latitude ?? null, longitude: post.longitude ?? null,
      image: (post.image_urls?.length ? post.image_urls[0] : post.image_url) ?? null,
    })),
    ...localFavorites.filter(f => !favoritePostIds.includes(f.key)),
  ];
  const favoriteKeys = new Set(favoriteSpots.map(f => f.key));
  function persistLocalFavorites(next: FavoriteSpot[]) {
    setLocalFavorites(next);
    try { localStorage.setItem("hope-trip-favorite-spots", JSON.stringify(next)); } catch { /* 忽略 */ }
  }
  async function toggleFavoriteSpot(spot: FavoriteSpot) {
    const isFavorite = favoriteKeys.has(spot.key);
    // 登入＋雲端貼文：存 post_favorites（換裝置也看得到）
    if (spot.cloudPostId && authUserId) {
      setFavoritePostIds(current => isFavorite ? current.filter(id => id !== spot.cloudPostId) : [spot.cloudPostId!, ...current]);
      if (isFavorite) setCloudFavoritePosts(current => current.filter(p => p.id !== spot.cloudPostId));
      else {
        const known = cloudPosts.items.find(p => p.id === spot.cloudPostId);
        if (known) setCloudFavoritePosts(current => [known, ...current.filter(p => p.id !== known.id)]);
      }
      try {
        const supabase = createClient();
        const { error } = isFavorite
          ? await supabase.from("post_favorites").delete().eq("post_id", spot.cloudPostId).eq("user_id", authUserId)
          : await supabase.from("post_favorites").insert({ post_id: spot.cloudPostId, user_id: authUserId });
        if (error) throw error;
        showToast(isFavorite ? "已取消收藏" : "已收藏到「我的收藏」，排行程時可直接選取");
      } catch (error) {
        setFavoritePostIds(current => isFavorite ? [spot.cloudPostId!, ...current] : current.filter(id => id !== spot.cloudPostId));
        showToast(friendlyCloudError(error, "收藏操作失敗，請稍後再試。"));
      }
      return;
    }
    // 未登入或範例貼文：本機收藏快照
    persistLocalFavorites(isFavorite ? localFavorites.filter(f => f.key !== spot.key) : [spot, ...localFavorites.filter(f => f.key !== spot.key)]);
    showToast(isFavorite ? "已取消收藏" : authUserId ? "已收藏到「我的收藏」（本機）" : "已收藏到這台裝置，登入後收藏雲端貼文可跨裝置同步");
  }
  async function addFavoriteToItinerary(spot: FavoriteSpot) {
    const notes = [spot.category, spot.description].filter(Boolean).join("｜").slice(0, 4000);
    if (cloudMode && currentTripId && authUserId) {
      setCloudSaving(true);
      try {
        const visitDate = cloudPlanDate || activeTrip.start || todayLocal();
        const { data, error } = await createClient().from("itinerary_items").insert({
          trip_id: currentTripId, title: spot.name.slice(0, 160), visit_date: visitDate,
          start_time: "10:00", end_time: null, address: spot.address.slice(0, 500),
          latitude: spot.latitude, longitude: spot.longitude, notes, created_by: authUserId,
        }).select("id, trip_id, title, visit_date, start_time, end_time, address, latitude, longitude, notes, created_by").single();
        if (error) throw error;
        const saved = data as CloudPlan;
        setCloudPlans(current => current.tripId !== currentTripId ? current : {
          ...current,
          items: [...current.items.filter(item => item.id !== saved.id), saved]
            .sort((a, b) => a.visit_date.localeCompare(b.visit_date) || (a.start_time ?? "99").localeCompare(b.start_time ?? "99")),
        });
        setCloudPlanDate(saved.visit_date);
        setModal("");
        showToast(`已把收藏「${spot.name}」加入 ${dateLabel(saved.visit_date)} 行程`);
      } catch (error) {
        showToast(friendlyCloudError(error, "加入行程失敗，請稍後再試。"));
      } finally { setCloudSaving(false); }
      return;
    }
    setPlans(current => [...current, {
      id: Date.now(), tripId: demoTripId, day: activeDay, time: "10:00", name: spot.name,
      place: spot.address || spot.region || spot.name, note: notes, emoji: "⭐",
      latitude: spot.latitude, longitude: spot.longitude,
    }]);
    setModal("");
    showToast(`已把收藏「${spot.name}」加入 Day ${activeDay} 行程`);
  }

  // 用範例模板建立我的旅行：登入時建雲端旅行並複製行程景點（含座標），
  // 景點複製失敗就刪掉剛建的旅行回滾，不留半套；未登入則建本機 Demo 副本。
  async function useTemplate(template: Trip) {
    const templateId = template.templateId ?? Number(template.id);
    const templatePlans = startPlans.filter(plan => plan.tripId === templateId)
      .sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
  if (!authReady) { showToast("正在確認登入狀態，請稍候一下"); return; }
    if (copyingTemplateId !== null) return;
    if (!authUserId) {
      const newId = Date.now();
      const copy: Trip = { ...template, id: newId, name: `${template.name}（我的副本）`, isTemplate: false, templateId, source: "demo", people: 1 };
      setTrips(current => [copy, ...current]);
      setPlans(current => [...current, ...templatePlans.map((plan, i) => ({ ...plan, id: newId + i + 1, tripId: newId }))]);
      setDemoTripId(newId);
   showToast("已用模板建立本機副本，登入後可再複製到雲端");
      router.push(`/trip/${newId}`);
      return;
    }
    setCopyingTemplateId(templateId);
    let createdTripId: string | null = null;
    try {
      const response = await fetch("/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${template.name}（我的旅行）`,
          destination: template.place,
          description: template.description,
          start_date: template.start || null,
          end_date: template.end || null,
          icon: template.emoji,
          cover_style: template.cover || "gradient:mint",
        }),
      });
      const result = await response.json() as { trip?: { id: string }; error?: string };
      if (response.status === 401) { router.push("/login"); return; }
      if (!response.ok || !result.trip) throw new Error(result.error || "建立旅行失敗，請稍後再試。");
      createdTripId = result.trip.id;
      const rows = templatePlans.map((plan, i) => ({
        trip_id: createdTripId,
        title: plan.name,
        visit_date: addDays(template.start, plan.day - 1),
        start_time: plan.time,
        end_time: null,
        address: plan.place,
        latitude: plan.latitude ?? null,
        longitude: plan.longitude ?? null,
        notes: plan.note,
        sort_order: i,
        created_by: authUserId,
      }));
      if (rows.length) {
        const { error } = await createClient().from("itinerary_items").insert(rows);
        if (error) throw error;
      }
      setSelectedTripId(createdTripId);
      setTripRefreshVersion(version => version + 1);
   showToast(`已用「${template.name}」模板建立雲端旅行，${rows.length} 個景點都複製好了 `);
      router.push(`/trip/${createdTripId}`);
    } catch (error) {
      // 回滾：景點複製失敗就刪掉剛建的旅行，避免半套資料。
      if (createdTripId) {
        try { await createClient().from("trips").delete().eq("id", createdTripId); } catch { /* 回滾失敗也先告知使用者 */ }
        setTripRefreshVersion(version => version + 1);
      }
      showToast(friendlyCloudError(error, "用模板建立旅行失敗，已取消這次建立，請稍後再試。"));
    } finally {
      setCopyingTemplateId(null);
    }
  }

  async function publishSharedTemplate(trip: Trip) {
    if (!authUserId) { showToast("登入後才能發布模板到社群"); router.push("/login"); return; }
    const spots: SharedSpot[] = trip.source === "supabase"
      ? (cloudPlans.tripId === String(trip.id) ? cloudPlans.items : []).map(plan => ({
          day: Math.max(1, Math.round((Date.parse(plan.visit_date) - Date.parse(trip.start || plan.visit_date)) / 86400000) + 1),
          time: timeLabel(plan.start_time), name: plan.title, address: plan.address,
          latitude: plan.latitude, longitude: plan.longitude, note: plan.notes }))
      : plans.filter(plan => (plan.tripId ?? 1) === Number(trip.id)).map(plan => ({
          day: plan.day, time: plan.time, name: plan.name, address: plan.place,
          latitude: plan.latitude, longitude: plan.longitude, note: plan.note }));
    if (!spots.length) { showToast("這趟旅行還沒有行程景點，先加景點再發布模板"); return; }
    const { error } = await createClient().from("shared_templates").insert({
      author_id: authUserId, title: trip.name, destination: trip.place, description: trip.description,
      icon: trip.emoji, cover_style: trip.cover || "gradient:mint", cover_url: trip.coverUrl ?? null,
      days: tripDayCount(trip), spots,
    });
    if (error) { showToast(friendlyCloudError(error, "發布模板失敗，請先執行合併 SQL 再試。")); return; }
    showToast("已發布為社群模板，旅伴可以在碰碰小社群套用");
    router.push("/community");
  }

  async function applySharedTemplate(template: SharedTemplate) {
    if (!authUserId) {
      const newId = Date.now();
      const start = todayLocal();
      const copy: Trip = { id: newId, name: `${template.title}（我的副本）`, place: template.destination,
        dates: `${dateLabel(start)} — ${dateLabel(addDays(start, template.days - 1))}`, start, end: addDays(start, template.days - 1),
        people: 1, tone: "mint", emoji: template.icon, description: template.description, source: "demo", cover: template.cover_style, coverUrl: template.cover_url ?? undefined };
      setTrips(current => [copy, ...current]);
      setPlans(current => [...current, ...template.spots.map((spot, i) => ({ id: newId + i + 1, tripId: newId, day: spot.day, time: spot.time || "10:00", name: spot.name, place: spot.address, note: spot.note ?? "", emoji: "📍", latitude: spot.latitude, longitude: spot.longitude }))]);
      setDemoTripId(newId);
      showToast("已用社群模板建立本機副本");
      router.push(`/trip/${newId}`);
      return;
    }
    let createdTripId: string | null = null;
    try {
      const start = todayLocal();
      const response = await fetch("/api/trips", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: `${template.title}（我的旅行）`, destination: template.destination, description: template.description,
          start_date: start, end_date: addDays(start, template.days - 1), icon: template.icon, cover_style: template.cover_style }) });
      const result = await response.json() as { trip?: { id: string }; error?: string };
      if (!response.ok || !result.trip) throw new Error(result.error || "建立旅行失敗");
      createdTripId = result.trip.id;
      const rows = template.spots.map((spot, i) => ({ trip_id: createdTripId, title: spot.name,
        visit_date: addDays(start, Math.max(0, spot.day - 1)), start_time: spot.time || null, end_time: null,
        address: spot.address, latitude: spot.latitude ?? null, longitude: spot.longitude ?? null,
        notes: spot.note ?? "", sort_order: i, created_by: authUserId }));
      if (rows.length) { const { error } = await createClient().from("itinerary_items").insert(rows); if (error) throw error; }
      setSelectedTripId(createdTripId);
      setTripRefreshVersion(v => v + 1);
      showToast(`已套用「${template.title}」，${rows.length} 個景點複製好了`);
      router.push(`/trip/${createdTripId}`);
    } catch (error) {
      if (createdTripId) { try { await createClient().from("trips").delete().eq("id", createdTripId); } catch { /* 忽略 */ } }
      showToast(friendlyCloudError(error, "套用模板失敗，已取消這次建立。"));
    }
  }

  async function changeTripStatus(trip: Trip, next: "planned" | "ongoing" | "ended") {
    if (statusSaving) return;
    setStatusSaving(true);
    try {
      if (trip.source === "supabase") {
        const { error } = await createClient().from("trips")
          .update({ status: next, ended_at: next === "ended" ? new Date().toISOString() : null })
          .eq("id", String(trip.id));
        if (error) throw error;
        setCloudTrips(current => current.map(item => item.id === trip.id ? { ...item, status: next } : item));
      } else {
        setTrips(current => current.map(item => item.id === trip.id ? { ...item, status: next } : item));
      }
      showToast(next === "ended" ? "旅行結束了，來看看回顧和結算" : next === "ongoing" ? "旅行開始了，玩得開心" : "旅行已重新開啟");
      if (next === "ended") openRecap({ ...trip, status: next });
    } catch (error) {
      showToast(friendlyCloudError(error, "更新旅行狀態失敗，請先執行合併 SQL 再試。"));
    } finally { setStatusSaving(false); }
  }
  function openRecap(trip: Trip) {
    const key = trip.source === "supabase" ? `cloud:${trip.id}` : `demo:${trip.id}`;
    setRecapTripKey(key);
    try { localStorage.setItem("hope-trip-recap-trip", key); } catch { /* 忽略 */ }
    if (trip.source === "supabase") setSelectedTripId(String(trip.id));
    else if (typeof trip.id === "number") setDemoTripId(trip.id);
    router.push("/recap");
  }

  // 回顧照片（雲端）：預留接 photos 表，taken_at 優先、沒有就用上傳時間。
  // 相簿雲端化（階段2）完成前查不到就安靜降級，不擋回顧其他內容。
  useEffect(() => {
    if (section !== "recap" || !authUserId || !recapTripKey.startsWith("cloud:")) return;
    let active = true;
    const tripId = recapTripKey.slice("cloud:".length);
    Promise.resolve(createClient().from("photos")
      .select("id, caption, taken_at, created_at, storage_path")
      .eq("trip_id", tripId)
      .order("taken_at", { ascending: true, nullsFirst: false }))
      .then(({ data, error }) => {
        if (!active || error) return;
        const rows = (data ?? []) as Array<{ id: string; caption: string; taken_at: string | null; created_at: string; storage_path: string }>;
        setCloudRecapPhotos(rows.map(row => ({
          id: row.id,
          tripKey: recapTripKey,
          src: /^https:\/\//.test(row.storage_path) ? row.storage_path : "",
          caption: row.caption || "旅行照片",
          takenAt: row.taken_at || row.created_at,
          timeNote: row.taken_at ? "拍攝時間" : "上傳時間",
        })));
      })
      .catch(() => { /* 雲端相簿尚未啟用時降級 */ });
    return () => { active = false; };
  }, [section, authUserId, recapTripKey]);

  // 回顧資料組裝：依選定旅行取行程／花費／照片
  const recapOptions: Array<{ key: string; trip: Trip; label: string }> = [
    ...cloudTrips.map(trip => ({ key: `cloud:${trip.id}`, trip, label: `${trip.name}（雲端）` })),
    ...trips.filter(trip => !isTemplateTrip(trip)).map(trip => ({ key: `demo:${trip.id}`, trip, label: `${trip.name}（本機）` })),
    ...starterTrips.map(trip => ({ key: `demo:${trip.id}`, trip, label: `${trip.name}（範例模板）` })),
  ];
  const recapOption = recapOptions.find(option => option.key === recapTripKey) ?? recapOptions[recapOptions.length - 1];
  const recapTrip = recapOption.trip;
  const recapSpots: RecapSpot[] = recapTrip.source === "supabase"
    ? (cloudPlans.tripId === String(recapTrip.id) ? cloudPlans.items : []).map(plan => ({
        name: plan.title, date: plan.visit_date, time: timeLabel(plan.start_time), latitude: plan.latitude, longitude: plan.longitude,
      }))
    : (isTemplateTrip(recapTrip) ? startPlans.filter(plan => plan.tripId === Number(recapTrip.id)) : plans.filter(plan => (plan.tripId ?? 1) === Number(recapTrip.id)))
        .sort((a, b) => a.day - b.day || a.time.localeCompare(b.time))
        .map(plan => ({ name: plan.name, date: addDays(recapTrip.start, plan.day - 1), time: plan.time, latitude: plan.latitude, longitude: plan.longitude }));
  const recapSettlement: Array<{ from: string; to: string; amount: number }> = (() => {
    if (recapTrip.source !== "supabase" || cloudExpenses.tripId !== String(recapTrip.id)) return [];
    const net = new Map<string, number>();
    cloudExpenses.items.forEach(item => net.set(item.payer_id, (net.get(item.payer_id) ?? 0) + item.amount_twd));
    cloudShares.forEach(share => net.set(share.user_id, (net.get(share.user_id) ?? 0) - share.share_amount_twd));
    const nameOf = (id: string) => tripMembers.find(m => m.user_id === id)?.display_name || "旅伴";
    const debtors = [...net.entries()].filter(([, v]) => v < 0).map(([id, v]) => ({ id, amount: -v })).sort((a, b) => b.amount - a.amount);
    const creditors = [...net.entries()].filter(([, v]) => v > 0).map(([id, v]) => ({ id, amount: v })).sort((a, b) => b.amount - a.amount);
    const transfers: Array<{ from: string; to: string; amount: number }> = [];
    let i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      const amount = Math.min(debtors[i].amount, creditors[j].amount);
      if (amount > 0) transfers.push({ from: nameOf(debtors[i].id), to: nameOf(creditors[j].id), amount });
      debtors[i].amount -= amount; creditors[j].amount -= amount;
      if (debtors[i].amount === 0) i++;
      if (creditors[j].amount === 0) j++;
    }
    return transfers;
  })();
  const recapExpenseTotal: number | null = recapTrip.source === "supabase"
    ? (cloudExpenses.tripId === String(recapTrip.id) && cloudExpenses.items.length
        ? cloudExpenses.items.reduce((sum, item) => sum + item.amount_twd, 0) : null)
    : (Number(recapTrip.id) === 1 ? totalExpense : null);
  const recapPhotos: RecapPhoto[] = [
    ...(isTemplateTrip(recapTrip) ? sampleRecapPhotos.filter(photo => photo.tripKey === recapOption.key) : []),
    ...photoMeta.filter(meta => meta.tripKey === recapOption.key)
      .map((meta, i) => ({ id: `upload-${i}-${meta.uploadedAt}`, tripKey: meta.tripKey, src: meta.src, caption: "共有相簿的照片", takenAt: meta.uploadedAt, author: "你", timeNote: "檔案／上傳時間" })),
    ...(recapOption.key === "demo:1"
      ? savedPhotos.filter(src => !photoMeta.some(meta => meta.src === src))
          .map((src, i) => ({ id: `legacy-${i}`, tripKey: "demo:1", src, caption: "共有相簿的照片", takenAt: "", author: "你", timeNote: "上傳時間未記錄" }))
      : []),
    ...(recapTrip.source === "supabase"
      ? (cloudPhotos.tripId === String(recapTrip.id) && cloudPhotos.items.length
          ? cloudPhotos.items.map(photo => ({ id: photo.id, tripKey: recapOption.key, src: photo.signedUrl ?? "", caption: photo.caption || "旅行照片", takenAt: photo.taken_at || photo.created_at, author: tripMembers.find(m => m.user_id === photo.uploaded_by)?.display_name, timeNote: photo.taken_at ? "拍攝時間" : "上傳時間" }))
          : cloudRecapPhotos.filter(photo => photo.tripKey === recapOption.key))
      : []),
  ].sort((a, b) => (a.takenAt || "9999").localeCompare(b.takenAt || "9999"));

  if (authPage) {
    const forgot = section === "forgot-password";
    const reset = section === "reset-password";
    return <div className="auth-wrap"><Link href="/" className="brand auth-brand"><span className="brand-mark"><Image src="/logo.png" alt="好碰遊 HOPE TRIP" width={36} height={36} priority/></span><span>好碰遊 <small>HOPE TRIP</small></span></Link><div className="auth-card"><div className="auth-art"><Image className="illus illus-auth" src="/illustrations/auth-welcome.webp" alt="綠色和橘色圖釘揮手歡迎你" width={800} height={800} priority/></div>
      <p className="eyebrow">{forgot ? "FORGOT YOUR PASSWORD" : reset ? "SET A NEW PASSWORD" : section === "login" ? "WELCOME BACK" : "YOUR JOURNEY STARTS HERE"}</p>
      <h1>{forgot ? "忘記密碼了嗎？" : reset ? "設定新密碼" : section === "login" ? "旅伴，歡迎回來！" : "一起展開新旅程"}</h1>
      <p className="muted center">{forgot ? "輸入註冊用的電子郵件，我們寄重設連結給你" : reset ? "輸入新的密碼，之後就能用新密碼登入" : section === "login" ? "登入後繼續整理你們的小旅行" : "建立帳號，把每一趟旅行收進手帳"}</p>
      <form className="stack-form" onSubmit={submitAuth}>
        {!reset && <label>電子郵件<input name="email" required type="email" autoComplete="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="hello@example.com" /></label>}
        {!forgot && <label>{reset ? "新密碼" : "密碼"}<input name="password" required type="password" minLength={8} autoComplete={section === "login" ? "current-password" : "new-password"} placeholder="至少 8 個字元" /></label>}
        {reset && <label>再輸入一次新密碼<input name="password_confirm" required type="password" minLength={8} autoComplete="new-password" placeholder="跟上面一樣" /></label>}
        {section === "register" && <label>暱稱（1–60 字）<input name="display_name" required minLength={1} maxLength={60} autoComplete="nickname" placeholder="大家怎麼稱呼你？" /></label>}
        {authError && <p className="auth-feedback error" role="alert">{authError}</p>}
        {authMessage && <p className="auth-feedback success" role="status">{authMessage}</p>}
        {reset && authReady && !authUserId && !authError && <p className="auth-feedback error" role="alert">還沒驗證重設連結：請先點重設密碼信裡的連結，再回到這一頁設定新密碼。連結失效的話，<Link href="/forgot-password">重新寄一封</Link>。</p>}
        <button className="btn primary full" type="submit" disabled={authLoading}>{authLoading ? "請稍候…" : forgot ? "寄出重設密碼信" : reset ? "設定新密碼" : section === "login" ? "登入好碰遊" : "建立我的帳號"}<ArrowRight size={17}/></button>
        {(section === "login" || section === "register") && <button className="btn secondary full google-btn" type="button" onClick={signInWithGoogle} disabled={authLoading}>使用 Google 登入</button>}
        {section === "login" && <Link className="auth-resend" href="/forgot-password">忘記密碼？</Link>}
        {section === "register" && <button className="auth-resend" type="button" onClick={resendConfirmation} disabled={authLoading}>{authLoading ? "請稍候…" : "已經註冊了？重新寄送確認信"}</button>}
      </form>
      <div className="auth-switch">{section === "login" ? <>還沒有帳號？ <Link href="/register">免費註冊</Link></> : <>已經有帳號了？ <Link href="/login">登入</Link></>}</div>
   <p className="demo-note">{supabaseConfigured ?" 帳號會透過 Supabase Auth 建立與驗證" : ` ${SUPABASE_NOT_CONFIGURED}`}</p>
    </div><Link href="/" className="back-link"><ArrowLeft size={15}/> 回到首頁</Link></div>;
  }

  return <div className="app-frame">
    <aside className={`sidebar ${mobileMenu ? "open" : ""}`}>
      <Link href="/" className="brand"><span className="brand-mark"><Image src="/logo.png" alt="好碰遊 HOPE TRIP" width={36} height={36} priority/></span><span>好碰遊<small>HOPE TRIP</small></span></Link>
      <div className="nav-caption">一起去旅行</div>
      <nav className="side-nav">{navItems.map(({ href, label, icon: Icon }) => <Link key={href} href={href} onClick={() => setMobileMenu(false)} className={`nav-link ${(section === "home" ? href === "/" : href === `/${section}`) ? "selected" : ""}`}><Icon size={18} strokeWidth={1.8}/>{label}{label === "旅行聊天室" && unreadChatCount > 0 && <span className="nav-unread" aria-label={`${unreadChatCount} 則未讀訊息`}>{unreadChatCount > 99 ? "99+" : unreadChatCount}</span>}</Link>)}</nav>
      <div className="sidebar-trip"><div className="sidebar-trip-top"><span className="mini-emoji">{activeTrip.emoji}</span><span className="live-dot"/></div><p>最近的小旅行</p><strong>{activeTrip.name}</strong><span>{activeTrip.source === "supabase" ? "雲端旅行空間" : isTemplateTrip(activeTrip) ? "範例模板（不是你的旅行）" : "本機旅行副本"}</span><Link href={`/trip/${activeTrip.id}`}>打開旅行空間 <ArrowRight size={14}/></Link></div>
      <div className="sidebar-bottom"><Link href="/profile" className={`nav-link ${section === "profile" ? "selected" : ""}`}><AvatarImg className="sidebar-avatar" src={avatarUrl ?? (avatar.startsWith("data:image/") ? avatar : null)} fallback={avatar.startsWith("data:image/") ? "🌼" : avatar}/>個人資料</Link><div className="demo-label"><span/>{cloudMode ? "雲端旅行模式" : "Demo 展示模式"}</div></div>
    </aside>

    <main className="main-area">
      <header className="topbar"><button className="icon-button mobile-menu-button" onClick={() => setMobileMenu(!mobileMenu)} aria-label="開啟導覽"><Menu size={21}/></button><div className="crumb">好碰遊 <span>/</span> <b>{title}</b></div><div className="top-actions"><button className="icon-button" onClick={toggleSound} aria-label={soundOn ? "關閉音效" : "開啟音效"} title={soundOn ? "音效：開" : "音效：關"}>{soundOn ? <Volume2 size={19}/> : <VolumeX size={19}/>}</button><div className="notification-wrap" ref={notificationRef}><button className="icon-button notification" onClick={() => setNotificationsOpen(open => !open)} aria-label={myInvitations.length ? `通知，有 ${myInvitations.length} 份旅行邀請` : "通知"} aria-haspopup="dialog" aria-expanded={notificationsOpen}><Bell size={19}/>{myInvitations.length > 0 && <span className="notification-badge">{myInvitations.length}</span>}</button>{notificationsOpen && <div className="notification-panel" role="dialog" aria-label="通知"><div className="notification-head"><b>通知</b><button className="icon-button" onClick={() => setNotificationsOpen(false)} aria-label="關閉通知"><X size={16}/></button></div>{!authUserId ? <div className="notification-empty"><span>🔔</span><p>登入後就可以在這裡查看旅行邀請通知。</p><Link className="btn primary" href="/login" onClick={() => setNotificationsOpen(false)}>前往登入</Link></div> : myInvitationsLoading ? <p className="notification-note">正在查看寄給你的邀請…</p> : myInvitationsError ? <p className="auth-feedback error" role="alert">{myInvitationsError}</p> : myInvitations.length ? <div className="notification-list">{myInvitations.map(invitation => <div className="notification-item" key={invitation.invitation_id}><b>{invitation.trip_name}</b><span>{invitation.owner_name} 邀請你一起出發{invitation.destination ? ` · ${invitation.destination}` : ""}</span><div className="notification-actions"><button className="btn primary" disabled={invitationActionId !== null} onClick={() => acceptTripInvitation(invitation.invitation_id)}>{invitationActionId === invitation.invitation_id ? "處理中…" : "接受邀請"}</button><button className="btn secondary" disabled={invitationActionId !== null} onClick={() => declineTripInvitation(invitation.invitation_id)}>婉拒</button></div></div>)}</div> : <div className="notification-empty"><span>🌱</span><p>目前沒有新通知。朋友邀請你一起出發時，會顯示在這裡。</p></div>}{authUserId && ownerInvitations.length > 0 && <div className="notification-sent"><b>你發出的待接受邀請</b>{ownerInvitations.map(invitation => <span key={invitation.invitation_id}>{invitation.invitee_email} · 待接受 <button type="button" className="cloud-action danger" disabled={invitationActionId !== null} onClick={() => cancelInvitation(invitation.invitation_id)}>取消邀請</button></span>)}</div>}</div>}</div><Link href="/profile" className="user-chip"><AvatarImg className="avatar" src={avatarUrl ?? (avatar.startsWith("data:image/") ? avatar : null)} fallback={avatar.startsWith("data:image/") ? "🌼" : avatar}/><span>嗨，{profileDisplayName || "旅伴"}</span><ChevronDown size={14}/></Link></div></header>
      {mobileMenu && <button className="mobile-scrim" onClick={() => setMobileMenu(false)} aria-label="關閉導覽"/>}
      <div className="page-content page-enter" key={pathname}>
        {section === "home" && <Dashboard displayName={profileDisplayName} trips={visibleTrips} onCreate={openTripCreator} invitations={myInvitations} invitationsLoading={myInvitationsLoading} invitationsError={myInvitationsError} onAcceptInvitation={acceptTripInvitation} onDeclineInvitation={declineTripInvitation} invitationActionId={invitationActionId} />}
        {section === "trips" && <TripsPage trips={visibleTrips} onCreate={openTripCreator} canCreate={authReady && Boolean(authUserId)} authReady={authReady} loading={cloudTripsLoading} error={cloudTripsError} onUseTemplate={useTemplate} copyingTemplateId={copyingTemplateId} signedIn={Boolean(authUserId)} canManage={canManageTrip} onSettings={openTripSettings} onDelete={openDeleteTrip} />}
        {section === "trip" && <TripPage trip={activeTrip} members={tripRosterReady ? tripMembers : []} membersLoading={Boolean(currentTripId) && (!tripRosterReady || tripMembersLoading)} membersError={tripRosterReady ? tripMembersError : ""} isOwner={isTripOwner} invitations={tripRosterReady && isTripOwner ? ownerInvitations : []} invitationsError={tripRosterReady && isTripOwner ? ownerInvitationsError : ""} onInvite={() => { setInviteError(""); setInviteEmail(""); setLastInvitedEmail(""); setModal("invite"); }} onOpenItinerary={() => { if (typeof activeTrip.id === "number") setDemoTripId(activeTrip.id); router.push("/itinerary"); }} onUseTemplate={useTemplate} copyingTemplateId={copyingTemplateId} onOpenRecap={() => openRecap(activeTrip)} onSettings={() => openTripSettings(activeTrip)} onDelete={() => openDeleteTrip(activeTrip)} onChangeStatus={changeTripStatus} statusSaving={statusSaving} canManage={canManageTrip(activeTrip)} currentUserId={authUserId} memberSaving={memberSaving} onLeave={leaveTrip} onRemoveMember={removeMember} onCancelInvitation={cancelInvitation} invitationActionId={invitationActionId}
          spots={activeTrip.source === "supabase"
            ? (cloudPlans.tripId === String(activeTrip.id) ? cloudPlans.items : []).map(plan => ({ name: plan.title, date: plan.visit_date, time: timeLabel(plan.start_time), address: plan.address, latitude: plan.latitude, longitude: plan.longitude }))
            : plans.filter(plan => (plan.tripId ?? 1) === Number(activeTrip.id)).map(plan => ({ name: plan.name, date: addDays(activeTrip.start || todayLocal(), plan.day - 1), time: plan.time, address: plan.place, latitude: plan.latitude, longitude: plan.longitude }))}
          toast={showToast} onPublishTemplate={publishSharedTemplate} />}
        {section === "itinerary" && (cloudMode
          ? <CloudItineraryPage trip={activeTrip} cloudTrips={cloudTrips} onSelectTrip={setSelectedTripId} plans={cloudPlans.tripId === currentTripId ? cloudPlans.items : []} loading={cloudPlans.tripId !== currentTripId || cloudPlans.loading} error={cloudPlans.tripId === currentTripId ? cloudPlans.error : ""} date={cloudPlanDate} setDate={setCloudPlanDate} saving={cloudSaving} onAdd={() => { setEditingPlan(null); openCloudModal("cloud-plan"); }} onEdit={plan => { setEditingPlan(plan); openCloudModal("cloud-plan"); }} onDelete={deleteCloudPlan} onReorder={reorderCloudPlans} favoriteCount={favoriteSpots.length} onOpenFavorites={() => setModal("favorite-picker")}/>
          : <><DemoModeNote authReady={authReady} signedIn={Boolean(authUserId)} feature="行程管理"/><ItineraryPage trip={trips.find(t => Number(t.id) === demoTripId && t.source !== "supabase") ?? starterTrips[0]} demoTrips={trips.filter(trip => trip.source !== "supabase")} onSelectTrip={(id) => { setDemoTripId(id); setActiveDay(1); }} plans={plans.filter(item => (item.tripId ?? 1) === demoTripId && item.day === activeDay)} day={activeDay} setDay={setActiveDay} onAdd={() => setModal("itinerary")} onReorder={reorderDemoPlans} toast={showToast} favoriteCount={favoriteSpots.length} onOpenFavorites={() => setModal("favorite-picker")}/></>)}
        {section === "expenses" && (cloudMode
          ? <CloudExpensesPage trip={activeTrip} cloudTrips={cloudTrips} onSelectTrip={setSelectedTripId} expenses={cloudExpenses.tripId === currentTripId ? cloudExpenses.items : []} shares={cloudShares} members={tripRosterReady ? tripMembers : []} membersLoading={!tripRosterReady || tripMembersLoading} loading={cloudExpenses.tripId !== currentTripId || cloudExpenses.loading} error={cloudExpenses.tripId === currentTripId ? cloudExpenses.error : ""} saving={cloudSaving} onAdd={() => { setEditingExpense(null); openCloudModal("cloud-expense"); }} onEdit={expense => { setEditingExpense(expense); openCloudModal("cloud-expense"); }} onDelete={deleteCloudExpense} toast={showToast} />
          : <><DemoModeNote authReady={authReady} signedIn={Boolean(authUserId)} feature="共同記帳"/><ExpensesPage expenses={expenses} members={members} total={totalExpense} trip={activeTrip} onAdd={() => { setEditingDemoExpense(null); setModal("expense"); }} onEdit={item => { setEditingDemoExpense(item); setModal("expense"); }} onDelete={deleteDemoExpense} toast={showToast} /></>)}
        {section === "album" && (cloudMode
          ? <CloudAlbumPage trip={activeTrip} cloudTrips={cloudTrips} onSelectTrip={setSelectedTripId} photos={cloudPhotos.tripId === currentTripId ? cloudPhotos.items : []} loading={cloudPhotos.tripId !== currentTripId || cloudPhotos.loading} error={cloudPhotos.tripId === currentTripId ? cloudPhotos.error : ""} members={tripRosterReady ? tripMembers : []} currentUserId={authUserId} saving={stage2Saving} onUpload={uploadCloudPhotos} onDelete={deleteCloudPhoto} onCaption={savePhotoCaption} />
          : <><DemoModeNote authReady={authReady} signedIn={Boolean(authUserId)} feature="旅行相簿"/><AlbumPage photos={savedPhotos} photoMeta={photoMeta} trip={activeTrip} onUpload={addPhotos} /></>)}
        {section === "diary" && (cloudMode
          ? <CloudDiaryPage trip={activeTrip} cloudTrips={cloudTrips} onSelectTrip={setSelectedTripId} diaries={cloudDiaries.tripId === currentTripId ? cloudDiaries.items : []} members={tripRosterReady ? tripMembers : []} loading={cloudDiaries.tripId !== currentTripId || cloudDiaries.loading} error={cloudDiaries.tripId === currentTripId ? cloudDiaries.error : ""} saving={cloudSaving} onAdd={() => { setEditingDiary(null); openCloudModal("cloud-diary"); }} onEdit={diary => { setEditingDiary(diary); openCloudModal("cloud-diary"); }} onDelete={deleteCloudDiary} />
          : <><DemoModeNote authReady={authReady} signedIn={Boolean(authUserId)} feature="旅行日記"/><DiaryPage diaries={diaries} onAdd={() => setModal("diary")} /></>)}
        {section === "chat" && (cloudMode
          ? <CloudChatPage trip={activeTrip} cloudTrips={cloudTrips} onSelectTrip={setSelectedTripId} messages={cloudMessages.tripId === currentTripId ? cloudMessages.items : []} loading={cloudMessages.tripId !== currentTripId || cloudMessages.loading} error={cloudMessages.tripId === currentTripId ? cloudMessages.error : ""} members={tripRosterReady ? tripMembers : []} currentUserId={authUserId} text={chatText} setText={setChatText} onSend={sendCloudMessage} sending={chatSending} reactions={cloudReactions} onSendFile={sendCloudChatFile} onSendImages={sendCloudChatImages} onSendLocation={sendCloudLocation} onToggleReaction={toggleCloudReaction} onDelete={deleteCloudMessage} onEdit={editCloudMessage} toast={showToast} />
          : <><DemoModeNote authReady={authReady} signedIn={Boolean(authUserId)} feature="旅伴聊天室"/><ChatPage messages={messages} text={chatText} setText={setChatText} onSend={sendMessage} toast={showToast} onSendFile={sendDemoChatFile} onSendImages={sendDemoChatImages} onSendLocation={sendDemoLocation} onToggleReaction={toggleDemoReaction} onDelete={deleteDemoMessage} onEdit={editDemoMessage} /></>)}
    {section ==="community" && <CommunityPage posts={posts} cloudPosts={cloudPosts} favoriteKeys={favoriteKeys} favoriteCount={favoriteSpots.length} signedIn={Boolean(authUserId)} supabaseConfigured={supabaseConfigured} onAdd={() => { setEditingPost(null); setEditingDemoPost(null); if (authUserId) setModal("post"); else router.push("/login"); }} onLike={id => setPosts(posts.map(p => p.id === id ? {...p, liked: !p.liked} : p))} onToggleFavorite={toggleFavoriteSpot} currentUserId={authUserId} deletingPost={deletingPost} onDeletePost={deleteCloudPost} onDeleteDemoPost={id => { setPosts(posts.filter(p => p.id !== id)); showToast("貼文已刪除"); }}
      onEditPost={post => { setEditingDemoPost(null); setEditingPost(post); setModal("post"); }}
      onEditDemoPost={post => { setEditingPost(null); setEditingDemoPost(post); setModal("post"); }}
      onApplySharedTemplate={applySharedTemplate} toast={showToast} />}
        {section === "templates" && <TemplatesPage onUseTemplate={useTemplate} copyingTemplateId={copyingTemplateId} signedIn={Boolean(authUserId)} onOpenRecap={openRecap} />}
        {section === "recap" && <RecapPage trip={recapTrip} options={recapOptions} selectedKey={recapOption.key} onSelect={(key) => { setRecapTripKey(key); try { localStorage.setItem("hope-trip-recap-trip", key); } catch { /* 忽略 */ } const opt = recapOptions.find(o => o.key === key); if (opt?.trip.source === "supabase") setSelectedTripId(String(opt.trip.id)); else if (opt && typeof opt.trip.id === "number") setDemoTripId(opt.trip.id); }} spots={recapSpots} expenseTotal={recapExpenseTotal} settlement={recapSettlement} photos={recapPhotos} toast={showToast} />}
        {section === "profile" && <ProfilePage avatar={avatar} avatarUrl={avatarUrl} avatarSaving={avatarSaving} signedIn={Boolean(authUserId)} displayName={profileDisplayName} onUploadAvatar={uploadAvatar} onRemoveAvatar={removeAvatar} onSaveName={saveDisplayName} nameSaving={nameSaving} bio={profileBio} onSaveBio={saveBio} bioSaving={bioSaving} toast={showToast} onSignOut={signOut} onInvitations={() => setNotificationsOpen(true)} favorites={favoriteSpots} onRemoveFavorite={toggleFavoriteSpot} />}
        {!["home", "trips", "trip", "itinerary", "expenses", "album", "diary", "chat", "community", "templates", "recap", "profile"].includes(section) && (
          <div className="empty-state not-found-state">
            <span className="not-found-emoji"><Compass size={44}/></span>
            <b>找不到這個頁面</b>
            <span>這個角落還沒被探索，先回首頁看看小旅行吧！</span>
            <Link className="btn primary" href="/">回到首頁</Link>
          </div>
        )}
      </div>
    </main>

    {["trip", "itinerary", "expenses", "album", "diary", "chat", "recap"].includes(section) && <nav className="trip-quickbar" aria-label="旅行快捷列">
      <Link href="/itinerary" className={section === "itinerary" ? "active" : ""}><Compass size={18}/>行程</Link>
      <Link href="/album" className={section === "album" ? "active" : ""}><Album size={18}/>相簿</Link>
      <Link href="/expenses" className={section === "expenses" ? "active" : ""}><Wallet size={18}/>記帳</Link>
      <Link href="/chat" className={section === "chat" ? "active" : ""}><MessageCircle size={18}/>聊天</Link>
      <Link href="/diary" className={section === "diary" ? "active" : ""}><BookOpen size={18}/>日記</Link>
      <button type="button" onClick={() => openRecap(activeTrip)} className={section === "recap" ? "active" : ""}><Camera size={18}/>回顧</button>
    </nav>}
    <nav className="mobile-nav">{navItems.slice(0, 5).map(({ href, label, icon: Icon }) => <Link key={href} href={href} className={(section === "home" ? href === "/" : href === `/${section}`) ? "active" : ""}><Icon size={20}/><span>{label === "我的旅行" ? "旅行" : label === "行程管理" ? "行程" : label === "共同記帳" ? "記帳" : label === "旅行相簿" ? "相簿" : "首頁"}</span></Link>)}</nav>
    {toast && <div className="toast" role="status" aria-live="polite"><span><Check size={14}/></span>{toast}</div>}
    {modal && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !tripSaving && !inviteSaving && !cloudSaving && !styleSaving && !deleteSaving) setModal(""); }}><div className="modal-card" role="dialog" aria-modal="true"><button className="modal-close" onClick={() => !tripSaving && !inviteSaving && !cloudSaving && !styleSaving && !deleteSaving && setModal("")} aria-label="關閉" disabled={tripSaving || inviteSaving || cloudSaving || styleSaving || deleteSaving}><X size={19}/></button>{modal === "trip" ? <CreateTripForm onSubmit={submitTrip} saving={tripSaving} error={tripError}/> : modal === "trip-settings" && settingsTrip ? <TripSettingsForm key={String(settingsTrip.id)} trip={settingsTrip} onSubmit={submitTripSettings} saving={styleSaving} error={styleError} onDelete={() => openDeleteTrip(settingsTrip)}/> : modal === "trip-delete" && deleteTarget ? <DeleteTripForm key={String(deleteTarget.id)} trip={deleteTarget} onConfirm={deleteTrip} onCancel={() => { setModal(""); setDeleteTarget(null); }} saving={deleteSaving} error={deleteError}/> : modal === "invite" ? <InviteForm email={inviteEmail} setEmail={setInviteEmail} onSubmit={submitInvite} saving={inviteSaving} error={inviteError} tripName={activeTrip.name} lastInvitedEmail={lastInvitedEmail} onCopyMessage={() => copyInviteMessage(activeTrip.name, lastInvitedEmail || inviteEmail.trim())}/> : modal === "cloud-plan" ? <CloudPlanForm plan={editingPlan} defaultDate={cloudPlanDate || activeTrip.start || todayLocal()} onSubmit={submitCloudPlan} saving={cloudSaving} error={cloudFormError}/> : modal === "cloud-expense" ? <CloudExpenseForm key={editingExpense?.id ?? "new"} expense={editingExpense} shareMemberIds={editingExpense ? cloudShares.filter(share => share.expense_id === editingExpense.id).map(share => share.user_id) : []}
          shareAmounts={editingExpense ? Object.fromEntries(cloudShares.filter(share => share.expense_id === editingExpense.id).map(share => [share.user_id, share.share_amount_twd])) : {}} members={tripRosterReady ? tripMembers : []} currentUserId={authUserId} onSubmit={submitCloudExpense} saving={cloudSaving} error={cloudFormError}/> : modal === "cloud-diary" ? <CloudDiaryForm diary={editingDiary} defaultDate={activeTrip.start || todayLocal()} onSubmit={submitCloudDiary} saving={cloudSaving} error={cloudFormError}/> : modal === "favorite-picker" ? <FavoritePicker favorites={favoriteSpots} saving={cloudSaving} onPick={addFavoriteToItinerary} onRemove={toggleFavoriteSpot}/> : <ModalForm type={modal} expense={editingDemoExpense} postInitial={editingPost ? { place: editingPost.place_name, description: editingPost.description, category: editingPost.category || "景點", categories: postCategories(editingPost), address: editingPost.address, region: editingPost.region || "", latitude: editingPost.latitude, longitude: editingPost.longitude, images: editingPost.image_urls?.length ? editingPost.image_urls : editingPost.image_url ? [editingPost.image_url] : [] } : editingDemoPost ? { place: editingDemoPost.place, description: editingDemoPost.description, category: editingDemoPost.category, categories: postCategories(editingDemoPost), address: editingDemoPost.address, region: editingDemoPost.region, latitude: editingDemoPost.latitude, longitude: editingDemoPost.longitude, images: editingDemoPost.images } : null} onTrip={submitTrip} onExpense={submitExpense} onDiary={submitDiary} onPlan={submitPlan} onPost={authUserId && supabaseConfigured ? submitCloudPost : submitPost} />}</div></div>}
  </div>;
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) { return <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="muted">{description}</p></div>{action}</div>; }
function Button({ children, onClick, secondary = false }: { children: ReactNode; onClick: () => void; secondary?: boolean }) { return <button onClick={onClick} className={`btn ${secondary ? "secondary" : "primary"}`}>{children}</button>; }
function TripCover({ trip, small = false }: { trip: Trip; small?: boolean }) { return <div className={`trip-cover ${trip.tone} ${small ? "small" : ""}`} style={{ backgroundImage: coverBackground(trip.cover, trip.place, "linear-gradient(180deg, transparent, rgba(43,56,48,.36))", trip.coverUrl) }}><span className="cover-place"><MapPin size={13}/>{trip.place}</span><span className="cover-sticker">{trip.emoji}</span></div>; }
function Dashboard({ displayName, trips, onCreate, invitations, invitationsLoading, invitationsError, onAcceptInvitation, onDeclineInvitation, invitationActionId }: { displayName: string; trips: Trip[]; onCreate: () => void; invitations: MyTripInvitation[]; invitationsLoading: boolean; invitationsError: string; onAcceptInvitation: (id: string) => void; onDeclineInvitation: (id: string) => void; invitationActionId: string | null }) {
  const ownTrips = trips.filter(trip => !isTemplateTrip(trip));
  const shownTrips = (ownTrips.length ? ownTrips : starterTrips).slice(0, 3);
  const recentTrips = [...ownTrips].sort((a, b) => (b.end || b.start || "").localeCompare(a.end || a.start || "")).slice(0, 2);
  return <>
  <section className="welcome-banner"><div className="welcome-copy"><span className="sun-tag"><Sun size={14}/> 今天也適合出發</span><h1>嗨，{displayName ||"旅伴"} <span className="welcome-hand"><Hand size={30}/></span><br/>準備好下一趟旅行了嗎？</h1><p>把想去的地方、想吃的美食，<br className="desktop-break"/>和喜歡的人一起慢慢收進手帳裡。</p><Button onClick={onCreate}><Plus size={17}/> 建立新旅行</Button></div><div className="welcome-art"><Image className="illus illus-wide" src="/illustrations/home-hero.webp" alt="綠色和橘色圖釘站在地圖上準備旅行" width={1200} height={675} priority sizes="(max-width: 760px) 90vw, 480px"/></div><div className="banner-sparkle sparkle-a"></div><div className="banner-sparkle sparkle-b"></div></section>
    <section className="section-block"><div className="section-heading"><div><p className="eyebrow">YOUR NEXT ADVENTURE</p><h2>{ownTrips.length ? "即將開始的小旅行" : "範例旅行模板"} <span className="hand-underline"><Sparkles size={16}/></span></h2></div><Link className="text-link" href="/trips">所有旅行 <ArrowRight size={15}/></Link></div><div className="trip-grid">{shownTrips.map((trip, i) => <Link href={`/trip/${trip.id}`} key={trip.id} className={`trip-card ${i === 0 ? "featured" : ""}`}><TripCover trip={trip}/><div className="trip-card-body"><div className="trip-card-title"><h3>{trip.name}</h3><span className={`trip-source ${trip.source === "supabase" ? "cloud" : "demo"}`}>{trip.source === "supabase" ? "雲端" : isTemplateTrip(trip) ? "範例模板" : "本機副本"}</span></div><p className="trip-meta"><CalendarDays size={14}/>{trip.dates}</p><div className="trip-card-foot"><span><Users size={14}/>{trip.people} 位旅伴</span><span className={`status-pill ${tripStatus(trip).cls}`}>{tripStatus(trip).label}</span></div></div></Link>)}{shownTrips.length === 0 && <div className="empty-state"><Image className="illus illus-empty" src="/illustrations/empty-trip.webp" alt="背著背包看地圖的橘色圖釘" width={800} height={800} loading="lazy" sizes="180px"/><b>還沒有旅行</b><span>建立一趟小旅行，開始邀請朋友吧！</span></div>}</div></section>
  <div className="dashboard-bottom"><section className="recent-card"><div className="section-heading compact"><div><p className="eyebrow">MEMORIES TOGETHER</p><h2>最近旅行紀錄</h2></div><Link className="text-link" href="/trips">查看全部 <ArrowRight size={15}/></Link></div>{recentTrips.length ? recentTrips.map(trip => <Link className="memory-row" href={`/trip/${trip.id}`} key={trip.id}><div className="memory-photo" style={trip.coverUrl ? { backgroundImage: `url("${trip.coverUrl}")` } : { backgroundImage: `url("${imageFor(trip.place)}")` }}><Leaf size={22}/></div><div className="memory-copy"><span className="memory-date">{trip.dates}</span><b>{trip.name}</b><span>{trip.place} · {tripStatus(trip).label}</span></div><div className="memory-count"><Users size={15}/> {trip.people} 位旅伴</div></Link>) : <p className="muted">還沒有自己的旅行紀錄。建立一趟旅行，或從範例模板複製開始，這裡就會出現你的紀錄。</p>}
</section><aside className="invite-card"><div className="invite-icon"><Bell size={19}/></div><span className="eyebrow">TRIP INVITATIONS</span><h3>旅行邀請</h3>{invitationsLoading ? <p>正在查看寄給你的邀請…</p> : invitationsError ? <p className="auth-feedback error" role="alert">{invitationsError}</p> : invitations.length ? <div className="dashboard-invitations">{invitations.map(invitation => <div className="dashboard-invitation" key={invitation.invitation_id}><b>{invitation.trip_name}</b><span>{invitation.owner_name} 邀請你一起出發</span><div className="notification-actions"><button className="btn primary" disabled={invitationActionId !== null} onClick={() => onAcceptInvitation(invitation.invitation_id)}>接受邀請</button><button className="btn secondary" disabled={invitationActionId !== null} onClick={() => onDeclineInvitation(invitation.invitation_id)}>婉拒</button></div></div>)}</div> : <p>目前沒有待接受的邀請。朋友邀請你一起出發時，會顯示在這裡。</p>}<div className="invite-doodle"></div></aside></div>
    <div className="demo-disclaimer"><Sparkles size={14}/> 標示「雲端」的是你的旅行；標示「範例模板」的是內建範例，不是你的旅行，可到<Link href="/templates">範例模板</Link>一鍵複製成自己的。</div>
  </>;
}
function TripsPage({ trips, onCreate, canCreate, authReady, loading, error, onUseTemplate, copyingTemplateId, signedIn, canManage, onSettings, onDelete }: { trips: Trip[]; onCreate: () => void; canCreate: boolean; authReady: boolean; loading: boolean; error: string; onUseTemplate: (trip: Trip) => void; copyingTemplateId: number | null; signedIn: boolean; canManage: (trip: Trip) => boolean; onSettings: (trip: Trip) => void; onDelete: (trip: Trip) => void }) {
  const [query, setQuery] = useState("");
  const [tripFilter, setTripFilter] = useState<"all" | "upcoming" | "memories">("all");
  const ownTrips = trips.filter(trip => !isTemplateTrip(trip));
  const filteredTrips = ownTrips.filter(trip =>
    (tripFilter === "all" || (tripFilter === "memories" ? tripStatus(trip).label === "已結束" : tripStatus(trip).label !== "已結束")) &&
    (trip.name.toLowerCase().includes(query.trim().toLowerCase()) ||
    trip.place.toLowerCase().includes(query.trim().toLowerCase())));
  const createAction = canCreate
    ? <Button onClick={onCreate}><Plus size={17}/> 建立新旅行</Button>
    : authReady
      ? <Link className="btn secondary" href="/login">登入後建立旅行 <ArrowRight size={16}/></Link>
      : <button className="btn secondary" disabled>確認登入狀態…</button>;
  return <>
    <PageHeading eyebrow="YOUR TRAVEL NOTEBOOK" title="我的旅行" description="每一趟旅行，都是和朋友一起寫下的故事。" action={createAction}/>
    {loading && <p className="trip-load-message" role="status">正在讀取你在 Supabase 的旅行…</p>}
    {error && <p className="auth-feedback error trip-load-error" role="alert">{error}</p>}
    <div className="filter-row"><button type="button" className={`filter-chip ${tripFilter === "all" ? "active" : ""}`} onClick={() => setTripFilter("all")}>我的旅行 <span>{ownTrips.length}</span></button><button type="button" className={`filter-chip ${tripFilter === "upcoming" ? "active" : ""}`} onClick={() => setTripFilter("upcoming")}>即將出發</button><button type="button" className={`filter-chip ${tripFilter === "memories" ? "active" : ""}`} onClick={() => setTripFilter("memories")}>旅行回憶</button><div className="search-box"><Search size={16}/><input placeholder="搜尋旅行或目的地" value={query} onChange={e => setQuery(e.target.value)} aria-label="搜尋旅行"/></div></div>
    <div className="trip-grid all-trips">{filteredTrips.map((trip) => <div key={trip.id} className="trip-card" data-name={trip.name}><Link href={`/trip/${trip.id}`} className="trip-card-link"><TripCover trip={trip}/><div className="trip-card-body"><div className="trip-card-title"><h3>{trip.name}</h3><span className={`trip-source ${trip.source === "supabase" ? "cloud" : "demo"}`}>{trip.source === "supabase" ? "雲端" : "本機副本"}</span></div><p className="trip-meta"><CalendarDays size={14}/>{trip.dates}</p><p className="trip-description">{trip.description}</p><div className="trip-card-foot"><span><Users size={14}/>{trip.people} 位旅伴</span><span className={`status-pill ${tripStatus(trip).cls}`}>{tripStatus(trip).label}</span></div></div></Link>{canManage(trip) && <div className="trip-card-actions"><button type="button" className="trip-card-action" onClick={() => onSettings(trip)}><Settings size={15}/> 旅行設置</button><button type="button" className="trip-card-action danger" onClick={() => onDelete(trip)}><Trash2 size={15}/> 刪除旅行</button></div>}</div>)}{filteredTrips.length === 0 && !loading && <div className="empty-state"><Image className="illus illus-empty" src="/illustrations/empty-trip.webp" alt="背著背包看地圖的橘色圖釘" width={800} height={800} loading="lazy" sizes="180px"/><b>{query || tripFilter !== "all" ? "找不到符合的旅行" : "還沒有自己的旅行"}</b><span>{query ? "換個關鍵字找找看，或建立一趟新的小旅行。" : "建立一趟，或從下方範例模板一鍵複製開始！"}</span></div>}</div>
    <section className="template-section" id="templates"><div className="section-heading"><div><p className="eyebrow">EXAMPLE TEMPLATES</p><h2>範例旅行模板</h2></div><Link className="text-link" href="/templates">看全部模板 <ArrowRight size={15}/></Link></div>
    <p className="template-note">下面三趟是內建範例，<b>不是你的旅行</b>。點「用這個模板建立我的旅行」，就會複製一份屬於你的行程。</p>
    <div className="template-grid">{starterTrips.map(trip => <TemplateCard key={trip.id} trip={trip} onUseTemplate={onUseTemplate} copying={copyingTemplateId === Number(trip.id)} signedIn={signedIn} compact />)}</div></section>
  </>;
}
function TripPage({ trip, members, membersLoading, membersError, isOwner, invitations, invitationsError, onInvite, onOpenItinerary, onUseTemplate, copyingTemplateId, onOpenRecap, onSettings, onDelete, onChangeStatus, statusSaving, canManage, currentUserId, memberSaving, onLeave, onRemoveMember, onCancelInvitation, invitationActionId, spots, toast, onPublishTemplate }: { trip: Trip; members: TripMember[]; membersLoading: boolean; membersError: string; isOwner: boolean; invitations: OwnerTripInvitation[]; invitationsError: string; onInvite: () => void; onOpenItinerary: () => void; onUseTemplate: (trip: Trip) => void; copyingTemplateId: number | null; onOpenRecap: () => void; onSettings: () => void; onDelete: () => void; onChangeStatus: (trip: Trip, next: "planned" | "ongoing" | "ended") => void; statusSaving: boolean; canManage: boolean; currentUserId: string | null; memberSaving: boolean; onLeave: () => void; onRemoveMember: (member: TripMember) => void;
  onCancelInvitation: (id: string) => void; invitationActionId: string | null;
  spots: NextSpot[]; toast: (s: string) => void; onPublishTemplate: (trip: Trip) => void }) {
  const cloudTrip = trip.source === "supabase";
  const template = isTemplateTrip(trip);
  const status = tripStatus(trip); const ended = status.key === "ended";
  return <><div className="detail-cover" style={{ backgroundImage: coverBackground(trip.cover, trip.place, "linear-gradient(90deg, rgba(39,52,45,.72), rgba(39,52,45,.05))", trip.coverUrl) }}><Link href="/trips" className="cover-back"><ArrowLeft size={16}/> 我的旅行</Link><div className="detail-cover-copy"><span className="status-pill soon">{cloudTrip ? "雲端旅行空間" : template ? "範例模板 · 不是你的旅行" : "本機旅行副本"}</span><h1>{trip.emoji} {trip.name}</h1><p><MapPin size={16}/>{trip.place} <span>·</span> <CalendarDays size={16}/>{trip.dates}</p></div><div className="cover-actions">{canManage && <button className="cover-share" onClick={onSettings}><Settings size={15}/> 旅行設置</button>}{cloudTrip && isOwner && <button className="cover-share" onClick={onInvite}><Share2 size={16}/> 邀請朋友加入</button>}</div></div><div className="trip-detail-grid"><div><section className="detail-panel"><div className="panel-heading"><div><p className="eyebrow">OUR LITTLE PLAN</p><h2>旅行小檔案</h2></div></div><p className="detail-description">{trip.description}</p><div className="detail-stats"><div><span>{template ? "建議旅伴" : "旅伴"}</span><b><Users size={16}/> {cloudTrip ? members.length : trip.people} 位</b></div><div><span>旅行日期</span><b><CalendarDays size={16}/> {trip.dates || "尚未設定"}</b></div><div><span>旅程狀態</span><b><span className="status-dot"/> {status.label}</b></div></div>{canManage && !template && <div className="trip-status-row">
        {status.key === "planned" && <ConfirmButton label="開始這趟旅行" confirmLabel="確定開始？" saving={statusSaving} onConfirm={() => onChangeStatus(trip, "ongoing")} className="btn primary"/>}
        {status.key === "ongoing" && <ConfirmButton label="結束這趟旅行" confirmLabel="確定結束？會跳到回顧與結算" saving={statusSaving} onConfirm={() => onChangeStatus(trip, "ended")} className="btn primary"/>}
        {status.key === "ended" && <><p className="muted">這趟旅行已結束。相簿回放和款項結算在回顧頁；結束後仍可補記帳、補相簿。</p>
          <button type="button" className="btn primary" onClick={onOpenRecap}>看回顧與結算</button>
          <ConfirmButton label="重新開啟旅行" confirmLabel="確定重新開啟？" saving={statusSaving} onConfirm={() => onChangeStatus(trip, "ongoing")} className="btn secondary"/></>}
      </div>}
      {canManage && <div className="trip-manage-row"><button type="button" className="btn secondary" onClick={onSettings}><Settings size={15}/> 旅行設置（改名稱／日期／背景）</button><button type="button" className="btn danger-outline" onClick={onDelete}><Trash2 size={15}/> 刪除這趟旅行</button></div>}</section><section className="detail-panel"><div className="panel-heading"><div><p className="eyebrow">YOUR TRAVEL BUDDIES</p><h2>這次一起出發</h2></div>{cloudTrip && isOwner && <button className="btn primary invite-friend-btn" onClick={onInvite}>+ 邀請朋友</button>}</div>{template ? <><p className="muted">這是內建範例模板，沒有連結雲端成員。喜歡這趟行程的話，一鍵複製成你的旅行吧！</p><button className="btn primary" onClick={() => onUseTemplate(trip)} disabled={copyingTemplateId !== null}>{copyingTemplateId === Number(trip.id) ? "正在複製模板…" : "用這個模板建立我的旅行"}</button></> : !cloudTrip ? <p className="muted">這是本機旅行副本，只存在這台裝置的瀏覽器。</p> : membersLoading ? <p className="trip-load-message">正在讀取旅伴名單…</p> : membersError ? <p className="auth-feedback error" role="alert">{membersError}</p> : members.length ? <div className="member-list">{members.map((member, i) => <div className="member" key={member.user_id}><span className={`member-avatar a${i % 4}`}>{safeImageUrl(member.avatar_url) ? <span role="img" aria-label="旅伴頭像" style={{ backgroundImage: `url("${safeImageUrl(member.avatar_url)}")` }}/> : ["🌼", "🐻", "🐱", "🍀"][i % 4]}</span><b>{member.display_name || "旅伴"}{member.user_id === currentUserId ? "（你）" : ""}</b><span className={`owner-tag ${member.role === "owner" ? "" : "member-tag"}`}>{member.role === "owner" ? "管理者" : "成員"}</span>{isOwner && member.role !== "owner" && member.user_id !== currentUserId && <span className="member-actions"><ConfirmButton label="移除" confirmLabel="確定移除？" saving={memberSaving} onConfirm={() => onRemoveMember(member)}/></span>}</div>)}</div> : <div className="empty-state"><Sprout className="empty-icon" size={30}/><b>目前讀不到成員資料</b><span>請確認你已加入這趟旅行。</span></div>}{cloudTrip && isOwner && <p className="muted invite-help">邀請朋友時輸入他的 Email（還沒註冊也可以先邀請）。網站不會寄 Email，請把網站網址傳給朋友，請他用同一個 Email 註冊登入，再點右上角小鈴鐺接受邀請。</p>}{cloudTrip && isOwner && <div className="pending-invitations"><h3>待接受邀請 <span>{invitations.length}</span></h3>{invitationsError ? <p className="auth-feedback error" role="alert">{invitationsError}</p> : invitations.length ? invitations.map(invitation => <div className="pending-invitation" key={invitation.invitation_id}><div><b>{invitation.invitee_name}</b><span>{invitation.invitee_email}</span></div><small>待接受</small><ConfirmButton label="取消邀請" confirmLabel="確定取消？對方將無法接受" saving={invitationActionId === invitation.invitation_id} onConfirm={() => onCancelInvitation(invitation.invitation_id)}/></div>) : <p className="muted">目前沒有待接受邀請。</p>}</div>}{cloudTrip && !isOwner && !membersLoading && members.some(member => member.user_id === currentUserId) && <div className="leave-trip-row"><p className="muted member-permission-note">你是這趟旅行的成員，可以和旅伴一起規劃。不想參加了也可以退出，之後想回來請管理者再邀請你。</p><ConfirmButton label="退出這趟旅行" confirmLabel="確定退出？" saving={memberSaving} onConfirm={onLeave} className="btn danger-outline"/></div>}</section>
      <NextStopCard spots={spots}/>
      <WeatherCard place={trip.place} latitude={spots.find(s => s.latitude != null)?.latitude} longitude={spots.find(s => s.longitude != null)?.longitude}/>
      <PackingList tripId={String(trip.id)} cloud={cloudTrip} toast={toast}/>
      {!template && <section className="extra-panel"><h3>分享給社群</h3><p className="muted">把這趟旅行的行程發布為模板，別人可以一鍵套用（不會分享成員、記帳與聊天）。</p>
        <button type="button" className="btn primary" onClick={() => onPublishTemplate(trip)}>發布為社群模板</button></section>}
      </div><div className="detail-side"><section className="next-plan-card"><span className="eyebrow">UP NEXT</span><h3>行程正在長大中 <Sprout size={17}/></h3><p>先把期待的景點收進每日行程吧！</p><Button onClick={onOpenItinerary}>前往行程管理 <ArrowRight size={15}/></Button></section><section className="detail-panel quick-links"><p className="eyebrow">TRIP SPACE</p><Link href="/expenses"><Wallet size={17}/> 共同記帳 <ArrowRight size={14}/></Link><Link href="/album"><Album size={17}/> 旅行相簿 <ArrowRight size={14}/></Link><Link href="/chat"><MessageCircle size={17}/> 旅伴聊天室 <ArrowRight size={14}/></Link><button className="quick-link-button" onClick={onOpenRecap}><Camera size={17}/> {ended ? "看旅行回顧" : "產生旅行回顧"} <ArrowRight size={14}/></button></section></div></div></>;
}
// 範例旅行模板：內建三趟與使用者自己的旅行清楚區隔，可瀏覽並一鍵複製。
function TemplateCard({ trip, onUseTemplate, copying, signedIn, compact = false, onOpenRecap }: {
  trip: Trip; onUseTemplate: (trip: Trip) => void; copying: boolean; signedIn: boolean; compact?: boolean; onOpenRecap?: (trip: Trip) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const templatePlans = startPlans.filter(plan => plan.tripId === Number(trip.id))
    .sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
  const days = tripDayCount(trip);
  const distance = routeDistanceKm(templatePlans.map(plan => ({ name: plan.name, date: "", time: plan.time, latitude: plan.latitude, longitude: plan.longitude })));
  const byDay = Array.from({ length: days }, (_, i) => i + 1)
    .map(day => ({ day, spots: templatePlans.filter(plan => plan.day === day) }))
    .filter(group => group.spots.length);
  return <article className="template-card">
    <TripCover trip={trip}/>
    <div className="template-card-body">
      <div className="trip-card-title"><h3>{trip.name}</h3><span className="trip-source demo">範例模板</span></div>
      <p className="trip-meta"><MapPin size={14}/>{trip.place} · <CalendarDays size={14}/>{trip.dates}</p>
      <p className="trip-description">{trip.description}</p>
      <div className="template-meta">
        <span><CalendarRange size={14}/> {days} 天</span><span><MapPin size={14}/> {templatePlans.length} 個景點</span>
        <span><Compass size={14}/> 約 {formatKm(distance)}</span>
        {trip.budgetEstimate ? <span><Wallet size={14}/> 每人預估 NT$ {trip.budgetEstimate.toLocaleString()}</span> : null}
      </div>
      {!compact && expanded && <div className="template-days">
        {byDay.map(group => <div key={group.day} className="template-day">
          <b>Day {group.day} · {shortDate(addDays(trip.start, group.day - 1))}</b>
          {group.spots.map(spot => <div key={spot.id} className="template-spot">
            <span>{spot.time}</span><span>{spot.emoji} {spot.name}</span>
            <a href={mapsUrl(spot.name, spot.place, spot.latitude, spot.longitude)} target="_blank" rel="noopener noreferrer">地圖</a>
          </div>)}
        </div>)}
        <p className="template-budget-note">預估花費為每人粗估（住宿、交通、餐飲），實際依季節與人數調整。</p>
      </div>}
      <div className="template-actions">
        {!compact && <button className="btn secondary" onClick={() => setExpanded(!expanded)}>{expanded ? "收起行程" : "看模板行程"}</button>}
        {compact && <Link className="btn secondary" href="/templates">看模板行程</Link>}
        <button className="btn primary" onClick={() => onUseTemplate(trip)} disabled={copying}>
          {copying ? "正在複製…" : "用這個模板建立我的旅行"}
        </button>
        {onOpenRecap && <button className="btn secondary" onClick={() => onOpenRecap(trip)}>看範例回顧</button>}
      </div>
      <p className="template-copy-note">{signedIn ? "會建立雲端旅行並複製全部景點（含座標），之後可邀請旅伴。" : "未登入會先建立本機副本；登入後複製則存進雲端。"}</p>
    </div>
  </article>;
}
function TemplatesPage({ onUseTemplate, copyingTemplateId, signedIn, onOpenRecap }: {
  onUseTemplate: (trip: Trip) => void; copyingTemplateId: number | null; signedIn: boolean; onOpenRecap: (trip: Trip) => void;
}) {
  return <>
    <PageHeading eyebrow="EXAMPLE TEMPLATES" title="範例旅行模板" description="三趟內建範例行程，不是你的旅行。喜歡哪一趟，一鍵複製成自己的再慢慢改。" />
    <div className="template-note-box"><Sprout size={16}/> 範例模板與「我的旅行」分開存放，不會混在一起。複製後的新旅行完全屬於你，景點、日期都可以再調整。</div>
    <div className="template-grid template-grid-full">
      {starterTrips.map(trip => <TemplateCard key={trip.id} trip={trip} onUseTemplate={onUseTemplate} copying={copyingTemplateId === Number(trip.id)} signedIn={signedIn} onOpenRecap={onOpenRecap} />)}
    </div>
  </>;
}

// 旅行回顧：走了多遠、去了哪裡、花了多少、照片時間軸。
function RecapPage({ trip, options, selectedKey, onSelect, spots, expenseTotal, settlement, photos, toast }: {
  trip: Trip; options: Array<{ key: string; trip: Trip; label: string }>; selectedKey: string;
  onSelect: (key: string) => void; spots: RecapSpot[]; expenseTotal: number | null; settlement: Array<{ from: string; to: string; amount: number }>; photos: RecapPhoto[]; toast: (s: string) => void;
}) {
  const days = tripDayCount(trip) || new Set(spots.map(s => s.date)).size;
  const distance = routeDistanceKm(spots);
  const ended = tripStatus(trip).key === "ended";
  const template = isTemplateTrip(trip);
  const photoTime = (photo: RecapPhoto) => photo.takenAt ? formatPhotoDateTime(photo.takenAt) : "時間未記錄";
  const summary = [
  ` ${trip.name}｜旅行回顧`,
  ` ${trip.dates} · ${days} 天`,
  ` 去了 ${spots.length} 個景點，依景點直線距離估算走了約 ${formatKm(distance)}`,
  expenseTotal !== null ? ` 總花費 NT$ ${expenseTotal.toLocaleString()}` :" 尚無記帳紀錄",
  ` 共有相簿 ${photos.length} 張照片`,
    spots.length ? `足跡：${spots.map(s => s.name).join(" → ")}` : "",
    "— 用好碰遊 HOPE TRIP 整理",
  ].filter(Boolean).join("\n");
  async function copySummary() {
    try {
      await navigator.clipboard.writeText(summary);
   toast("回顧摘要已複製，可以貼給旅伴了");
    } catch {
   toast("複製失敗，請手動選取摘要文字複製");
    }
  }
  async function shareImage() {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1080; canvas.height = 1350;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas");
      ctx.fillStyle = "#edf4e8"; ctx.fillRect(0, 0, 1080, 1350);
      ctx.fillStyle = "#a8d5ba"; ctx.beginPath(); ctx.arc(920, 140, 260, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f4b6a6"; ctx.beginPath(); ctx.arc(120, 1220, 220, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#465b50"; ctx.textAlign = "left";
      ctx.font = "700 34px sans-serif"; ctx.fillText("好碰遊 HOPE TRIP · 旅行回顧", 80, 120);
      ctx.font = "800 72px sans-serif";
      const title = trip.name.length > 12 ? `${trip.name.slice(0, 12)}…` : trip.name;
      ctx.fillText(title, 80, 230);
      ctx.font = "400 38px sans-serif"; ctx.fillStyle = "#68796d";
      ctx.fillText(`${trip.place} · ${trip.dates}`, 80, 300);
      ctx.fillStyle = "#465b50"; ctx.font = "700 44px sans-serif";
      const lines = [
        `${days} 天 · ${spots.length} 個景點`,
        `走了約 ${formatKm(distance)}`,
        expenseTotal !== null ? `總花費 NT$ ${expenseTotal.toLocaleString()}` : "尚無記帳紀錄",
        `相簿 ${photos.length} 張照片`,
      ];
      lines.forEach((line, i) => ctx.fillText(line, 80, 430 + i * 80));
      ctx.font = "400 34px sans-serif"; ctx.fillStyle = "#68796d";
      const foot = spots.slice(0, 6).map(s => s.name).join(" → ");
      if (foot) {
        ctx.fillText("足跡", 80, 820);
        const wrapped = foot.length > 26 ? `${foot.slice(0, 26)}…` : foot;
        ctx.fillText(wrapped, 80, 880);
      }
      try {
        const img = new window.Image();
        img.src = "/logo.png";
        await img.decode();
        ctx.drawImage(img, 80, 1020, 180, 180);
      } catch { /* logo 載不到也不擋分享圖 */ }
      ctx.font = "400 30px sans-serif";
      ctx.fillText("和朋友一起，把旅行慢慢收進手帳", 290, 1120);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("blob");
      const file = new File([blob], `hope-trip-recap-${trip.id}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: `${trip.name}｜旅行回顧`, text: summary, files: [file] });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        toast("回顧分享圖已下載");
      }
    } catch { toast("分享圖產生失敗，請改用複製摘要文字"); }
  }
  async function shareSummary() {
    if (navigator.share) {
      try { await navigator.share({ title: `${trip.name}｜旅行回顧`, text: summary }); } catch { /* 使用者取消分享 */ }
    } else {
      await copySummary();
    }
  }
  return <>
    <PageHeading eyebrow="TRIP RECAP" title="旅行回顧" description={ended ? "旅行結束了，把走過的路和拍下的照片整理成一頁回憶。" : "旅行還沒結束也可以先產生回顧預覽，結束後會自動更新。"} />
    <div className="trip-context"><span>{trip.emoji}</span><div><b>{trip.name}</b><small>{trip.dates} · {template ? "範例模板回顧" : trip.source === "supabase" ? "雲端旅行" : "本機旅行"}{ended ? " · 已結束" : ""}</small></div>
      <label className="demo-trip-select">選擇旅行<select aria-label="選擇要回顧的旅行" value={selectedKey} onChange={e => onSelect(e.target.value)}>
        {options.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
      </select></label></div>
    <section className="recap-hero" style={{ backgroundImage: coverBackground(trip.cover, trip.place, "linear-gradient(90deg, rgba(39,52,45,.78), rgba(39,52,45,.18))", trip.coverUrl) }}>
      <span className="status-pill soon">{template ? "範例模板" : ended ? "旅行已結束" : "回顧預覽"}</span>
      <h2>{trip.name}</h2><p>{trip.place} · {trip.dates}</p><Image className="illus illus-wide recap-illus" src="/illustrations/recap-cover.webp" alt="圖釘們一起看旅行相簿" width={1200} height={675} loading="lazy" sizes="(max-width: 760px) 46vw, 380px"/>
    </section>
    <div className="recap-stats">
      <div className="recap-stat"><span><Compass size={14}/> 走了多遠</span><b>約 {formatKm(distance)}</b><small>依景點座標直線距離估算</small></div>
      <div className="recap-stat"><span><MapPin size={14}/> 景點</span><b>{spots.length} 個</b><small>{days} 天的足跡</small></div>
      <div className="recap-stat"><span><Wallet size={14}/> 總花費</span><b>{expenseTotal !== null ? `NT$ ${expenseTotal.toLocaleString()}` : "尚無紀錄"}</b><small>{expenseTotal !== null ? "來自共同記帳" : "記帳後會自動統計"}</small></div>
      <div className="recap-stat"><span><Camera size={14}/> 照片</span><b>{photos.length} 張</b><small>來自共有相簿</small></div>
    </div>
    <div className="recap-grid">
      <section className="detail-panel">
        <div className="panel-heading"><div><p className="eyebrow">FOOTPRINTS</p><h2>走過的地方</h2></div></div>
        {spots.length ? <div className="recap-spots">{spots.map((spot, i) => <div key={`${spot.date}-${spot.time}-${spot.name}`} className="recap-spot">
          <span className="recap-spot-index">{i + 1}</span>
          <div><b>{spot.name}</b><small>{shortDate(spot.date)} {spot.time}</small></div>
          {i > 0 && spot.latitude != null && spots[i - 1].latitude != null
            ? <span className="recap-leg">+{formatKm(haversineKm(spots[i - 1].latitude!, spots[i - 1].longitude!, spot.latitude, spot.longitude!))}</span> : null}
        </div>)}</div> : <div className="empty-state"><Sprout className="empty-icon" size={30}/><b>還沒有行程景點</b><span>先到行程管理加入景點，回顧就會算出走了多遠。</span></div>}
      </section>
      <section className="detail-panel">
        <div className="panel-heading"><div><p className="eyebrow">PHOTO TIMELINE</p><h2>照片時間軸</h2></div></div>
        {photos.length ? <div className="recap-photos">{photos.map(photo => <div key={photo.id} className="recap-photo">
          {photo.src ? <span className="recap-photo-thumb" role="img" aria-label={photo.caption} style={{ backgroundImage: `url("${photo.src}")` }}/> : <span className="recap-photo-thumb recap-photo-empty"><Camera size={20}/></span>}
          <div><b>{photo.caption}</b><small>{photoTime(photo)}{photo.author ? ` · ${photo.author}` : ""}{photo.sample ? " · 範例照片" : ""}{photo.timeNote ? `（${photo.timeNote}）` : ""}</small></div>
        </div>)}</div> : <div className="empty-state"><Image className="illus illus-empty" src="/illustrations/empty-photo.webp" alt="拿著相機的綠色圖釘" width={800} height={800} loading="lazy" sizes="180px"/><b>共有相簿還沒有照片</b><span>到旅行相簿上傳照片，幾點拍的會排進時間軸。</span></div>}
        <p className="recap-note">照片時間優先用拍攝時間，沒有時用上傳／檔案時間。雲端相簿完成後會自動接上。</p>
      </section>
    </div>
    <section className="detail-panel recap-share">
      <div className="panel-heading"><div><p className="eyebrow">SETTLEMENT</p><h2>款項結算</h2></div></div>
      {expenseTotal === null ? <p className="muted">還沒有記帳紀錄，記帳後這裡會算好誰給誰多少。</p>
        : settlement.length ? <div className="settlement-list">{settlement.map((t, i) =>
            <div className="settlement-row" key={i}><span><b>{t.from}</b> 給 <b>{t.to}</b></span><strong>NT$ {t.amount.toLocaleString()}</strong></div>)}
          </div>
        : <p className="muted">大家剛好互不相欠，不用再轉帳了。總花費 NT$ {expenseTotal.toLocaleString()}。</p>}
      {ended && <p className="muted">旅行已結束；需要補記帳或補相簿都可以，結算與回放會自動更新。</p>}
      <div className="panel-heading"><div><p className="eyebrow">SHARE THE MEMORY</p><h2>分享回顧摘要</h2></div></div>
      <pre className="recap-summary">{summary}</pre>
      <div className="template-actions">
        <button className="btn primary" onClick={shareSummary}><Share2 size={15}/> 分享回顧</button>
        <button className="btn secondary" onClick={copySummary}>複製摘要文字</button>
        <button className="btn secondary" onClick={shareImage}><Download size={15}/> 產生回顧分享圖</button>
      </div>
    </section>
  </>;
}
function ItineraryPage({ trip, demoTrips, onSelectTrip, plans, day, setDay, onAdd, onReorder, toast, favoriteCount, onOpenFavorites }: { trip: Trip; demoTrips: Trip[]; onSelectTrip: (id: number) => void; plans: Plan[]; day: number; setDay: (n: number) => void; onAdd: () => void; onReorder: (ids: number[]) => void; toast: (s: string) => void; favoriteCount: number; onOpenFavorites: () => void }) {
  const start = new Date(`${trip.start}T00:00:00`);
  const end = new Date(`${trip.end}T00:00:00`);
  const dayCount = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);
  const dayLabel = (n: number) => { const d = new Date(start); d.setDate(d.getDate() + n - 1); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const [activeSpotId, setActiveSpotId] = useState<string | null>(null);
  const [mapFocus, setMapFocus] = useState<{ id: string; nonce: number } | null>(null);
  const mapSpots: MapSpot[] = plans.filter(p => p.latitude != null && p.longitude != null).map(p => ({ id: String(p.id), name: p.name, time: p.time, address: p.place, latitude: p.latitude as number, longitude: p.longitude as number }));
  const selectFromMap = (id: string) => { setActiveSpotId(id); document.getElementById(`plan-card-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); };
  const selectFromCard = (id: string) => { setActiveSpotId(id); setMapFocus(prev => ({ id, nonce: (prev?.nonce ?? 0) + 1 })); };
  const [dragId, setDragId] = useState<number | null>(null);
  return <><PageHeading eyebrow="DAY BY DAY" title="每日行程" description="把期待的地方排進每一天，旅行慢慢成形。" action={<div className="heading-actions"><Button secondary onClick={onOpenFavorites}><Star size={17}/> 從收藏加入（{favoriteCount}）</Button><Button onClick={onAdd}><Plus size={17}/> 新增景點</Button></div>}/>
  <div className="trip-context"><span>{trip.emoji}</span><div><b>{trip.name}</b><small>{trip.dates} · {trip.people} 位旅伴</small></div>
  <label className="demo-trip-select">切換示範旅行<select aria-label="切換示範旅行" value={String(trip.id)} onChange={e => onSelectTrip(Number(e.target.value))}>{demoTrips.map(t => <option key={t.id} value={String(t.id)}>{t.name}</option>)}</select></label></div>
 <div className="day-tabs">{Array.from({ length: dayCount }, (_, i) => i + 1).map((n) => <button className={day === n ?"selected" :""} onClick={() => setDay(n)} key={n}><small>DAY</small><b>{n}</b><span>{dayLabel(n)}</span></button>)}<button className="all-days" onClick={() => toast("目前顯示單日行程")}>全部行程 <ArrowRight size={14}/></button></div>
  <ItineraryMap title={`Day ${day} 景點地圖`} spots={mapSpots} missingCount={plans.length - mapSpots.length} activeId={activeSpotId} focus={mapFocus} onSelect={selectFromMap}/>
  <div className="itinerary-layout itinerary-layout-single"><div className="timeline">{plans.length === 0 && <div className="empty-state"><Sprout className="empty-icon" size={30}/><b>這天還沒有景點</b><span>把想去的地方加進來吧！</span></div>}{plans.map((item, itemIndex) => <article className="plan-item" key={item.id} id={`plan-card-${item.id}`} draggable
    onDragStart={() => setDragId(item.id)} onDragEnd={() => setDragId(null)}
    onDragOver={e => e.preventDefault()}
    onDrop={e => { e.preventDefault(); if (dragId == null || dragId === item.id) return;
      const ids = plans.map(p => p.id); const from = ids.indexOf(dragId); const to = ids.indexOf(item.id);
      ids.splice(to, 0, ids.splice(from, 1)[0]); onReorder(ids); }}><div className="timeline-time">{item.time}</div><div className="timeline-rail"><span className={activeSpotId === String(item.id) ? "rail-active" : ""}>{itemIndex + 1}</span><i/></div><div className={`plan-card${activeSpotId === String(item.id) ? " plan-card-active" : ""}`} onClick={() => selectFromCard(String(item.id))}><div className="plan-card-top"><span className="drag-handle" title="拖曳排序"><GripVertical size={16}/></span><div><h3>{item.name}</h3><p><MapPin size={14}/>{item.place}</p></div></div><p className="plan-note"><Pencil size={12}/> {item.note}</p><div className="plan-card-foot"><span>預計停留 1.5 小時</span><a href={mapsUrl(item.name, item.place, item.latitude, item.longitude)} target="_blank" rel="noopener noreferrer"><Navigation size={14}/> Google Maps 導航</a><span className="plan-assignees">小安・米米</span></div></div></article>)}<button className="add-stop" onClick={onAdd}><Plus size={16}/> 把下一個期待的地方加進來</button></div>
</div></>; }
function ExpensesPage({ expenses, members, total, trip, onAdd, onEdit, onDelete }: { expenses: Expense[]; trip: Trip; members: string[]; total: number; onAdd: () => void; onEdit: (item: Expense) => void; onDelete: (id: number) => void; toast: (s: string) => void }) { const [filter, setFilter] = useState("全部分類"); const [showSplit, setShowSplit] = useState(false); const paid: Record<string, number> = {}; expenses.forEach(x => paid[x.payer] = (paid[x.payer] || 0) + x.amount); const visible = filter === "全部分類" ? expenses : expenses.filter(e => e.category === filter); const perPerson = members.length ? total / members.length : 0; return <><PageHeading eyebrow="TRAVEL WALLET" title="一起記帳" description="每一筆旅行花費，都清清楚楚記在這裡。" action={<Button onClick={onAdd}><Plus size={17}/> 新增支出</Button>}/><div className="trip-context"><span>{trip.emoji}</span><div><b>{trip.name}</b><small>{trip.dates} · {members.length} 位旅伴（Demo）</small></div></div><BudgetPanel trip={trip} total={total} toast={() => undefined} byCategory={["餐飲","交通","住宿","門票","購物","其他"].map(label => ({ label, amount: expenses.filter(e => e.category === label).reduce((s, e) => s + e.amount, 0) }))}/><div className="expense-summary"><div className="total-expense"><div className="summary-icon"><Wallet size={20}/></div><span>旅行總支出</span><b>NT$ {total.toLocaleString()}</b><small>目前記錄 {expenses.length} 筆支出</small></div>{members.map((name,i)=><div className="person-expense" key={name}><span className={`member-avatar a${i}`}>{["🌼", "🐻", "🐱", "🍀"][i % 4]}</span><small>{name} 已付款</small><b>NT$ {(paid[name] || 0).toLocaleString()}</b><span className="paid-label">實際付款</span></div>)}</div><div className="ledger-grid"><section className="detail-panel expense-list"><div className="panel-heading"><div><p className="eyebrow">RECENT EXPENSES</p><h2>支出明細</h2></div><label className="expense-filter">分類篩選 <select value={filter} onChange={e => setFilter(e.target.value)} aria-label="依分類篩選支出">{["全部分類", "餐飲", "交通", "住宿", "門票", "購物", "其他"].map(c => <option key={c}>{c}</option>)}</select></label></div>{visible.length ? visible.map((item,i)=><div className="expense-row" key={item.id}><span className={`expense-icon expense-${i%5}`}>{[<Home key="h" size={19}/>,<Bus key="b" size={19}/>,<UtensilsCrossed key="u" size={19}/>,<Receipt key="r" size={19}/>,<Ticket key="t" size={19}/>][i%5]}</span><div className="expense-desc"><b>{item.title}</b><span>{item.date} · {item.category} · {item.payer} 付款</span></div><strong>NT$ {item.amount.toLocaleString()}</strong><span className="cloud-actions"><button type="button" className="cloud-action" onClick={() => onEdit(item)}>編輯</button><DeleteButton label="支出" saving={false} onDelete={() => onDelete(item.id)}/></span></div>) : <div className="empty-state"><Receipt className="empty-icon" size={30}/><b>{expenses.length ? "這個分類還沒有支出" : "還沒有支出紀錄"}</b><span>{expenses.length ? "換個分類看看，或新增一筆。" : "新增第一筆旅行花費吧！"}</span></div>}</section><aside className="detail-panel split-card"><p className="eyebrow">FAIR SHARE</p><h2>分帳小幫手</h2><div className="split-doodle"><Calculator size={30}/></div><p>目前先以 {members.length} 位旅伴平均分攤，讓每個人都知道自己大約要準備多少。</p><div className="split-total"><span>每人平均支出</span><b>NT$ {Math.ceil(perPerson).toLocaleString()}</b></div><button className="btn secondary full" aria-expanded={showSplit} onClick={() => setShowSplit(v => !v)}>{showSplit ? "收合分帳明細" : "查看分帳明細"} <ArrowRight size={15}/></button>{showSplit && <ul className="split-detail">{members.map(name => { const diff = Math.round((paid[name] || 0) - perPerson); return <li key={name}><span>{name} 已付 NT$ {(paid[name] || 0).toLocaleString()}</span><b>{diff > 0 ? `應收 NT$ ${diff.toLocaleString()}` : diff < 0 ? `應付 NT$ ${Math.abs(diff).toLocaleString()}` : "剛剛好"}</b></li>; })}</ul>}</aside></div><div className="money-demo-note">Demo 試算採新台幣整數金額，均分餘額由系統平均分配。</div></>; }
function AlbumPage({ photos, photoMeta, trip, onUpload }: { photos: string[]; photoMeta: PhotoMeta[]; trip: Trip; onUpload: (f: FileList | null) => void }) {
  const demo = ['https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&w=800&q=80', 'https://images.unsplash.com/photo-1478436127897-769e1b3f0f36?auto=format&w=800&q=80', 'https://images.unsplash.com/photo-1492571350019-22de08371fd3?auto=format&w=800&q=80', 'https://images.unsplash.com/photo-1528360983277-13d401cdc186?auto=format&w=800&q=80', 'https://images.unsplash.com/photo-1524413840807-0c3cb6fa808d?auto=format&w=800&q=80', 'https://images.unsplash.com/photo-1528164344705-47542687000d?auto=format&w=800&q=80'];
  const demoTimes = ['2026-12-18T15:42:00', '2026-12-18T13:18:00', '2026-12-18T18:12:00', '2026-12-19T10:26:00', '2026-12-19T14:05:00', '2026-12-19T16:30:00'];
  return <><PageHeading eyebrow="LITTLE MOMENTS, KEPT HERE" title="旅行相簿" description="把旅途中的風景和笑聲，都好好收藏起來。照片保持原本形狀，不裁切。" action={<label className="btn primary upload-btn"><ImagePlus size={17}/> 上傳照片<input type="file" accept="image/*" multiple onChange={e => onUpload(e.target.files)}/></label>}/>
  <CompressionPicker compact/>
  <div className="trip-context"><span>{trip.emoji}</span><div><b>{trip.name}</b><small>{trip.dates} · 共有相簿{isTemplateTrip(trip) ? "（範例模板）" : ""}</small></div></div>
  <div className="album-date"><span><CalendarDays size={20}/></span><div><b>旅行預告小相簿</b><small>依拍攝／上傳時間標示年月日時</small></div><span className="photo-count">{6 + photos.length} 張回憶</span></div>
  <div className="photo-masonry">
    {photos.map((photo, i) => { const meta = photoMeta.find(m => m.src === photo); return <figure className="photo-tile uploaded" key={`${photo.slice(0, 30)}${i}`}>
      <span className="photo-frame"><Image width={800} height={600} unoptimized loading="lazy" src={photo} alt="上傳的旅行照片"/></span>
      <figcaption className="photo-meta"><time dateTime={meta?.uploadedAt}>{meta ? formatPhotoDateTime(meta.uploadedAt) : "剛剛"}</time><span>你上傳</span></figcaption>
    </figure>; })}
    {demo.map((photo, i) => <figure className="photo-tile" key={photo}>
      <span className="photo-frame"><Image width={800} height={600} unoptimized loading="lazy" src={photo} alt="範例旅行照片"/></span>
      <figcaption className="photo-meta"><time dateTime={demoTimes[i]}>{formatPhotoDateTime(demoTimes[i])}</time><span>{["小安", "米米", "阿哲"][i % 3]}</span></figcaption>
    </figure>)}
  </div>
  <div className="album-footnote"><Camera size={15}/> Demo 模式：上傳照片只保存在這台裝置的瀏覽器（localStorage），最多 12 張、每張 15MB 以內會自動壓縮；清除瀏覽器資料就會消失，也不會同步給旅伴。共用電腦請不要上傳私人照片。</div></>;
}
function DiaryPage({ diaries, onAdd }: { diaries: Diary[]; onAdd: () => void }) { return <><PageHeading eyebrow="POSTCARDS FROM OUR TRIP" title="旅行日記" description="那些只有一起旅行的人才懂的小小瞬間。" action={<Button onClick={onAdd}><Plus size={17}/> 寫一篇日記</Button>}/><div className="trip-context"><span></span><div><b>京都慢慢散步</b><small>旅行手帳 · 旅伴共同編輯</small></div></div><div className="diary-cover"><div className="diary-stamp">TRAVEL<br/>JOURNAL<br/><span><Flower2 size={18}/></span></div><div><p className="eyebrow">OUR KYOTO STORY</p><h2>京都，慢一點也沒關係。</h2><p>把日常留在身後，把喜歡的風景帶回來。</p></div><span className="diary-flower"><Flower2 size={30}/></span></div><div className="diary-list">{diaries.map((diary,i)=><article className="diary-entry" key={diary.id}><div className={`diary-entry-art diary-art-${i%3}`}>{[<Leaf key="l" size={26}/>,<Sunset key="s" size={26}/>,<Sprout key="p" size={26}/>][i%3]}</div><div className="diary-entry-copy"><span>{diary.day}</span><h3>{diary.title}</h3>{diary.photo && <Image className="diary-photo" width={800} height={600} unoptimized src={diary.photo} alt={`${diary.title} 照片`} loading="lazy"/>}<p>{diary.body}</p><div className="diary-entry-foot"><span>{diary.day}</span></div></div></article>)}</div></>; }

// 聊天共用：錄音、附件、反應、回覆、捲到底
const CHAT_REACTIONS = ["❤️", "👍", "😂", "😮", "🎉"];
// 反應顯示改簡潔彩色線條 icon；資料庫／本機存的仍是原本 emoji 值，只換顯示。
const REACTION_META: Record<string, { label: string; color: string; bg: string; Icon: typeof Heart }> = {
  "❤️": { label: "愛心", color: "#e86a92", bg: "#fdeef3", Icon: Heart },
  "👍": { label: "讚", color: "#5b8dd9", bg: "#eaf1fc", Icon: ThumbsUp },
  "😂": { label: "笑翻", color: "#d9a441", bg: "#fdf6e0", Icon: Laugh },
  "😮": { label: "驚訝", color: "#e08a4c", bg: "#fdf0e4", Icon: CircleAlert },
  "🎉": { label: "慶祝", color: "#9b7ed9", bg: "#f1ebfc", Icon: PartyPopper },
};
function ReactionIcon({ emoji, size = 14 }: { emoji: string; size?: number }) {
  const meta = REACTION_META[emoji];
  if (!meta) return <Smile size={size}/>;
  const { Icon, color } = meta;
  return <Icon size={size} color={color} strokeWidth={2.2} aria-hidden="true"/>;
}
function reactionStyle(emoji: string) {
  const meta = REACTION_META[emoji];
  return meta ? { background: meta.bg, borderColor: meta.color + "55", color: meta.color } : undefined;
}
function VoiceRecorder({ onRecorded, toast, disabled }: {
  onRecorded: (file: File, seconds: number) => void; toast: (s: string) => void; disabled?: boolean;
}) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | undefined>(undefined);
  const startedRef = useRef(0);
  const cancelledRef = useRef(false);
  useEffect(() => () => {
    cancelledRef.current = true;
    window.clearInterval(timerRef.current);
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }, []);
  async function start() {
  if (!window.isSecureContext) { toast("錄音需要 HTTPS 安全連線，請用正式網址開啟"); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
   toast("這個瀏覽器不支援錄音，請改用文字或相片"); return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"]
        .find(type => { try { return MediaRecorder.isTypeSupported(type); } catch { return false; } });
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = event => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        window.clearInterval(timerRef.current);
        setRecording(false);
        const duration = Math.max(1, Math.round((Date.now() - startedRef.current) / 1000));
        if (cancelledRef.current) return;
        // 去掉 codecs 參數，Storage bucket 的 mime 白名單只認 audio/webm 這種基本型別。
        const type = (recorder.mimeType || mime || "audio/webm").split(";")[0];
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size) onRecorded(new File([blob], `voice-${Date.now()}.${ext}`, { type }), duration);
    else toast("錄音太短了，再試一次");
      };
      recorderRef.current = recorder;
      startedRef.current = Date.now();
      setSeconds(0); setRecording(true);
      recorder.start();
      timerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedRef.current) / 1000);
        setSeconds(elapsed);
        if (elapsed >= 60 && recorderRef.current?.state === "recording") recorderRef.current.stop();
      }, 250);
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
   if (name ==="NotAllowedError" || name ==="SecurityError") toast("沒有允許麥克風，無法錄音。可以到瀏覽器網站設定開啟麥克風");
   else if (name ==="NotFoundError" || name ==="OverconstrainedError") toast("找不到麥克風裝置");
   else if (name ==="NotReadableError") toast("麥克風正被其他程式使用中");
   else toast("錄音啟動失敗，請稍後再試");
    }
  }
  function stop() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }
  return recording
    ? <button type="button" className="icon-button recording" onClick={stop} aria-label="停止錄音並送出" title="停止錄音並送出"><Square size={15} fill="currentColor"/> {seconds}s</button>
    : <button type="button" className="icon-button" onClick={start} disabled={disabled} aria-label="錄語音訊息" title="錄語音訊息"><Mic size={19}/></button>;
}

const CHAT_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const CHAT_IMAGE_MAX = 6;
const CHAT_IMAGE_MAX_BYTES = UPLOAD_IMAGE_MAX_BYTES;

function ChatComposer({ text, setText, onSend, sending, replyLabel, onCancelReply, onSendFile, onSendImages, onSendLocation, toast }: {
  text: string; setText: (s: string) => void; onSend: (e: FormEvent<HTMLFormElement>) => void;
  sending?: boolean; replyLabel?: string; onCancelReply?: () => void;
  onSendFile: (file: File, kind: "image" | "audio", audioSeconds?: number) => void;
  onSendImages: (files: File[]) => void;
  onSendLocation: () => void; toast: (s: string) => void;
}) {
  const [pending, setPending] = useState<Array<{ file: File; url: string }>>([]);
  const pendingRef = useRef(pending);
  useEffect(() => { pendingRef.current = pending; }, [pending]);
  useEffect(() => () => { pendingRef.current.forEach(item => URL.revokeObjectURL(item.url)); }, []);
  function pickImages(files: FileList | null) {
    if (!files?.length) return;
    const accepted: File[] = [];
    for (const file of Array.from(files)) {
   if (!CHAT_IMAGE_TYPES.includes(file.type)) { toast(`「${file.name}」不是 JPG、PNG、WebP 或 GIF，已略過 `); continue; }
   if (file.size > CHAT_IMAGE_MAX_BYTES) { toast(`「${file.name}」超過 15MB，已略過（15MB 以內會自動壓縮）`); continue; }
      accepted.push(file);
    }
    if (!accepted.length) return;
    setPending(current => {
      const room = CHAT_IMAGE_MAX - current.length;
   if (room <= 0) { toast(`一次最多傳 ${CHAT_IMAGE_MAX} 張相片 `); return current; }
   if (accepted.length > room) toast(`一次最多傳 ${CHAT_IMAGE_MAX} 張，已取前 ${room} 張 `);
      return [...current, ...accepted.slice(0, room).map(file => ({ file, url: URL.createObjectURL(file) }))];
    });
  }
  function removePending(index: number) {
    setPending(current => {
      const target = current[index];
      if (target) URL.revokeObjectURL(target.url);
      return current.filter((_, i) => i !== index);
    });
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    if (pending.length) {
      e.preventDefault();
      onSendImages(pending.map(item => item.file));
      pending.forEach(item => URL.revokeObjectURL(item.url));
      setPending([]);
      return;
    }
    onSend(e);
  }
  return <div className="chat-compose-wrap">
    {replyLabel && <div className="chat-reply-bar"><span className="chat-reply-label"><Reply size={14}/> 回覆：{replyLabel}</span>
      <button type="button" onClick={onCancelReply} aria-label="取消回覆" title="取消回覆"><X size={15}/></button></div>}
    {pending.length > 0 && <div className="chat-pending">
      <div className="chat-pending-list">
        {pending.map((item, i) => <span className="chat-pending-thumb" key={`${item.file.name}-${i}`} style={{ backgroundImage: `url("${item.url}")` }}>
          <button type="button" onClick={() => removePending(i)} aria-label={`移除第 ${i + 1} 張相片`} title="移除這張"><X size={12}/></button>
        </span>)}
        {pending.length < CHAT_IMAGE_MAX && <label className="chat-pending-add" aria-label="再加相片" title="再加相片"><Plus size={18}/>
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden disabled={sending}
            onChange={e => { pickImages(e.target.files); e.target.value = ""; }}/>
        </label>}
      </div>
      <small>{pending.length} 張相片，輸入訊息後按送出一起傳出</small><CompressionPicker compact/>
    </div>}
    <form className="chat-compose" onSubmit={submit}>
      <label className="icon-button chat-attach" aria-label="傳相片（可多選）" title="傳相片（可多選）"><ImageIcon size={19}/>
        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden disabled={sending}
          onChange={e => { pickImages(e.target.files); e.target.value = ""; }}/>
      </label>
      <VoiceRecorder disabled={sending} toast={toast} onRecorded={(file, secs) => onSendFile(file, "audio", secs)} />
      <button type="button" className="icon-button" disabled={sending} onClick={onSendLocation} aria-label="傳目前位置" title="傳目前位置"><MapPin size={19}/></button>
      <input value={text} onChange={e => setText(e.target.value)} maxLength={4000}
        placeholder={pending.length ? "幫相片加一句話…（可不填）" : "寫下想和旅伴說的話…"} aria-label="訊息輸入" />
      <button className="send-button" type="submit" disabled={(!text.trim() && !pending.length) || sending} aria-label="送出訊息" title="送出訊息"><Send size={17} /></button>
    </form>
  </div>;
}

function useChatScroll(count: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [showJump, setShowJump] = useState(false);
  const nearBottom = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && nearBottom.current) el.scrollTop = el.scrollHeight;
  }, [count]);
  function onScroll() {
    const el = ref.current;
    if (!el) return;
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    setShowJump(!nearBottom.current);
  }
  function jump() {
    const el = ref.current;
    if (el) { el.scrollTop = el.scrollHeight; nearBottom.current = true; setShowJump(false); }
  }
  return { ref, showJump, onScroll, jump };
}

// 點訊息開合工具列（手機用）；點連結／按鈕／播放器／輸入框不觸發。
function toggleChatToolbar(event: React.MouseEvent, id: string | number, current: string | number | null, set: (v: string | number | null) => void) {
  if ((event.target as HTMLElement).closest("a, button, audio, input, form, label")) return;
  set(current === id ? null : id);
}

// 訊息操作列：平常隱藏，滑鼠移過／點訊息才浮出小膠囊工具列，
// 反應選擇器點笑臉才展開；已按的反應徽章照常小小顯示在泡泡下方。
function MessageActions({ mine, canEdit, open, onReply, onReact, onDelete, onEdit }: {
  mine: boolean; canEdit: boolean; open: boolean;
  onReply: () => void; onReact: (emoji: string) => void;
  onDelete: () => void; onEdit: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  return <div className={`chat-toolbar ${open ? "open" : ""}`} role="toolbar" aria-label="訊息操作">
    {pickerOpen && <span className="chat-picker">
      {CHAT_REACTIONS.map(emoji => <button type="button" key={emoji} style={reactionStyle(emoji)} onClick={() => { onReact(emoji); setPickerOpen(false); }} aria-label={`反應：${REACTION_META[emoji]?.label ?? emoji}`} title={REACTION_META[emoji]?.label}><ReactionIcon emoji={emoji} size={16}/></button>)}
    </span>}
    <button type="button" className={pickerOpen ? "active" : ""} onClick={() => setPickerOpen(v => !v)} aria-label="加反應" title="加反應"><Smile size={16}/></button>
    <button type="button" onClick={onReply} aria-label="回覆" title="回覆"><Reply size={16}/></button>
    {mine && canEdit && <button type="button" onClick={onEdit} aria-label="編輯訊息" title="編輯"><Pencil size={15}/></button>}
    {mine && (confirming
      ? <button type="button" className="danger confirm" onClick={onDelete} aria-label="確定刪除這則訊息">確定刪除？</button>
      : <button type="button" className="danger" onClick={() => setConfirming(true)} aria-label="刪除訊息" title="刪除"><Trash2 size={15}/></button>)}
  </div>;
}
// 一組相片拼貼顯示（Messenger 風）：1 張大圖、2 張並排、3–4 格狀、更多第 4 格顯示 +N；
function ChatImageGrid({ srcs }: { srcs: string[] }) {
  const [lightbox, setLightbox] = useState<number | null>(null);
  useEffect(() => {
    if (lightbox === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightbox(null);
      if (event.key === "ArrowRight") setLightbox(current => current === null ? null : Math.min(srcs.length - 1, current + 1));
      if (event.key === "ArrowLeft") setLightbox(current => current === null ? null : Math.max(0, current - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox, srcs.length]);
  const shown = srcs.slice(0, 4);
  const extra = srcs.length - shown.length;
  return <>
    <span className={`chat-image-grid count-${shown.length}`}>
      {shown.map((src, i) => <button type="button" key={`${src.slice(-24)}-${i}`} className="chat-image-cell"
        onClick={() => setLightbox(i)} aria-label={`放大第 ${i + 1} 張相片（共 ${srcs.length} 張）`}>
        <span role="img" aria-label="聊天相片" style={{ backgroundImage: `url("${src}")` }}/>
        {extra > 0 && i === shown.length - 1 && <span className="chat-image-more">+{extra}</span>}
      </button>)}
    </span>
    {lightbox !== null && <span className="chat-lightbox" role="dialog" aria-label="相片檢視" onClick={() => setLightbox(null)}>
      <button type="button" className="chat-lightbox-close" onClick={() => setLightbox(null)} aria-label="關閉"><X size={20}/></button>
      {lightbox > 0 && <button type="button" className="chat-lightbox-nav prev" aria-label="上一張"
        onClick={e => { e.stopPropagation(); setLightbox(lightbox - 1); }}><ChevronLeft size={22}/></button>}
      <span className="chat-lightbox-img" role="img" aria-label={`第 ${lightbox + 1} 張相片`}
        style={{ backgroundImage: `url("${srcs[lightbox]}")` }} onClick={e => e.stopPropagation()}/>
      {lightbox < srcs.length - 1 && <button type="button" className="chat-lightbox-nav next" aria-label="下一張"
        onClick={e => { e.stopPropagation(); setLightbox(lightbox + 1); }}><ChevronRight size={22}/></button>}
      <span className="chat-lightbox-count">{lightbox + 1} / {srcs.length}</span>
    </span>}
  </>;
}

function ChatAttachment({ kind, src, srcs, audioSeconds, latitude, longitude }: {
  kind?: string; src?: string; srcs?: string[]; audioSeconds?: number | null; latitude?: number | null; longitude?: number | null;
}) {
  if (kind === "image") {
    const images = srcs?.length ? srcs : src ? [src] : [];
    return images.length
      ? <ChatImageGrid srcs={images}/>
      : <span className="chat-attach-loading"><ImageIcon size={15}/> 相片載入中…</span>;
  }
  if (kind === "audio") {
    return src
      ? <span className="chat-audio"><Mic size={15}/> {audioSeconds ? `${audioSeconds} 秒` : "語音"}<audio controls preload="metadata" src={src}/></span>
      : <span className="chat-attach-loading"><Mic size={15}/> 語音載入中…</span>;
  }
  if (kind === "location" && latitude != null && longitude != null) {
    return <LocationThumb latitude={latitude} longitude={longitude}/>;
  }
  return null;
}

function ChatPage({ messages, text, setText, onSend, toast, onSendFile, onSendImages, onSendLocation, onToggleReaction, onDelete, onEdit }: {
  messages: Message[]; text: string; setText: (s: string) => void;
  onSend: (e: FormEvent<HTMLFormElement>, replyTo?: number) => void; toast: (s: string) => void;
  onSendFile: (file: File, kind: "image" | "audio", audioSeconds?: number, replyTo?: number) => void;
  onSendImages: (files: File[], replyTo?: number) => void;
  onSendLocation: (replyTo?: number) => void;
  onToggleReaction: (id: number, emoji: string) => void;
  onDelete: (id: number) => void; onEdit: (id: number, content: string) => void;
}) {
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const [openActionsId, setOpenActionsId] = useState<string | number | null>(null);
  const { ref: scrollRef, showJump, onScroll: onChatScroll, jump: jumpToLatest } = useChatScroll(messages.length);
  const byId = new Map(messages.map(m => [m.id, m]));
  return <><PageHeading eyebrow="SAY HELLO TO YOUR TRAVEL BUDDIES" title="旅伴聊天室" description="集合大家的想法，讓期待的旅行更靠近一點。"/>
  <div className="chat-context"><div className="chat-group-icon"></div><div><b>京都慢慢散步</b><span><i/> 4 位旅伴 · Demo 群組</span></div>
   <button className="icon-button" onClick={() => toast("聊天室成員：小安、阿哲、米米、你")}><Users size={18}/></button></div>
    <div className="chat-window">
      <div className="chat-day-divider"><span>今天</span></div>
      <div className="chat-messages" ref={scrollRef} onScroll={onChatScroll}>
        {messages.map((msg, i) => {
          const quoted = msg.replyTo ? byId.get(msg.replyTo) : undefined;
          return <div className={`chat-message ${msg.mine ? "mine" : ""}`} key={msg.id}>
            {!msg.mine && <span className={`chat-avatar a${i % 3}`}>{["🌼", "🐻", "🐱"][i % 3]}</span>}
            <div className="chat-bubble-wrap" onClick={e => toggleChatToolbar(e, msg.id, openActionsId, setOpenActionsId)}>
              {!msg.mine && <span className="chat-author">{msg.author}</span>}
              <div className="chat-bubble">
                {quoted && <div className="chat-quote"><Reply size={12}/> {quoted.author}：{quoted.text || (quoted.kind === "image" ? "相片" : quoted.kind === "audio" ? "語音" : "位置")}</div>}
                <ChatAttachment kind={msg.kind} src={msg.image || msg.audio} srcs={msg.images} audioSeconds={msg.audioSeconds} latitude={msg.latitude} longitude={msg.longitude}/>
                {editing?.id === msg.id
                  ? <form onSubmit={e => { e.preventDefault(); onEdit(msg.id, editing.text); setEditing(null); }}>
                      <input value={editing.text} onChange={e => setEditing({ id: msg.id, text: e.target.value })} aria-label="編輯訊息"/>
                      <button type="submit">儲存</button><button type="button" onClick={() => setEditing(null)}>取消</button>
                    </form>
                  : msg.text && <span>{msg.text}</span>}
                {msg.edited && <small className="chat-edited">（已編輯）</small>}
              </div>
              {(msg.reactions?.length ?? 0) > 0 && <div className="chat-reactions">{msg.reactions!.map(emoji =>
                <button type="button" key={emoji} className="chat-reaction mine" style={reactionStyle(emoji)} aria-label={`你的反應：${REACTION_META[emoji]?.label ?? emoji}，點一下取消`} onClick={() => onToggleReaction(msg.id, emoji)}><ReactionIcon emoji={emoji}/> 1</button>)}</div>}
              <small className="chat-time">{msg.time}</small>
              <MessageActions mine={Boolean(msg.mine)} canEdit={!msg.kind || msg.kind === "text" || msg.kind === "image"} open={openActionsId === msg.id}
                onReply={() => { setReplyTo(msg); setOpenActionsId(null); }} onReact={emoji => onToggleReaction(msg.id, emoji)}
                onDelete={() => onDelete(msg.id)} onEdit={() => setEditing({ id: msg.id, text: msg.text })}/>
            </div>
          </div>;
        })}
      </div>
      {showJump && <button type="button" className="chat-jump" onClick={jumpToLatest}><ChevronDown size={14}/> 回到最新訊息</button>}
      <ChatComposer text={text} setText={setText} toast={toast}
        replyLabel={replyTo ? `${replyTo.author}：${replyTo.text || "附件"}`.slice(0, 40) : undefined}
        onCancelReply={() => setReplyTo(null)}
        onSend={e => { onSend(e, replyTo?.id); setReplyTo(null); }}
        onSendFile={(file, kind, secs) => { onSendFile(file, kind, secs, replyTo?.id); setReplyTo(null); }}
        onSendImages={files => { onSendImages(files, replyTo?.id); setReplyTo(null); }}
        onSendLocation={() => { onSendLocation(replyTo?.id); setReplyTo(null); }}/>
    </div>
    <p className="chat-demo-note"><MessageCircle size={14}/> Demo 聊天室：相片、語音、位置與反應只存在這台裝置的瀏覽器（語音重新整理後會消失），不會同步給其他旅伴。登入雲端旅行後就會即時同步。</p></>;
}

// 階段2：雲端聊天室（messages + Realtime，輪詢降級）
function CloudChatPage({ trip, cloudTrips, onSelectTrip, messages, loading, error, members, currentUserId, text, setText, onSend, sending, reactions, onSendFile, onSendImages, onSendLocation, onToggleReaction, onDelete, onEdit, toast }: {
  trip: Trip; cloudTrips: Trip[]; onSelectTrip: (id: string) => void; messages: CloudMessage[];
  loading: boolean; error: string; members: TripMember[]; currentUserId: string | null;
  text: string; setText: (s: string) => void;
  onSend: (e: FormEvent<HTMLFormElement>, replyTo?: string) => void; sending: boolean;
  reactions: CloudReaction[];
  onSendFile: (file: File, kind: "image" | "audio", audioSeconds?: number, replyTo?: string) => void;
  onSendImages: (files: File[], replyTo?: string) => void;
  onSendLocation: (replyTo?: string) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onDelete: (message: CloudMessage) => void;
  onEdit: (messageId: string, content: string) => void;
  toast: (s: string) => void;
}) {
  const [replyTo, setReplyTo] = useState<CloudMessage | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [openActionsId, setOpenActionsId] = useState<string | number | null>(null);
  const { ref: scrollRef, showJump, onScroll: onChatScroll, jump: jumpToLatest } = useChatScroll(messages.length);
  const nameOf = (userId: string) => userId === currentUserId ? "你" : members.find(m => m.user_id === userId)?.display_name || "旅伴";
  const timeOf = (iso: string) => new Date(iso).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  const byId = new Map(messages.map(m => [m.id, m]));
  const summaryOf = (msg: CloudMessage) => msg.content || (msg.type === "image" ? (msg.attachment_paths && msg.attachment_paths.length > 1 ? `${msg.attachment_paths.length} 張相片` : "相片") : msg.type === "audio" ? "語音" : msg.type === "location" ? "位置" : "訊息");
  return <>
    <PageHeading eyebrow="SAY HELLO · CLOUD" title="旅伴聊天室" description="雲端聊天室：文字、相片、語音、位置都即時同步給這趟旅行的旅伴。" />
    <CloudTripBar trip={trip} cloudTrips={cloudTrips} onSelectTrip={onSelectTrip} note={`${members.length || trip.people} 位旅伴 · 即時同步`} />
    <div className="chat-window">
      <div className="chat-day-divider"><span>雲端訊息</span></div>
      <div className="chat-messages" ref={scrollRef} onScroll={onChatScroll}>
        {loading ? <p className="trip-load-message" role="status">正在讀取雲端訊息…</p>
          : error ? <p className="auth-feedback error" role="alert">{error}</p>
          : messages.length ? messages.map((msg, i) => {
              const mine = msg.sender_id === currentUserId;
              const quoted = msg.reply_to ? byId.get(msg.reply_to) : undefined;
              const msgReactions = reactions.filter(r => r.message_id === msg.id);
              const otherMembers = members.filter(member => member.user_id !== currentUserId);
              const readers = mine ? otherMembers.filter(member =>
                member.last_read_at && new Date(member.last_read_at).getTime() >= new Date(msg.created_at).getTime()) : [];
              const grouped = CHAT_REACTIONS.map(emoji => ({
                emoji,
                count: msgReactions.filter(r => r.emoji === emoji).length,
                mine: msgReactions.some(r => r.emoji === emoji && r.user_id === currentUserId),
              })).filter(item => item.count > 0);
              return <div className={`chat-message ${mine ? "mine" : ""}`} key={msg.id}>
                {!mine && <AvatarImg className={`chat-avatar a${i % 3}`} src={members.find(m => m.user_id === msg.sender_id)?.avatar_url} fallback={["🌼", "🐻", "🐱"][i % 3]}/>}
                <div className="chat-bubble-wrap" onClick={e => toggleChatToolbar(e, msg.id, openActionsId, setOpenActionsId)}>
                  {!mine && <span className="chat-author">{nameOf(msg.sender_id)}</span>}
                  <div className="chat-bubble">
                    {quoted && <div className="chat-quote"><Reply size={12}/> {nameOf(quoted.sender_id)}：{summaryOf(quoted)}</div>}
                    <ChatAttachment kind={msg.type} src={msg.signedUrl} srcs={msg.signedUrls} audioSeconds={msg.audio_seconds} latitude={msg.latitude} longitude={msg.longitude}/>
                    {editing?.id === msg.id
                      ? <form onSubmit={e => { e.preventDefault(); onEdit(msg.id, editing.text); setEditing(null); }}>
                          <input value={editing.text} onChange={e => setEditing({ id: msg.id, text: e.target.value })} aria-label="編輯訊息"/>
                          <button type="submit">儲存</button><button type="button" onClick={() => setEditing(null)}>取消</button>
                        </form>
                      : msg.content && !(msg.type === "location") && <span>{msg.content}</span>}
                    {msg.edited_at && <small className="chat-edited">（已編輯）</small>}
                  </div>
                  {grouped.length > 0 && <div className="chat-reactions">{grouped.map(item =>
                    <button type="button" key={item.emoji} className={`chat-reaction ${item.mine ? "mine" : ""}`} style={reactionStyle(item.emoji)}
                      aria-label={`反應：${REACTION_META[item.emoji]?.label ?? item.emoji} ${item.count} 個${item.mine ? "，點一下取消" : ""}`}
                      onClick={() => onToggleReaction(msg.id, item.emoji)}><ReactionIcon emoji={item.emoji}/> {item.count}</button>)}</div>}
                  <small className="chat-time">{timeOf(msg.created_at)}</small>
                  {mine && readers.length > 0 && <span className="chat-read-receipt" aria-label={`已讀：${readers.map(member => member.display_name || "旅伴").join("、")}`}>
                    <span className="chat-read-avatars">{readers.slice(0, 5).map(member =>
                      <AvatarImg key={member.user_id} className="chat-read-avatar" src={member.avatar_url}
                        fallback={["🌼", "🐻", "🐱", "🍀"][Math.max(0, members.findIndex(item => item.user_id === member.user_id)) % 4]}/>)}</span>
                    <span>{readers.length >= otherMembers.length ? "已讀全部" : `已讀 ${readers.length}/${otherMembers.length}`}{readers.length > 5 ? ` · +${readers.length - 5}` : ""}</span>
                  </span>}
                  <MessageActions mine={mine} canEdit={!msg.type || msg.type === "text" || msg.type === "image"} open={openActionsId === msg.id}
                    onReply={() => { setReplyTo(msg); setOpenActionsId(null); }} onReact={emoji => onToggleReaction(msg.id, emoji)}
                    onDelete={() => onDelete(msg)} onEdit={() => setEditing({ id: msg.id, text: msg.content })}/>
                </div>
              </div>;
            })
          : <div className="empty-state"><Image className="illus illus-empty" src="/illustrations/empty-message.webp" alt="綠色和橘色圖釘等著聊天" width={800} height={800} loading="lazy" sizes="180px"/><b>還沒有訊息</b><span>跟旅伴打聲招呼，或傳張相片開始討論行程吧！</span></div>}
      </div>
      {showJump && <button type="button" className="chat-jump" onClick={jumpToLatest}><ChevronDown size={14}/> 回到最新訊息</button>}
      <ChatComposer text={text} setText={setText} sending={sending} toast={toast}
        replyLabel={replyTo ? `${nameOf(replyTo.sender_id)}：${summaryOf(replyTo)}`.slice(0, 40) : undefined}
        onCancelReply={() => setReplyTo(null)}
        onSend={e => { onSend(e, replyTo?.id); setReplyTo(null); }}
        onSendFile={(file, kind, secs) => { onSendFile(file, kind, secs, replyTo?.id); setReplyTo(null); }}
        onSendImages={files => { onSendImages(files, replyTo?.id); setReplyTo(null); }}
        onSendLocation={() => { onSendLocation(replyTo?.id); setReplyTo(null); }}/>
    </div>
    <p className="chat-demo-note"><MessageCircle size={14}/> 相片與語音存在私有雲端空間，只有這趟旅行的成員看得到；位置只送到這個聊天室，不會公開。</p>
  </>;
}

// 階段2：雲端共有相簿（photos 表 + 私有 Storage bucket，signed URL 顯示）
function CloudAlbumPage({ trip, cloudTrips, onSelectTrip, photos, loading, error, members, currentUserId, saving, onUpload, onDelete, onCaption }: {
  trip: Trip; cloudTrips: Trip[]; onSelectTrip: (id: string) => void; photos: CloudPhoto[];
  loading: boolean; error: string; members: TripMember[]; currentUserId: string | null;
  saving: boolean; onUpload: (f: FileList | null) => void; onDelete: (photo: CloudPhoto) => void; onCaption: (photo: CloudPhoto, caption: string) => void;
}) {
  const [viewer, setViewer] = useState<CloudPhoto | null>(null);
  const [captionText, setCaptionText] = useState("");
  const nameOf = (userId: string) => userId === currentUserId ? "你" : members.find(m => m.user_id === userId)?.display_name || "旅伴";
  const timeOf = (photo: CloudPhoto) => formatPhotoDateTime(photo.taken_at || photo.created_at);
  const dayGroups = photos.reduce<Array<{ day: string; items: CloudPhoto[] }>>((groups, photo) => {
    const day = timeOf(photo).slice(0, 10) || "日期未記錄";
    const group = groups.find(g => g.day === day);
    if (group) group.items.push(photo); else groups.push({ day, items: [photo] });
    return groups;
  }, []);
  return <>
    <PageHeading eyebrow="LITTLE MOMENTS · CLOUD" title="旅行相簿" description={tripStatus(trip).key === "ended" ? "這趟旅行已結束，仍可補傳照片，回顧回放會自動更新。" : "雲端共有相簿：旅伴上傳的照片大家都看得到，回顧時間軸也會用到。"}
      action={<label className="btn primary upload-btn"><ImagePlus size={17} /> {saving ? "上傳中…" : "上傳照片"}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple disabled={saving} onChange={e => { onUpload(e.target.files); e.target.value = ""; }} /></label>} />
    <CompressionPicker compact/><CloudTripBar trip={trip} cloudTrips={cloudTrips} onSelectTrip={onSelectTrip} note="共有相簿 · 只有旅行成員看得到" />
    {loading ? <p className="trip-load-message" role="status">正在讀取雲端相簿…</p>
      : error ? <p className="auth-feedback error" role="alert">{error}</p>
      : photos.length ? <>{dayGroups.map(group => <section className="album-day" key={group.day} aria-label={`${group.day} 的照片`}>
          <h3 className="album-day-title"><CalendarDays size={16}/> {group.day}<span>{group.items.length} 張</span></h3>
          <div className="photo-masonry">{group.items.map(photo => <figure className="photo-tile uploaded cloud-photo-tile" key={photo.id} role="button" tabIndex={0} aria-label={`放大照片 ${photo.caption || ""}，${timeOf(photo)}`}
            onClick={() => { setViewer(photo); setCaptionText(photo.caption || ""); }}
            onKeyDown={e => { if (e.key === "Enter") { setViewer(photo); setCaptionText(photo.caption || ""); } }}>
            <span className="photo-frame">
              {photo.signedUrl ? <Image width={800} height={600} unoptimized loading="lazy" src={photo.signedUrl} alt={photo.caption || "旅行照片"}/> : <span className="cloud-photo-empty"><Camera size={22}/></span>}
              {photo.uploaded_by === currentUserId && <span className="cloud-photo-delete" onClick={e => e.stopPropagation()}><DeleteButton label="照片" saving={saving} onDelete={() => onDelete(photo)} /></span>}
            </span>
            <figcaption className="photo-meta"><time dateTime={photo.taken_at || photo.created_at}>{timeOf(photo)}</time><span>{nameOf(photo.uploaded_by)}{photo.caption ? ` · ${photo.caption}` : ""}</span></figcaption>
          </figure>)}</div>
        </section>)}</>
      : <div className="empty-state"><Image className="illus illus-empty" src="/illustrations/empty-photo.webp" alt="拿著相機的綠色圖釘" width={800} height={800} loading="lazy" sizes="180px"/><b>共有相簿還是空的</b><span>上傳第一張照片，旅伴馬上看得到。</span></div>}
    {viewer && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setViewer(null); }}>
      <div className="modal-card photo-viewer" role="dialog" aria-modal="true" aria-label="照片大圖">
        <button className="modal-close" onClick={() => setViewer(null)} aria-label="關閉"><X size={19}/></button>
        {viewer.signedUrl ? <Image width={1200} height={900} unoptimized src={viewer.signedUrl} alt={viewer.caption || "旅行照片"}/> : <p className="muted">照片讀取中…</p>}
        <p className="muted">{nameOf(viewer.uploaded_by)} · {timeOf(viewer)}</p>
        {viewer.uploaded_by === currentUserId
          ? <form className="photo-caption-row" onSubmit={e => { e.preventDefault(); onCaption(viewer, captionText.trim()); setViewer({ ...viewer, caption: captionText.trim() }); }}>
              <input value={captionText} onChange={e => setCaptionText(e.target.value)} maxLength={1000} placeholder="寫一句照片說明…" aria-label="照片說明"/>
              <button className="btn primary" type="submit">儲存說明</button>
            </form>
          : <p>{viewer.caption || "（沒有說明）"}</p>}
      </div></div>}
    <div className="album-footnote"><Camera size={15} /> 照片存在私有雲端空間（每張 15MB 以內會自動壓縮，JPG／PNG／WebP／GIF），只有這趟旅行的成員看得到；你只能刪除自己上傳的照片。</div>
  </>;
}
type NearbyPlace = { id: number; name: string; category: string; lat: number; lng: number; distanceKm: number };
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = (d: number) => d * Math.PI / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
const NEARBY_CATEGORIES: Record<string, string> = { attraction: "景點", museum: "博物館", viewpoint: "觀景點", zoo: "動物園", aquarium: "水族館", theme_park: "遊樂園", gallery: "藝廊", historic: "古蹟", park: "公園", garden: "庭園", nature_reserve: "自然保護區" };
// 附近景點：使用者按下按鈕同意後才取得位置；位置只留在瀏覽器，不上傳、不寫入貼文。
function NearbyPlaces() {
  const [state, setState] = useState<"idle" | "locating" | "loading" | "done" | "denied" | "error">("idle");
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [message, setMessage] = useState("");
  const cacheRef = useRef<{ lat: number; lng: number; places: NearbyPlace[] } | null>(null);

  async function fetchNearby(lat: number, lng: number) {
    if (cacheRef.current && haversineKm(lat, lng, cacheRef.current.lat, cacheRef.current.lng) < 0.5) {
      setPlaces(cacheRef.current.places); setState("done"); return;
    }
    setState("loading");
    const query = `[out:json][timeout:20];(node["tourism"~"attraction|museum|viewpoint|zoo|aquarium|theme_park|gallery"]["name"](around:5000,${lat},${lng});way["tourism"~"attraction|museum|viewpoint|zoo|aquarium|theme_park|gallery"]["name"](around:5000,${lat},${lng});node["historic"]["name"](around:5000,${lat},${lng});way["historic"]["name"](around:5000,${lat},${lng});node["leisure"~"park|garden|nature_reserve"]["name"](around:5000,${lat},${lng});way["leisure"~"park|garden|nature_reserve"]["name"](around:5000,${lat},${lng}););out center 60;`;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      let res: Response | null = null;
      for (const endpoint of ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]) {
        try {
          res = await fetch(endpoint, {
            method: "POST", body: `data=${encodeURIComponent(query)}`,
            headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: controller.signal,
          });
          if (res.ok) break;
        } catch { res = null; }
      }
      clearTimeout(timer);
      if (!res || !res.ok) throw new Error("overpass unavailable");
      const data = await res.json() as { elements?: Array<{ id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }> };
      const seen = new Set<string>();
      const list: NearbyPlace[] = (data.elements ?? []).flatMap(el => {
        const plat = el.lat ?? el.center?.lat; const plng = el.lon ?? el.center?.lon;
        const name = el.tags?.["name:zh"] || el.tags?.name;
        if (!name || plat === undefined || plng === undefined || seen.has(name)) return [];
        seen.add(name);
        const kind = el.tags?.tourism || (el.tags?.historic ? "historic" : el.tags?.leisure || "");
        return [{ id: el.id, name, category: NEARBY_CATEGORIES[kind] || "景點", lat: plat, lng: plng, distanceKm: haversineKm(lat, lng, plat, plng) }];
      }).sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 12);
      cacheRef.current = { lat, lng, places: list };
      setPlaces(list); setState("done");
   setMessage(list.length ?"" :"附近 5 公里內暫時找不到景點資料，先看看下方旅伴分享的熱門景點吧");
    } catch {
      setState("error");
      setMessage("附近景點查詢失敗（地圖服務忙碌中），先看看下方旅伴分享的熱門景點，稍後再試一次。");
    }
  }

  function requestLocation() {
    if (!("geolocation" in navigator)) { setState("error"); setMessage("這台裝置不支援定位，先看看下方旅伴分享的熱門景點吧。"); return; }
    setState("locating"); setMessage("");
    navigator.geolocation.getCurrentPosition(
      pos => { void fetchNearby(pos.coords.latitude, pos.coords.longitude); },
      () => { setState("denied"); setMessage("你沒有允許定位，沒關係——先看看下方旅伴分享的熱門景點。想看附近景點時，再按一次按鈕允許即可。"); },
      { timeout: 10000, maximumAge: 300000 },
    );
  }

  return <section className="nearby-card" aria-label="附近景點推薦">
    <div className="nearby-head"><div><p className="eyebrow">NEAR YOU</p><h2><MapPin size={20}/> 你附近的好地方</h2>
    <p className="nearby-privacy">按下按鈕後，瀏覽器會詢問是否允許定位。你的位置只用來推薦附近景點、只留在這台裝置的瀏覽器裡，不會上傳、也不會寫進公開貼文。</p></div>
    <button className="btn primary" onClick={requestLocation} disabled={state === "locating" || state === "loading"}>
      {state === "locating" ? "正在定位…" : state === "loading" ? "正在找附近景點…" : state === "done" ? "重新定位" : "使用我的位置推薦附近景點"}
    </button></div>
    {message && <p className="nearby-message" role="status">{message}</p>}
    {state === "done" && places.length > 0 && <div className="nearby-grid">{places.map(place =>
      <a key={place.id} className="nearby-place" href={`https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`} target="_blank" rel="noopener noreferrer">
        <span className="nearby-place-name"><MapPin size={14}/> {place.name}</span>
        <span className="nearby-place-meta">{place.category} · 距離約 {place.distanceKm < 1 ? `${Math.round(place.distanceKm * 1000)} 公尺` : `${place.distanceKm.toFixed(1)} 公里`}</span>
      </a>)}</div>}
  </section>;
}
function PostForm({ onPost, initial }: { onPost: (e: FormEvent<HTMLFormElement>) => void;
  initial?: { place: string; description: string; category?: string; categories?: string[]; address?: string; region?: string; latitude?: number | null; longitude?: number | null; images?: string[] } | null }) {
  const [previews, setPreviews] = useState<string[]>([]);
  const [placeName, setPlaceName] = useState(initial?.place ?? "");
  useEffect(() => () => previews.forEach(url => URL.revokeObjectURL(url)), [previews]);
  return <form className="stack-form modal-form" onSubmit={onPost}>
    <label>店名／景點搜尋（選了自動帶地址與定位）
      <PlaceSearchInput name="address" defaultValue={initial?.address ?? ""} defaultLatitude={initial?.latitude ?? null}
        defaultLongitude={initial?.longitude ?? null} placeholder="輸入店名或景點，例如：多良車站"
        onPick={name => { if (!placeName.trim()) setPlaceName(name.slice(0, 160)); }}/>
    </label>
    <label>景點名稱<input name="place" required maxLength={160} value={placeName} onChange={e => setPlaceName(e.target.value)} placeholder="例如：台東・多良車站"/></label>
    <fieldset className="category-picker">
      <legend>分類（可複選，至少選一個）</legend>
      <div className="category-options">{POST_CATEGORIES.map(c =>
        <label key={c} className="category-option">
          <input type="checkbox" name="categories" value={c}
            defaultChecked={normalizeCategories(initial?.categories, initial?.category).includes(c)}/>
          <span>{c}</span>
        </label>)}</div>
    </fieldset>
    <label>地區<select name="region" defaultValue={initial?.region || ""}><option value="">依地址自動判斷</option>{REGIONS.slice(1).map(r => <option key={r}>{r}</option>)}</select></label>
    <label>分享一下這裡<textarea name="description" required rows={4} maxLength={4000} defaultValue={initial?.description ?? ""} placeholder="推薦什麼、什麼時候去最棒？"/></label>
    {initial?.images?.length ? <p className="muted">目前有 {initial.images.length} 張照片；不選新照片就保留，選了會整組換掉。</p> : null}
    <label className="btn secondary post-image-picker"><ImagePlus size={16}/> {initial ? "換照片" : "加照片"}（最多 6 張，15MB 內自動壓縮）
      <input type="file" name="post_images" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden
        onChange={e => setPreviews(Array.from(e.target.files ?? []).slice(0, 6).map(file => URL.createObjectURL(file)))}/>
    </label>
    {previews.length > 0 && <div className="post-image-previews">{previews.map((url, i) =>
      <span key={url} style={{ backgroundImage: `url("${url}")` }} role="img" aria-label={`第 ${i + 1} 張預覽`}/>)}</div>}
    <CompressionPicker compact/>
    <button className="btn primary full">{initial ? "儲存貼文修改" : "發布景點分享"}</button>
  </form>;
}
type DetailPost = { key: string; cloudId?: string; demoId?: number; place: string; description: string; address?: string;
  latitude?: number | null; longitude?: number | null; category?: string; categories?: string[]; region?: string; images: string[];
  author: string; authorId?: string; authorAvatar?: string | null; date?: string; mine: boolean };

// 社群卡片文字：超過兩行才折疊，「......顯示更多」接在第二行行尾不佔第三行；兩行內不變。
function ExpandablePostText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      if (expanded) { setOverflowing(true); return; }
      setOverflowing(el.scrollHeight > el.clientHeight + 1);
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, [text, expanded]);
  return <div className="post-text-wrap">
    <p ref={ref} className={`post-text${expanded ? " expanded" : ""}`}>{text}</p>
    {overflowing && !expanded && <button type="button" className="post-text-toggle post-text-more" aria-expanded={false}
      onClick={e => { e.stopPropagation(); setExpanded(true); }}>......顯示更多</button>}
    {overflowing && expanded && <button type="button" className="post-text-toggle" aria-expanded={true}
      onClick={e => { e.stopPropagation(); setExpanded(false); }}>收合</button>}
  </div>;
}
function PostAddressLink({ place, address, latitude, longitude }: { place: string; address?: string; latitude?: number | null; longitude?: number | null }) {
  if (!address) return null;
  return <a className="post-address post-address-link" href={mapsUrl(place, address, latitude, longitude)}
    target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}
    aria-label={`在 Google Maps 看 ${place} 的地址`} title="點開 Google Maps 看地址">
    <MapPin size={14}/><span>{address}</span></a>;
}
function FavoriteSpotRow({ spot, actionLabel, onAction, onRemove, saving }: {
  spot: FavoriteSpot; actionLabel?: string; onAction?: (spot: FavoriteSpot) => void;
  onRemove: (spot: FavoriteSpot) => void; saving?: boolean;
}) {
  return <div className="favorite-row">
    {spot.image && safeImageUrl(spot.image)
      ? <span className="favorite-thumb" style={{ backgroundImage: `url("${spot.image}")` }} aria-hidden="true"/>
      : <span className="favorite-thumb favorite-thumb-empty" aria-hidden="true"><Landmark size={20}/></span>}
    <div className="favorite-copy">
      <b><Star size={14} fill="currentColor"/> {spot.name}</b>
      <span>{[(spot.categories?.length ? spot.categories.join("、") : spot.category), spot.region].filter(Boolean).join(" · ")}</span>
      <PostAddressLink place={spot.name} address={spot.address} latitude={spot.latitude} longitude={spot.longitude}/>
    </div>
    <div className="favorite-actions">
      {actionLabel && onAction && <button type="button" className="btn primary" disabled={saving} onClick={() => onAction(spot)}>{saving ? "加入中…" : actionLabel}</button>}
      <button type="button" className="btn secondary" onClick={() => onRemove(spot)}>取消收藏</button>
    </div>
  </div>;
}
function FavoritePicker({ favorites, saving, onPick, onRemove }: {
  favorites: FavoriteSpot[]; saving: boolean;
  onPick: (spot: FavoriteSpot) => void; onRemove: (spot: FavoriteSpot) => void;
}) {
  return <><p className="eyebrow">MY FAVORITE PLACES</p><h2>從我的收藏加入行程</h2>
    <p className="muted">在碰碰小社群點星星收藏的景點都在這裡，選一個就直接加進目前這天的行程（名稱、地址、座標一起帶入，時間先排 10:00，之後可編輯）。</p>
    {favorites.length
      ? <div className="favorite-list">{favorites.map(spot =>
          <FavoriteSpotRow key={spot.key} spot={spot} actionLabel="加入行程" onAction={onPick} onRemove={onRemove} saving={saving}/>)}</div>
      : <div className="empty-state"><Star className="empty-icon" size={30}/><b>還沒有收藏景點</b>
          <span>到「碰碰小社群」看到喜歡的景點，點右上角星星收藏，之後排行程就能直接選取。</span>
          <Link className="btn primary" href="/community">去社群看看</Link></div>}
  </>;
}
function PostCategoryTags({ categories, max = 3 }: { categories?: string[]; max?: number }) {
  const list = categories?.length ? categories : ["景點"];
  return <span className="post-tags">{list.slice(0, max).map(c =>
    <span className="post-tag" key={c}><Star size={12}/>{c}</span>)}
    {list.length > max && <span className="post-tag">+{list.length - max}</span>}</span>;
}
function CommunityPage({ posts, cloudPosts, favoriteKeys, favoriteCount, signedIn, supabaseConfigured: configured, onAdd, onLike, onToggleFavorite, currentUserId, deletingPost, onDeletePost, onDeleteDemoPost, onEditPost, onEditDemoPost, onApplySharedTemplate, toast }: {
  posts: Post[]; cloudPosts: { items: CloudPost[]; loading: boolean; error: string; loaded: boolean };
  favoriteKeys: Set<string>; favoriteCount: number; signedIn: boolean; supabaseConfigured: boolean;
  onAdd: () => void; onLike: (id: number) => void; onToggleFavorite: (spot: FavoriteSpot) => void;
  currentUserId: string | null; deletingPost: boolean; onDeletePost: (post: CloudPost) => void; onDeleteDemoPost: (id: number) => void;
  onEditPost: (post: CloudPost) => void; onEditDemoPost: (post: Post) => void;
  onApplySharedTemplate: (template: SharedTemplate) => void; toast: (s: string) => void;
}) {
  const cloudMode = configured && cloudPosts.loaded && !cloudPosts.error;
  const [filter, setFilter] = useState("為你推薦");
  const [detail, setDetail] = useState<DetailPost | null>(null);
  const [reactions, setReactions] = useState<PostReaction[]>([]);
  const [demoReactions, setDemoReactions] = useState<Record<string, string[]>>({});
  const [comments, setComments] = useState<PostComment[]>([]);
  const [demoComments, setDemoComments] = useState<Record<string, string[]>>({});
  const [commentText, setCommentText] = useState("");
  const [sortNew, setSortNew] = useState(true);
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("全部地區");
  const [hiddenIds, setHiddenIds] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("hope-trip-hidden-posts") || "[]") as string[]; } catch { return []; } });
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [sharedTemplates, setSharedTemplates] = useState<SharedTemplate[]>([]);
  const [templateDetail, setTemplateDetail] = useState<SharedTemplate | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [showReport, setShowReport] = useState(false);
  useEffect(() => {
    if (!configured) return;
    let active = true;
    const supabase = createClient();
    supabase.from("shared_templates").select("id, author_id, title, destination, description, icon, cover_style, cover_url, days, spots, created_at")
      .order("created_at", { ascending: false }).limit(30)
      .then(async ({ data }) => {
        if (!active || !data) return;
        const rows = data as unknown as SharedTemplate[];
        const ids = [...new Set(rows.map(r => r.author_id))];
        const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, display_name").in("id", ids) : { data: [] };
        const names = new Map((profiles ?? []).map(p => [p.id, p.display_name]));
        if (active) setSharedTemplates(rows.map(r => ({ ...r, spots: Array.isArray(r.spots) ? r.spots : [], author_name: names.get(r.author_id) || "旅伴" })));
      }, () => undefined);
    if (currentUserId) {
      supabase.from("hidden_posts").select("post_id").eq("user_id", currentUserId)
        .then(({ data }) => { if (active && data) setHiddenIds(data.map(r => r.post_id as string)); }, () => undefined);
      supabase.from("user_follows").select("followee_id").eq("follower_id", currentUserId)
        .then(({ data }) => { if (active && data) setFollowingIds(data.map(r => r.followee_id as string)); }, () => undefined);
    }
    return () => { active = false; };
  }, [configured, currentUserId]);
  async function hidePost(post: DetailPost) {
    const key = post.cloudId ?? post.key;
    setHiddenIds(current => { const next = [...new Set([...current, key])]; try { localStorage.setItem("hope-trip-hidden-posts", JSON.stringify(next)); } catch { /* 忽略 */ } return next; });
    setDetail(null);
    toast("已屏蔽這篇貼文，你不會再看到它");
    if (post.cloudId && currentUserId) {
      await createClient().from("hidden_posts").insert({ user_id: currentUserId, post_id: post.cloudId }).then(() => undefined, () => undefined);
    }
  }
  async function reportPost(post: DetailPost) {
    const reason = reportReason.trim();
    if (!reason) { toast("請先寫檢舉原因"); return; }
    if (!post.cloudId || !currentUserId) { toast("登入後才能檢舉雲端貼文"); return; }
    const { error } = await createClient().from("post_reports")
      .upsert({ post_id: post.cloudId, reporter_id: currentUserId, reason }, { onConflict: "post_id,reporter_id" });
    if (error) { toast("檢舉送出失敗，請先執行合併 SQL 再試"); return; }
    setShowReport(false); setReportReason("");
    toast("檢舉已記錄，謝謝你幫忙維護社群");
    void hidePost(post);
  }
  async function toggleFollow(authorId?: string) {
    if (!authorId || !currentUserId) { toast("登入後才能追蹤作者"); return; }
    const following = followingIds.includes(authorId);
    setFollowingIds(current => following ? current.filter(id => id !== authorId) : [...current, authorId]);
    const supabase = createClient();
    const { error } = following
      ? await supabase.from("user_follows").delete().eq("follower_id", currentUserId).eq("followee_id", authorId)
      : await supabase.from("user_follows").insert({ follower_id: currentUserId, followee_id: authorId });
    if (error) { setFollowingIds(current => following ? [...current, authorId] : current.filter(id => id !== authorId)); toast("追蹤操作失敗，請先執行合併 SQL 再試"); return; }
    toast(following ? "已取消追蹤" : "已追蹤這位作者");
  }

  useEffect(() => {
    if (!cloudMode) return;
    let active = true;
    createClient().from("post_reactions").select("post_id, user_id, emoji")
      .then(({ data }) => { if (active && data) setReactions(data as PostReaction[]); }, () => undefined);
    return () => { active = false; };
  }, [cloudMode, cloudPosts.items.length]);

  useEffect(() => {
    if (!detail?.cloudId) return;
    let active = true;
    const supabase = createClient();
    supabase.from("post_comments").select("id, post_id, author_id, content, created_at")
      .eq("post_id", detail.cloudId).order("created_at", { ascending: true })
      .then(async ({ data }) => {
        if (!active || !data) return;
        const ids = [...new Set(data.map(row => row.author_id))];
        const { data: profiles } = ids.length
          ? await supabase.from("profiles").select("id, display_name, avatar_url").in("id", ids)
          : { data: [] as { id: string; display_name: string; avatar_url: string | null }[] };
        const byId = new Map((profiles ?? []).map(p => [p.id, p]));
        if (active) setComments(data.map(row => ({ ...row,
          author_name: byId.get(row.author_id)?.display_name || "旅伴",
          author_avatar_url: byId.get(row.author_id)?.avatar_url ?? null })));
      }, () => undefined);
    return () => { active = false; };
  }, [detail?.cloudId]);

  async function sharePost(post: DetailPost) {
    const url = `${window.location.origin}/community#${post.key}`;
    try {
      if (navigator.share) await navigator.share({ title: post.place, text: post.description, url });
      else { await navigator.clipboard.writeText(url); toast("分享連結已複製"); }
    } catch { /* 使用者取消 */ }
  }
  async function toggleReaction(post: DetailPost, emoji: string) {
    if (!post.cloudId) {
      setDemoReactions(current => {
        const list = current[post.key] ?? [];
        return { ...current, [post.key]: list.includes(emoji) ? list.filter(e => e !== emoji) : [...list, emoji] };
      });
      return;
    }
    if (!currentUserId) { toast("登入後才能按反應喔"); return; }
    const mine = reactions.some(r => r.post_id === post.cloudId && r.user_id === currentUserId && r.emoji === emoji);
    setReactions(current => mine
      ? current.filter(r => !(r.post_id === post.cloudId && r.user_id === currentUserId && r.emoji === emoji))
      : [...current, { post_id: post.cloudId!, user_id: currentUserId, emoji }]);
    const supabase = createClient();
    const { error } = mine
      ? await supabase.from("post_reactions").delete().eq("post_id", post.cloudId).eq("user_id", currentUserId).eq("emoji", emoji)
      : await supabase.from("post_reactions").insert({ post_id: post.cloudId, user_id: currentUserId, emoji });
    if (error) toast("反應送出失敗，請先執行合併 SQL 再試");
  }
  function reactionBar(post: DetailPost) {
    return <div className="post-reactions">{CHAT_REACTIONS.map(emoji => {
      const count = post.cloudId
        ? reactions.filter(r => r.post_id === post.cloudId && r.emoji === emoji).length
        : (demoReactions[post.key] ?? []).filter(e => e === emoji).length;
      const mine = post.cloudId
        ? reactions.some(r => r.post_id === post.cloudId && r.user_id === currentUserId && r.emoji === emoji)
        : (demoReactions[post.key] ?? []).includes(emoji);
      return <button type="button" key={emoji} className={mine ? "post-reaction mine" : "post-reaction"}
        style={mine ? reactionStyle(emoji) : undefined} onClick={e => { e.stopPropagation(); void toggleReaction(post, emoji); }}
        aria-label={`反應：${REACTION_META[emoji]?.label ?? emoji}`} title={REACTION_META[emoji]?.label}>
        <ReactionIcon emoji={emoji} size={15}/>{count > 0 && <span>{count}</span>}</button>;
    })}</div>;
  }
  async function submitComment() {
    const content = commentText.trim();
    if (!content || !detail) return;
    if (!detail.cloudId) {
      setDemoComments(current => ({ ...current, [detail.key]: [...(current[detail.key] ?? []), content] }));
      setCommentText(""); return;
    }
    if (!currentUserId) { toast("登入後才能留言喔"); return; }
    const { data, error } = await createClient().from("post_comments")
      .insert({ post_id: detail.cloudId, author_id: currentUserId, content })
      .select("id, post_id, author_id, content, created_at").single();
    if (error) { toast("留言失敗，請先執行合併 SQL 再試"); return; }
    setComments(current => [...current, { ...(data as PostComment), author_name: "你" }]);
    setCommentText("");
  }
  async function deleteComment(comment: PostComment) {
    const { error } = await createClient().from("post_comments").delete().eq("id", comment.id);
    if (error) { toast("刪除留言失敗"); return; }
    setComments(current => current.filter(c => c.id !== comment.id));
  }

  const cloudDetail = (post: CloudPost): DetailPost => ({
    key: post.id, cloudId: post.id, place: post.place_name, description: post.description,
    address: post.address, latitude: post.latitude, longitude: post.longitude,
    category: postCategories(post)[0], categories: postCategories(post), region: regionOf(post.address, post.region),
    images: (post.image_urls?.length ? post.image_urls : post.image_url ? [post.image_url] : []).filter(u => safeImageUrl(u)),
    author: post.author_name || "旅伴", authorId: post.author_id, authorAvatar: post.author_avatar_url,
    date: new Date(post.created_at).toLocaleDateString("zh-TW"),
    mine: Boolean(currentUserId && post.author_id === currentUserId),
  });
  const demoDetail = (post: Post): DetailPost => ({
    key: `demo-${post.id}`, demoId: post.id, place: post.place, description: post.description, address: post.address,
    latitude: post.latitude, longitude: post.longitude, category: postCategories(post)[0], categories: postCategories(post), region: regionOf(post.address, post.region),
    images: post.images ?? [], author: post.author, mine: post.author === "你",
  });
  const q = query.trim().toLowerCase();
  const matches = (place: string, desc: string, address: string, categories: string[], reg: string, key?: string) =>
    (filter === "為你推薦" || categories.includes(filter) || (filter === "我的收藏" && Boolean(key && favoriteKeys.has(key)))) &&
    (region === "全部地區" || reg === region) &&
    (!q || `${place} ${desc} ${address} ${categories.join(" ")} ${reg}`.toLowerCase().includes(q));
  const visibleCloud = [...cloudPosts.items]
    .filter(post => !hiddenIds.includes(post.id) && matches(post.place_name, post.description, post.address, postCategories(post), regionOf(post.address, post.region), post.id))
    .sort((a, b) => sortNew ? b.created_at.localeCompare(a.created_at) : a.created_at.localeCompare(b.created_at));
  const visibleDemo = posts.filter(post => !hiddenIds.includes(`demo-${post.id}`) && matches(post.place, post.description, post.address ?? "", postCategories(post), regionOf(post.address, post.region), `demo-${post.id}`));

  return <><PageHeading eyebrow="GOOD PLACES, GOOD PEOPLE" title="碰碰小社群" description="分享喜歡的角落，讓下一趟旅行多一點靈感。" action={<Button onClick={onAdd}><Plus size={17}/> {signedIn ? "分享景點" : "登入後分享"}</Button>}/>
  <div className="community-hero"><div><span className="community-tag"><Sparkles size={14}/> TRAVEL INSPIRATION</span><h2>每個好地方，都值得<br/>跟朋友分享。<span><Flower2 size={26}/></span></h2><p>來自旅伴們的私房景點與旅行靈感</p></div><div className="community-hero-art"><Image className="illus illus-wide" src="/illustrations/community-hero.webp" alt="三個圖釘朋友聚在一起分享旅行" width={1200} height={675} loading="lazy" sizes="(max-width: 760px) 90vw, 460px"/></div></div>
  <NearbyPlaces/>
  <div className="region-row">
    <label className="search-box"><Search size={15}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜尋景點、店名、關鍵字" aria-label="搜尋貼文"/></label>
    <label>地區 <select value={region} onChange={e => setRegion(e.target.value)} aria-label="選擇地區">{REGIONS.map(r => <option key={r}>{r}</option>)}</select></label>
    {region !== "全部地區" && <span className="muted">正在看「{region}」的推薦地點，共 {cloudMode ? visibleCloud.length : visibleDemo.length} 篇</span>}
    {hiddenIds.length > 0 && <button type="button" className="filter-chip" onClick={() => { setHiddenIds([]); try { localStorage.removeItem("hope-trip-hidden-posts"); } catch { /* 忽略 */ } if (currentUserId) void createClient().from("hidden_posts").delete().eq("user_id", currentUserId).then(() => undefined, () => undefined); toast("已取消全部屏蔽"); }}>取消屏蔽（{hiddenIds.length}）</button>}
  </div>
  <section className="extra-panel"><h3>旅伴分享的旅行模板</h3>
    <p className="muted">在自己的旅行頁點「發布為社群模板」，別人就能一鍵套用你的行程。</p>
    {sharedTemplates.length ? <div className="shared-template-grid">{sharedTemplates.map(template =>
      <article className="shared-template-card" key={template.id}>
        <b>{template.icon} {template.title}</b>
        <p className="muted">{template.destination} · {template.days} 天 · {template.spots.length} 個景點<br/>{template.author_name} 分享</p>
        <p>{template.description || "（沒有說明）"}</p>
        <div className="extra-row">
          <button type="button" className="btn secondary" onClick={() => setTemplateDetail(template)}>看行程</button>
          <button type="button" className="btn primary" onClick={() => onApplySharedTemplate(template)}>套用這個模板</button>
        </div>
      </article>)}</div>
    : <p className="muted">{configured ? "還沒有人分享模板（或合併 SQL 尚未執行）。" : "設定雲端後就能瀏覽旅伴分享的模板。"}</p>}
  </section>
  {templateDetail && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setTemplateDetail(null); }}>
    <div className="modal-card post-detail" role="dialog" aria-modal="true" aria-label={`${templateDetail.title} 模板詳情`}>
      <button className="modal-close" onClick={() => setTemplateDetail(null)} aria-label="關閉"><X size={19}/></button>
      <h2>{templateDetail.icon} {templateDetail.title}</h2>
      <p className="muted">{templateDetail.destination} · {templateDetail.days} 天 · {templateDetail.author_name} 分享</p>
      <p>{templateDetail.description}</p>
      {templateDetail.spots.map((spot, i) => <div className="packing-item" key={i}>
        <span>Day {spot.day} {spot.time} · {spot.name}{spot.address ? `（${spot.address}）` : ""}</span>
        <a href={mapsUrl(spot.name, spot.address, spot.latitude, spot.longitude)} target="_blank" rel="noopener noreferrer">地圖</a>
      </div>)}
      <button type="button" className="btn primary full" onClick={() => { onApplySharedTemplate(templateDetail); setTemplateDetail(null); }}>套用這個模板建立我的旅行</button>
    </div></div>}
  <div className="community-toolbar"><div>{["為你推薦", "我的收藏", ...POST_CATEGORIES].map(c =>
    <button key={c} type="button" className={`filter-chip ${filter === c ? "active" : ""}`} onClick={() => setFilter(c)}>{c === "我的收藏" ? <><Star size={13} fill="currentColor"/> 我的收藏（{favoriteCount}）</> : c}</button>)}</div>
    <button className="icon-button" onClick={() => { setSortNew(v => !v); toast(sortNew ? "已依最舊分享排序" : "已依最新分享排序"); }} aria-label="切換排序" title={sortNew ? "目前：最新優先" : "目前：最舊優先"}><ChevronDown size={16}/></button></div>
  {configured && cloudPosts.loading && <p className="trip-load-message" role="status">正在讀取社群貼文…</p>}
  {configured && cloudPosts.error && <p className="auth-feedback error" role="alert">{cloudPosts.error}（下方先顯示範例貼文）</p>}
  {!configured && <div className="demo-mode-note" role="note"><Sprout size={15}/> 目前是 <b>Demo 展示模式</b>：社群貼文是本機範例。設定雲端後，未登入也可瀏覽公開貼文，登入可發文與收藏。</div>}
  {cloudMode
    ? visibleCloud.length ? <div className="post-grid">{visibleCloud.map(post => {
        const favorite = favoriteKeys.has(post.id);
        const detailPost = cloudDetail(post);
        return <article className="post-card post-card-clickable" key={post.id} onClick={() => setDetail(detailPost)}>
          <div className="post-art" style={detailPost.images[0] ? { backgroundImage: `url("${detailPost.images[0]}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
            {!detailPost.images[0] && <div className="post-art-emoji"><Landmark size={40}/></div>}
            <PostCategoryTags categories={detailPost.categories}/>
            {detailPost.images.length > 1 && <span className="post-image-count"><ImageIcon size={12}/> {detailPost.images.length}</span>}
            <button className={`post-save${favorite ? " saved" : ""}`} onClick={e => { e.stopPropagation(); onToggleFavorite({ key: post.id, cloudPostId: post.id, name: post.place_name, description: post.description || "", address: post.address || "", category: (detailPost.categories ?? ["景點"]).join("、"), categories: detailPost.categories, region: detailPost.region ?? "", latitude: post.latitude ?? null, longitude: post.longitude ?? null, image: detailPost.images[0] ?? null }); }} aria-label={favorite ? "取消收藏景點" : "收藏景點"} aria-pressed={favorite} title={favorite ? "已收藏，點一下取消" : "收藏到我的收藏"}><Star size={18} fill={favorite ? "currentColor" : "none"}/></button>
          </div>
          <div className="post-content">
            <div className="post-place"><MapPin size={14}/>{post.place_name}</div>
            <ExpandablePostText text={post.description || "（沒有描述）"}/>
            <PostAddressLink place={post.place_name} address={post.address} latitude={post.latitude} longitude={post.longitude}/>
            {reactionBar(detailPost)}
            <div className="post-foot"><AvatarImg className="post-author-avatar" src={post.author_avatar_url} fallback="🌼"/><span>{post.author_name || "旅伴"} 分享 · {detailPost.date}</span>
            <button type="button" onClick={e => { e.stopPropagation(); void sharePost(detailPost); }} aria-label="分享這篇貼文"><Share2 size={14}/></button>
            {detailPost.mine && <span className="post-delete" onClick={e => e.stopPropagation()}><button type="button" className="cloud-action" onClick={() => onEditPost(post)}>編輯</button><DeleteButton label="貼文" saving={deletingPost} onDelete={() => onDeletePost(post)}/></span>}</div>
          </div>
        </article>;
      })}</div>
      : <div className="empty-state"><Image className="illus illus-empty" src="/illustrations/empty-post.webp" alt="拿著鉛筆和公告牌的橘色圖釘" width={800} height={800} loading="lazy" sizes="180px"/><b>{filter === "我的收藏" ? "還沒有收藏的景點" : filter === "為你推薦" ? "還沒有公開貼文" : `還沒有「${filter}」貼文`}</b><span>{filter === "我的收藏" ? "看到喜歡的景點點右上角星星，就會收進這裡，排行程時可直接選取。" : signedIn ? "分享第一個你喜歡的角落吧！" : "登入後就能分享第一個景點。"}</span></div>
  : <><p className="template-note">下方是範例貼文（Demo），不是真實社群資料。</p><div className="post-grid">{visibleDemo.map(post => {
      const detailPost = demoDetail(post);
      return <article className="post-card post-card-clickable" key={post.id} onClick={() => setDetail(detailPost)}>
        <div className="post-art" style={detailPost.images[0] ? { backgroundImage: `url("${detailPost.images[0]}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
          {!detailPost.images[0] && <div className="post-art-emoji"><Landmark size={40}/></div>}
          <PostCategoryTags categories={detailPost.categories}/>
          {detailPost.images.length > 1 && <span className="post-image-count"><ImageIcon size={12}/> {detailPost.images.length}</span>}
          <button className={`post-save${favoriteKeys.has(`demo-${post.id}`) ? " saved" : ""}`} onClick={e => { e.stopPropagation(); onLike(post.id); onToggleFavorite({ key: `demo-${post.id}`, name: post.place, description: post.description, address: post.address ?? "", category: (detailPost.categories ?? ["景點"]).join("、"), categories: detailPost.categories, region: detailPost.region ?? "", latitude: post.latitude ?? null, longitude: post.longitude ?? null, image: detailPost.images[0] ?? null }); }} aria-label={favoriteKeys.has(`demo-${post.id}`) ? "取消收藏景點" : "收藏景點"} aria-pressed={favoriteKeys.has(`demo-${post.id}`)} title="收藏到我的收藏"><Star size={18} fill={favoriteKeys.has(`demo-${post.id}`) ? "currentColor" : "none"}/></button>
        </div>
        <div className="post-content"><div className="post-place"><MapPin size={14}/>{post.place}</div><ExpandablePostText text={post.description}/>
          <PostAddressLink place={post.place} address={post.address} latitude={post.latitude} longitude={post.longitude}/>
          {reactionBar(detailPost)}
          <div className="post-foot"><span className="post-author-avatar"></span><span>{post.author} 分享（範例）</span>
          <button type="button" onClick={e => { e.stopPropagation(); void sharePost(detailPost); }} aria-label="分享這篇貼文"><Share2 size={14}/></button>
          {post.author === "你" && <span className="post-delete" onClick={e => e.stopPropagation()}><button type="button" className="cloud-action" onClick={() => onEditDemoPost(post)}>編輯</button><DeleteButton label="貼文" saving={false} onDelete={() => onDeleteDemoPost(post.id)}/></span>}</div>
        </div></article>;
    })}</div></>}
  {detail && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setDetail(null); }}>
    <div className="modal-card post-detail" role="dialog" aria-modal="true" aria-label={`${detail.place} 貼文詳情`}>
      <button className="modal-close" onClick={() => setDetail(null)} aria-label="關閉"><X size={19}/></button>
      <PostCategoryTags categories={detail.categories} max={6}/>
      <h2>{detail.place}</h2>
      <p className="muted">{detail.author} 分享{detail.date ? ` · ${detail.date}` : ""}</p>
      {detail.images.length > 0 && <div className={`post-detail-images count-${Math.min(detail.images.length, 4)}`}>
        {detail.images.map((src, i) => <a key={src + i} href={src} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={`${detail.place} 照片 ${i + 1}`} loading="lazy"/></a>)}
      </div>}
      <p className="post-detail-text">{detail.description}</p>
      <PostAddressLink place={detail.place} address={detail.address} latitude={detail.latitude} longitude={detail.longitude}/>
      {detail.latitude != null && detail.longitude != null && <a className="post-location-thumb" href={mapsUrl(detail.place, detail.address ?? "", detail.latitude, detail.longitude)} target="_blank" rel="noopener noreferrer" aria-label="在 Google Maps 開啟這個地點">
        <LocationThumb latitude={detail.latitude} longitude={detail.longitude}/><span>點開 Google Maps</span></a>}
      {reactionBar(detail)}
      <div className="post-detail-actions">
        {detail.region && <span className="post-tag"><MapPin size={12}/>{detail.region}</span>}
        {detail.mine && detail.cloudId && <button type="button" className="btn secondary" onClick={() => { const post = cloudPosts.items.find(p => p.id === detail.cloudId); if (post) { setDetail(null); onEditPost(post); } }}><Pencil size={15}/> 編輯貼文</button>}
        {detail.mine && detail.demoId != null && <button type="button" className="btn secondary" onClick={() => { const post = posts.find(p => p.id === detail.demoId); if (post) { setDetail(null); onEditDemoPost(post); } }}><Pencil size={15}/> 編輯貼文</button>}
        {!detail.mine && detail.authorId && <button type="button" className="btn secondary" onClick={() => void toggleFollow(detail.authorId)}><UserPlus size={15}/> {followingIds.includes(detail.authorId) ? "已追蹤作者" : "追蹤作者"}</button>}
        {!detail.mine && <button type="button" className="btn secondary" onClick={() => void hidePost(detail)}><EyeOff size={15}/> 屏蔽這篇</button>}
        {!detail.mine && detail.cloudId && <button type="button" className="btn secondary" onClick={() => setShowReport(v => !v)}><Flag size={15}/> 檢舉</button>}
        <button type="button" className={`btn secondary${favoriteKeys.has(detail.cloudId ?? detail.key) ? " favorite-on" : ""}`} aria-pressed={favoriteKeys.has(detail.cloudId ?? detail.key)} onClick={() => onToggleFavorite({ key: detail.cloudId ?? detail.key, cloudPostId: detail.cloudId, name: detail.place, description: detail.description, address: detail.address ?? "", category: (detail.categories ?? ["景點"]).join("、"), categories: detail.categories, region: detail.region ?? "", latitude: detail.latitude ?? null, longitude: detail.longitude ?? null, image: detail.images[0] ?? null })}><Star size={15} fill={favoriteKeys.has(detail.cloudId ?? detail.key) ? "currentColor" : "none"}/> {favoriteKeys.has(detail.cloudId ?? detail.key) ? "已收藏" : "收藏景點"}</button>
        <button type="button" className="btn secondary" onClick={() => void sharePost(detail)}><Share2 size={15}/> 分享</button>
        <a className="btn secondary" href={mapsUrl(detail.place, detail.address ?? "", detail.latitude, detail.longitude)} target="_blank" rel="noopener noreferrer"><Navigation size={15}/> 地圖導航</a>
      </div>
      {showReport && <form className="extra-row" onSubmit={e => { e.preventDefault(); void reportPost(detail); }}>
        <input value={reportReason} onChange={e => setReportReason(e.target.value)} maxLength={500} placeholder="檢舉原因，例如：廣告、錯誤資訊、不當內容" aria-label="檢舉原因" style={{ flex: 1 }}/>
        <button className="btn primary" type="submit" disabled={!reportReason.trim()}>送出檢舉並屏蔽</button>
      </form>}
      <section className="post-comments">
        <h3>留言</h3>
        {detail.cloudId
          ? comments.length ? comments.map(comment => <div className="post-comment" key={comment.id}>
              <AvatarImg className="post-author-avatar" src={comment.author_avatar_url} fallback="🌼"/>
              <div><b>{comment.author_name || "旅伴"}</b><p>{comment.content}</p></div>
              {currentUserId === comment.author_id && <button type="button" className="icon-button" onClick={() => void deleteComment(comment)} aria-label="刪除留言"><Trash2 size={14}/></button>}
            </div>) : <p className="muted">還沒有留言，來當第一個。</p>
          : (demoComments[detail.key] ?? []).length
            ? (demoComments[detail.key] ?? []).map((text, i) => <div className="post-comment" key={i}><div><b>你</b><p>{text}</p></div></div>)
            : <p className="muted">還沒有留言，來當第一個。</p>}
        <form className="post-comment-form" onSubmit={e => { e.preventDefault(); void submitComment(); }}>
          <input value={commentText} onChange={e => setCommentText(e.target.value)} maxLength={1000}
            placeholder={signedIn || !detail.cloudId ? "寫下你的想法…" : "登入後才能留言"} aria-label="留言輸入"/>
          <button className="btn primary" type="submit" disabled={!commentText.trim()}>留言</button>
        </form>
      </section>
    </div></div>}
  </>;
}
function ProfilePage({ avatar, avatarUrl, avatarSaving, signedIn, displayName, onUploadAvatar, onRemoveAvatar, onSaveName, nameSaving, bio, onSaveBio, bioSaving, onSignOut, onInvitations, favorites, onRemoveFavorite }: { avatar:string; avatarUrl: string | null; avatarSaving: boolean; signedIn: boolean; displayName: string; onUploadAvatar:(f:File)=>void; onRemoveAvatar:()=>void; onSaveName:(name:string)=>void; nameSaving: boolean; bio: string; onSaveBio:(bio:string)=>void; bioSaving: boolean; toast:(s:string)=>void; onSignOut:()=>void; onInvitations:()=>void; favorites: FavoriteSpot[]; onRemoveFavorite: (spot: FavoriteSpot) => void }) {
  const [openPanel, setOpenPanel] = useState<"settings" | "help" | null>(null);
  const avatarSrc = avatarUrl ?? (avatar.startsWith("data:image/") ? avatar : null);
  return <><PageHeading eyebrow="A LITTLE ABOUT YOU" title="我的個人資料" description="讓旅伴更認識你，也可以換一張自己的頭像照片。"/><section className="profile-card"><div className="profile-cover"><span><Sparkles size={18}/></span><span><Cloud size={20}/></span><span><Flower2 size={18}/></span></div><div className="profile-main"><div className="profile-avatar-wrap"><AvatarImg className="profile-avatar" src={avatarSrc} fallback={avatar.startsWith("data:image/") ? "🌼" : avatar}/><label className="avatar-edit" title="上傳頭像照片"><Pencil size={13}/><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={avatarSaving} onChange={e=>{const f=e.target.files?.[0]; if(f) onUploadAvatar(f); e.target.value="";}}/></label></div>
  <div className="avatar-actions">
    <label className="btn secondary">{avatarSaving ? "正在上傳…" : <><Camera size={15}/> 上傳頭像照片</>}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden disabled={avatarSaving} onChange={e=>{const f=e.target.files?.[0]; if(f) onUploadAvatar(f); e.target.value="";}}/></label>
    {avatarSrc && <button className="btn secondary" type="button" disabled={avatarSaving} onClick={onRemoveAvatar}>移除頭像</button>}
  </div>
  <p className="muted avatar-note">{signedIn ? "頭像會存到雲端，聊天、成員列表和社群裡旅伴都看得到（JPG／PNG／WebP／GIF，15MB 以內，會自動壓縮）。" : "目前未登入，頭像只存在這台裝置；登入後上傳會同步給旅伴。"}</p>
  <h2>{displayName || "旅伴"} <span className="profile-name-flower"><Flower2 size={18}/></span></h2>
  <form className="name-edit-form" onSubmit={e => { e.preventDefault(); const input = e.currentTarget.elements.namedItem("display_name") as HTMLInputElement; onSaveName(input.value); }}>
    <label>暱稱（1–60 字）<input key={displayName} name="display_name" required minLength={1} maxLength={60} defaultValue={displayName} autoComplete="nickname" placeholder="大家怎麼稱呼你？"/></label>
    <button className="btn secondary" type="submit" disabled={nameSaving}>{nameSaving ? "正在儲存…" : "儲存暱稱"}</button>
  </form>
 <p className="muted avatar-note">{signedIn ?"暱稱會同步到聊天、成員列表和社群，旅伴都看得到。" :"目前未登入，暱稱只存在這台裝置。"}</p><CompressionPicker/><p className="profile-handle">好碰遊旅伴 · 讓旅途回憶慢慢累積</p>{bio && <p className="profile-bio">{bio}</p>}
  <form className="name-edit-form" onSubmit={e => { e.preventDefault(); const input = e.currentTarget.elements.namedItem("bio") as HTMLTextAreaElement; onSaveBio(input.value); }}>
    <label>自我介紹（最多 200 字）<textarea key={bio} name="bio" rows={3} maxLength={200} defaultValue={bio} placeholder="喜歡怎麼旅行？下次想去哪裡？"/></label>
    <button className="btn secondary" type="submit" disabled={bioSaving}>{bioSaving ? "正在儲存…" : "儲存自我介紹"}</button>
  </form><section className="profile-favorites"><p className="eyebrow">MY FAVORITE PLACES</p><h3><Star size={17} fill="currentColor"/> 我的收藏（{favorites.length}）</h3>
  <p className="muted">{signedIn ? "在碰碰小社群點星星收藏的景點會存在雲端；排行程時點「從收藏加入」就能直接選取。" : "未登入的收藏存在這台裝置；登入後收藏雲端貼文可跨裝置同步。"}</p>
  {favorites.length
    ? <div className="favorite-list">{favorites.map(spot => <FavoriteSpotRow key={spot.key} spot={spot} onRemove={onRemoveFavorite}/>)}</div>
    : <p className="muted">還沒有收藏。去<Link href="/community">碰碰小社群</Link>點星星，把想去的地方先收起來。</p>}
  {favorites.length > 0 && <Link className="btn secondary" href="/itinerary">去排行程，從收藏加入</Link>}
  </section><div className="profile-section"><p className="eyebrow">ACCOUNT SETTINGS</p><button onClick={() => setOpenPanel(openPanel === "settings" ? null : "settings")} aria-expanded={openPanel === "settings"}><span><Settings size={17}/>帳號設定</span><ChevronRight size={16}/></button>{openPanel === "settings" && <div className="profile-panel"><p>{signedIn ? "你已登入，頭像、暱稱和自我介紹會存到雲端，旅伴都看得到。忘記密碼可在登入頁點「忘記密碼？」重設。" : "目前未登入，頭像、暱稱和自我介紹只存在這台裝置；登入後會同步給旅伴。"}</p><CompressionPicker/><p>離線使用：把網站「加入主畫面」後，沒網路也能打開看過的頁面（雲端資料仍需網路）。</p><p>Google 登入需管理者先在 Supabase 後台 Authentication → Providers 開啟 Google；推播通知需後端推播金鑰（VAPID）與排程服務，尚未開通，目前以站內小鈴鐺與聊天未讀紅點通知。</p></div>}<button onClick={onInvitations}><span><Bell size={17}/>旅行邀請通知</span><ChevronRight size={16}/></button><button onClick={() => setOpenPanel(openPanel === "help" ? null : "help")} aria-expanded={openPanel === "help"}><span><CircleHelp size={17}/>使用說明</span><ChevronRight size={16}/></button>{openPanel === "help" && <div className="profile-panel"><ol><li>在「我的旅行」建立旅行，或用範例模板一鍵複製。</li><li>在旅行頁邀請朋友：輸入他的 Email，把網站網址傳給他，請他用同一個 Email 登入後點小鈴鐺接受。</li><li>行程、記帳、相簿、日記、聊天都是旅伴共用的，改了大家馬上看得到。</li><li>照片 15MB 以內會自動壓縮；壓縮方式可在上方選擇。</li><li>旅行結束到「旅行回顧」看距離、花費和照片時間軸，記帳頁會算好誰給誰多少。</li></ol></div>}<button onClick={onSignOut}><span><LogOut size={17}/>登出帳號</span><ChevronRight size={16}/></button></div></div></section></>; }
function InviteForm({ email, setEmail, onSubmit, saving, error, tripName, lastInvitedEmail, onCopyMessage }: { email: string; setEmail: (value: string) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; saving: boolean; error: string; tripName: string; lastInvitedEmail: string; onCopyMessage: () => void }) { return <><p className="eyebrow">INVITE A TRAVEL BUDDY</p><h2>邀請朋友加入「{tripName}」</h2><p className="muted">輸入朋友的電子郵件（還沒註冊也可以先邀請）。網站不會寄送 Email：請把網站網址傳給朋友，請他用同一個 Email 註冊或登入，再點右上角小鈴鐺通知接受邀請。</p>{lastInvitedEmail ? <div className="invite-success" role="status"><b><Mail size={15}/> 邀請已建立</b><span>已邀請 {lastInvitedEmail}。複製下面的訊息貼給朋友，他登入後就能在小鈴鐺通知裡接受。</span><button className="btn primary full" type="button" onClick={onCopyMessage}>複製邀請訊息</button></div> : null}<form className="stack-form modal-form" onSubmit={onSubmit}><label>朋友的電子郵件<input name="invitee_email" required type="email" maxLength={320} autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="friend@example.com"/></label>{error && <p className="auth-feedback error" role="alert">{error}</p>}<button className="btn primary full" type="submit" disabled={saving}>{saving ?"正在建立邀請…" : lastInvitedEmail ?"再邀請一位朋友" :"送出邀請"}</button>{!lastInvitedEmail && <button className="btn secondary full" type="button" onClick={onCopyMessage}>先複製邀請訊息給朋友</button>}</form></>; }
function ModalForm({ type, expense, postInitial, onTrip, onExpense, onDiary, onPlan, onPost }: { type:string; expense?: Expense | null; postInitial?: React.ComponentProps<typeof PostForm>["initial"]; onTrip:(e:FormEvent<HTMLFormElement>)=>void; onExpense:(e:FormEvent<HTMLFormElement>)=>void; onDiary:(e:FormEvent<HTMLFormElement>)=>void; onPlan:(e:FormEvent<HTMLFormElement>)=>void; onPost:(e:FormEvent<HTMLFormElement>)=>void }) { const config: Record<string,{eyebrow:string;title:string;desc:string;submit:string}> = {trip:{eyebrow:"A NEW ADVENTURE",title:"建立一趟新旅行",desc:"先取個名字，再把喜歡的人邀進來。",submit:"建立旅行"},expense:{eyebrow:"TRIP WALLET",title:expense?"編輯這筆支出":"記下一筆支出",desc:"每一筆小花費，都讓旅程更有記憶。",submit:expense?"儲存修改":"儲存支出"},diary:{eyebrow:"TRAVEL JOURNAL",title:"寫下今天的故事",desc:"留一點文字，給未來的自己回味。",submit:"收進旅行手帳"},post:{eyebrow:"SHARE A GOOD PLACE",title:postInitial?"編輯這篇貼文":"分享一個好地方",desc:"讓更多旅伴發現你喜歡的角落。",submit:"發布景點分享"},itinerary:{eyebrow:"ADD A STOP",title:"新增一個景點",desc:"先把想去的地方加進旅行地圖。",submit:"新增景點"}}; const c=config[type]; return <><p className="eyebrow">{c.eyebrow}</p><h2>{c.title}</h2><p className="muted">{c.desc}</p>{type==="trip"?<form className="stack-form modal-form" onSubmit={onTrip}><label>旅行名稱<input name="name" required placeholder="例如：沖繩海島放空日"/></label><label>目的地<input name="place" required placeholder="例如：日本・沖繩"/></label><div className="form-row"><label>開始日期<input name="start" type="date" required defaultValue="2027-03-01"/></label><label>結束日期<input name="end" type="date" required defaultValue="2027-03-03"/></label></div><label>旅行小描述<textarea name="description" placeholder="這次想一起做些什麼？" rows={2}/></label><button className="btn primary full">{c.submit}</button></form>:type==="expense"?<form className="stack-form modal-form" onSubmit={onExpense}><label>支出名稱<input name="title" required defaultValue={expense?.title ??""} placeholder="例如：第一天晚餐"/></label><div className="form-row"><label>金額（新台幣）<input name="amount" required type="number" min="1" step="1" defaultValue={expense?.amount ??""} placeholder="0"/></label><label>分類<select name="category" defaultValue={expense?.category ??"餐飲"}><option>餐飲</option><option>交通</option><option>住宿</option><option>門票</option><option>購物</option><option>其他</option></select></label></div><label>付款人<select name="payer" defaultValue={expense?.payer ??"你"}><option>你</option><option>小安</option><option>阿哲</option><option>米米</option></select></label><button className="btn primary full">{c.submit}</button></form>:type==="diary"?<form className="stack-form modal-form" onSubmit={onDiary}><label>日記標題<input name="title" required placeholder="今天最想記住的事…"/></label><label>旅行故事<textarea name="body" rows={5} required placeholder="寫下今天遇見的風景、味道和心情…"/></label><label className="btn secondary post-image-picker"><ImagePlus size={16}/> 加一張照片<input type="file" name="diary_photo" accept="image/jpeg,image/png,image/webp,image/gif" hidden/></label><button className="btn primary full">{c.submit}</button></form>:type==="post"?<PostForm key={postInitial?.place ?? "new"} onPost={onPost} initial={postInitial}/>:<form className="stack-form modal-form" onSubmit={onPlan}><label>景點名稱<input name="name" required placeholder="例如：嵐山竹林小徑"/></label><label>地址／景點搜尋<PlaceSearchInput name="place" placeholder="輸入景點或地址，例如：嵐山竹林小徑"/></label><div className="form-row"><label>抵達時間<input name="time" type="time" defaultValue="10:00"/></label><label>預計停留<input name="duration" placeholder="約 1.5 小時"/></label></div><label>備註<textarea name="note" rows={2} placeholder="想記下的提醒…"/></label><button className="btn primary full">{c.submit}</button></form>}</>; }

// ===== 階段1：雲端行程／記帳／日記頁面與表單 =====
// 未登入或尚無雲端旅行時，頁面維持 Demo 展示並清楚標示，
// Demo 資料只存在 localStorage，絕不寫進雲端。
function DemoModeNote({ authReady, signedIn, feature }: { authReady: boolean; signedIn: boolean; feature: string }) {
  return <div className="demo-mode-note" role="note">
    <Sprout size={15}/> 目前是 <b>Demo 展示模式</b>：{feature}的範例資料只存在這台裝置的瀏覽器，不會同步給旅伴。
    {authReady && (signedIn
      ? <>你已登入，先到「我的旅行」建立一趟雲端旅行，這裡就會切換成雲端資料。</>
      : <><Link href="/login">登入</Link>並建立雲端旅行後，這裡的資料會存到雲端，旅伴也看得到。</>)}
  </div>;
}

function CloudTripBar({ trip, cloudTrips, onSelectTrip, note }: { trip: Trip; cloudTrips: Trip[]; onSelectTrip: (id: string) => void; note: string }) {
  return <div className="trip-context cloud-trip-bar">
    <span>{trip.emoji}</span>
    <div>
      <b>{trip.name} <span className="trip-source cloud">雲端</span></b>
      <small>{trip.dates} · {note}</small>
    </div>
    {cloudTrips.length > 1 && (
      <label className="cloud-trip-select">切換旅行
        <select value={String(trip.id)} onChange={e => onSelectTrip(e.target.value)} aria-label="選擇雲端旅行">
          {cloudTrips.map(item => <option key={item.id} value={String(item.id)}>{item.name}</option>)}
        </select>
      </label>
    )}
  </div>;
}

// 兩段式刪除確認，避免誤觸，也不用瀏覽器 alert/confirm。
function DeleteButton({ label, saving, onDelete }: { label: string; saving: boolean; onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) return <button type="button" className="cloud-action danger" disabled={saving} onClick={() => setConfirming(true)}>刪除</button>;
  return <span className="cloud-confirm">
    <button type="button" className="cloud-action danger solid" disabled={saving} onClick={onDelete}>{saving ? "刪除中…" : `確認刪除${label}`}</button>
    <button type="button" className="cloud-action" disabled={saving} onClick={() => setConfirming(false)}>取消</button>
  </span>;
}

// 兩段式確認按鈕（退出旅行／移除成員等），不用瀏覽器 confirm。
function ConfirmButton({ label, confirmLabel, saving, onConfirm, className = "cloud-action danger" }: {
  label: string; confirmLabel: string; saving: boolean; onConfirm: () => void; className?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) return <button type="button" className={className} disabled={saving} onClick={() => setConfirming(true)}>{label}</button>;
  return <span className="cloud-confirm">
    <button type="button" className="cloud-action danger solid" disabled={saving} onClick={onConfirm}>{saving ? "處理中…" : confirmLabel}</button>
    <button type="button" className="cloud-action" disabled={saving} onClick={() => setConfirming(false)}>取消</button>
  </span>;
}

function tripDateRange(trip: Trip, extraDates: string[]) {
  const dates = new Set(extraDates);
  if (trip.start && trip.end) {
    const start = new Date(`${trip.start}T00:00:00`);
    const end = new Date(`${trip.end}T00:00:00`);
    for (let d = new Date(start), guard = 0; d <= end && guard < 31; d.setDate(d.getDate() + 1), guard++) {
      dates.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    }
  } else if (trip.start) {
    dates.add(trip.start);
  }
  return [...dates].sort();
}

function CloudItineraryPage({ trip, cloudTrips, onSelectTrip, plans, loading, error, date, setDate, saving, onAdd, onEdit, onDelete, onReorder, favoriteCount, onOpenFavorites }: {
  trip: Trip; cloudTrips: Trip[]; onSelectTrip: (id: string) => void; plans: CloudPlan[];
  loading: boolean; error: string; date: string; setDate: (d: string) => void; saving: boolean;
  onAdd: () => void; onEdit: (plan: CloudPlan) => void; onDelete: (plan: CloudPlan) => void;
  onReorder: (ordered: CloudPlan[]) => void; favoriteCount: number; onOpenFavorites: () => void;
}) {
  const dates = tripDateRange(trip, plans.map(plan => plan.visit_date));
  const activeDate = dates.includes(date) ? date : (dates[0] ?? "");
  const dayPlans = plans.filter(plan => plan.visit_date === activeDate);
  const [activeSpotId, setActiveSpotId] = useState<string | null>(null);
  const [mapFocus, setMapFocus] = useState<{ id: string; nonce: number } | null>(null);
  const mapSpots: MapSpot[] = dayPlans.filter(p => p.latitude != null && p.longitude != null).map(p => ({ id: p.id, name: p.title, time: timeLabel(p.start_time), address: p.address, latitude: p.latitude as number, longitude: p.longitude as number }));
  const selectFromMap = (id: string) => { setActiveSpotId(id); document.getElementById(`plan-card-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); };
  const selectFromCard = (id: string) => { setActiveSpotId(id); setMapFocus(prev => ({ id, nonce: (prev?.nonce ?? 0) + 1 })); };
  const [dragId, setDragId] = useState<string | null>(null);
  return <>
    <PageHeading eyebrow="DAY BY DAY · CLOUD" title="每日行程" description="雲端行程：你和旅伴編輯的是同一份，換裝置也看得到。" action={<div className="heading-actions"><Button secondary onClick={onOpenFavorites}><Star size={17}/> 從收藏加入（{favoriteCount}）</Button><Button onClick={onAdd}><Plus size={17}/> 新增景點</Button></div>}/>
    <CloudTripBar trip={trip} cloudTrips={cloudTrips} onSelectTrip={onSelectTrip} note="行程存於雲端，成員共同編輯"/>
    {loading ? <p className="trip-load-message" role="status">正在讀取雲端行程…</p>
      : error ? <p className="auth-feedback error" role="alert">{error}</p>
      : <>
        {dates.length > 0 && <div className="day-tabs cloud-day-tabs">{dates.map((value, index) => (
          <button className={value === activeDate ? "selected" : ""} onClick={() => setDate(value)} key={value}>
            <small>DAY</small><b>{index + 1}</b><span>{shortDate(value)}</span>
          </button>
        ))}</div>}
        <p className="muted">小提示：拖曳景點卡片可以調整順序。</p>
        <ItineraryMap title="當天景點地圖" spots={mapSpots} missingCount={dayPlans.length - mapSpots.length} activeId={activeSpotId} focus={mapFocus} onSelect={selectFromMap}/>
        <div className="itinerary-layout itinerary-layout-single">
          <div className="timeline">
            {dayPlans.map((plan, planIndex) => (
              <article className="plan-item" key={plan.id} id={`plan-card-${plan.id}`} draggable
                onDragStart={() => setDragId(plan.id)} onDragEnd={() => setDragId(null)}
                onDragOver={e => e.preventDefault()}
                onDrop={e => { e.preventDefault(); if (!dragId || dragId === plan.id) return;
                  const ordered = [...dayPlans]; const from = ordered.findIndex(p => p.id === dragId); const to = ordered.findIndex(p => p.id === plan.id);
                  ordered.splice(to, 0, ordered.splice(from, 1)[0]); onReorder(ordered); }}>
                <div className="timeline-time">{timeLabel(plan.start_time)}</div>
                <div className="timeline-rail"><span className={activeSpotId === plan.id ? "rail-active" : ""}>{planIndex + 1}</span><i/></div>
                <div className={`plan-card${activeSpotId === plan.id ? " plan-card-active" : ""}`} onClick={() => selectFromCard(plan.id)}>
                  <div className="plan-card-top">
                    <span className="drag-handle" title="拖曳排序"><GripVertical size={16}/></span><div><h3>{plan.title}</h3>{plan.address && <p><MapPin size={14}/>{plan.address}</p>}</div>
                    <span className="cloud-actions">
                      <button type="button" className="cloud-action" disabled={saving} onClick={() => onEdit(plan)}>編輯</button>
                      <DeleteButton label="行程" saving={saving} onDelete={() => onDelete(plan)}/>
                    </span>
                  </div>
                  {plan.notes && <p className="plan-note"><Pencil size={12}/> {plan.notes}</p>}
                  <div className="plan-card-foot">
                    <span>{dateLabel(plan.visit_date)}{plan.end_time ? ` · ${timeLabel(plan.start_time)}–${timeLabel(plan.end_time)}` : ""}</span>
                    {(plan.address || plan.latitude != null) && <a href={mapsUrl(plan.title, plan.address, plan.latitude, plan.longitude)} target="_blank" rel="noopener noreferrer"><Navigation size={14}/> Google Maps 導航</a>}
                  </div>
                </div>
              </article>
            ))}
            {dayPlans.length === 0 && <div className="empty-state"><CalendarRange className="empty-icon" size={30}/><b>{dates.length ? "這一天還沒有行程" : "還沒有任何行程"}</b><span>新增第一個想去的地方，旅伴馬上看得到。</span></div>}
            <button className="add-stop" onClick={onAdd}><Plus size={16}/> 把下一個期待的地方加進來</button>
          </div>
        </div>
      </>}
  </>;
}

function CloudExpensesPage({ trip, cloudTrips, onSelectTrip, expenses, shares, members, membersLoading, loading, error, saving, onAdd, onEdit, onDelete, toast }: {
  trip: Trip; cloudTrips: Trip[]; onSelectTrip: (id: string) => void; expenses: CloudExpense[]; shares: CloudShare[];
  members: TripMember[]; membersLoading: boolean; loading: boolean; error: string; saving: boolean;
  onAdd: () => void; onEdit: (expense: CloudExpense) => void; onDelete: (expense: CloudExpense) => void; toast: (s: string) => void;
}) {
  const total = expenses.reduce((sum, item) => sum + item.amount_twd, 0);
  const memberName = (userId: string) => members.find(member => member.user_id === userId)?.display_name || "旅伴";
  const paid = new Map<string, number>();
  const owed = new Map<string, number>();
  expenses.forEach(item => paid.set(item.payer_id, (paid.get(item.payer_id) ?? 0) + item.amount_twd));
  shares.forEach(share => owed.set(share.user_id, (owed.get(share.user_id) ?? 0) + share.share_amount_twd));
  // 淨額 = 已付款 - 應分攤；正數應收、負數應付，再貪婪配對成最少轉帳筆數。
  const balances = members.map(member => ({
    userId: member.user_id,
    name: member.display_name || "旅伴",
    net: (paid.get(member.user_id) ?? 0) - (owed.get(member.user_id) ?? 0),
  }));
  const transfers: Array<{ from: string; to: string; amount: number }> = [];
  const debtors = balances.filter(item => item.net < 0).map(item => ({ ...item, remaining: -item.net })).sort((a, b) => b.remaining - a.remaining);
  const creditors = balances.filter(item => item.net > 0).map(item => ({ ...item, remaining: item.net })).sort((a, b) => b.remaining - a.remaining);
  let di = 0, ci = 0;
  while (di < debtors.length && ci < creditors.length) {
    const amount = Math.min(debtors[di].remaining, creditors[ci].remaining);
    if (amount > 0) transfers.push({ from: debtors[di].name, to: creditors[ci].name, amount });
    debtors[di].remaining -= amount;
    creditors[ci].remaining -= amount;
    if (debtors[di].remaining === 0) di++;
    if (creditors[ci].remaining === 0) ci++;
  }
  const categoryIcons: Record<string, typeof Receipt> = { food: UtensilsCrossed, transport: Bus, lodging: BedDouble, tickets: Ticket, shopping: ShoppingBag, other: Receipt };
  const CategoryIcon = (category: string) => categoryIcons[category] ?? Receipt;
  return <>
    <PageHeading eyebrow="TRAVEL WALLET · CLOUD" title="一起記帳" description={tripStatus(trip).key === "ended" ? "這趟旅行已結束，仍可補記帳，結算會自動更新。" : "雲端記帳：支出與分攤即時同步，結算自動算好誰給誰。"} action={<Button onClick={onAdd}><Plus size={17}/> 新增支出</Button>}/>
    <CloudTripBar trip={trip} cloudTrips={cloudTrips} onSelectTrip={onSelectTrip} note={`${members.length || trip.people} 位旅伴 · 雲端同步`}/>
    <BudgetPanel trip={trip} total={total} toast={toast}
      byCategory={Object.entries(EXPENSE_CATEGORIES).map(([key, label]) => ({ label, amount: expenses.filter(e => e.category === key).reduce((s, e) => s + e.amount_twd, 0) }))}/>
    {loading || membersLoading ? <p className="trip-load-message" role="status">正在讀取雲端記帳…</p>
      : error ? <p className="auth-feedback error" role="alert">{error}</p>
      : <>
        <div className="expense-summary">
          <div className="total-expense"><div className="summary-icon"><Wallet size={20}/></div><span>旅行總支出</span><b>NT$ {total.toLocaleString()}</b><small>目前記錄 {expenses.length} 筆支出</small></div>
          {members.map((member, i) => (
            <div className="person-expense" key={member.user_id}>
              <AvatarImg className={`member-avatar a${i % 4}`} src={member.avatar_url} fallback={["🌼", "🐻", "🐱", "🍀"][i % 4]}/>
              <small>{member.display_name || "旅伴"} 已付款</small>
              <b>NT$ {(paid.get(member.user_id) ?? 0).toLocaleString()}</b>
              <span className="paid-label">應分攤 NT$ {(owed.get(member.user_id) ?? 0).toLocaleString()}</span>
            </div>
          ))}
        </div>
        <div className="ledger-grid">
          <section className="detail-panel expense-list">
            <div className="panel-heading"><div><p className="eyebrow">CLOUD EXPENSES</p><h2>支出明細</h2></div></div>
            {expenses.length ? expenses.map(item => {
              const itemShares = shares.filter(share => share.expense_id === item.id);
              return <div className="expense-row" key={item.id}>
                <span className="expense-icon">{(() => { const Icon = CategoryIcon(item.category); return <Icon size={19}/>; })()}</span>
                <div className="expense-desc">
                  <b>{item.title}</b>
                  <span>{dateLabel(item.spent_on)} · {EXPENSE_CATEGORIES[item.category] ?? "其他"} · {memberName(item.payer_id)} 付款{item.notes ? ` · ${item.notes}` : ""}</span>
                  {itemShares.length > 0 && <span>分攤：{itemShares.map(share => `${memberName(share.user_id)} NT$ ${share.share_amount_twd.toLocaleString()}`).join("、")}</span>}
                </div>
                <strong>NT$ {item.amount_twd.toLocaleString()}</strong>
                <span className="cloud-actions">
                  <button type="button" className="cloud-action" disabled={saving} onClick={() => onEdit(item)}>編輯</button>
                  <DeleteButton label="支出" saving={saving} onDelete={() => onDelete(item)}/>
                </span>
              </div>;
            }) : <div className="empty-state"><Receipt className="empty-icon" size={30}/><b>還沒有支出紀錄</b><span>新增第一筆旅行花費，旅伴馬上看得到。</span></div>}
          </section>
          <aside className="detail-panel split-card">
            <p className="eyebrow">FAIR SHARE</p><h2>分帳結算</h2>
            <div className="split-doodle"><Calculator size={30}/></div>
            {expenses.length === 0
              ? <p>記下第一筆支出後，這裡會算好每個人應收應付。</p>
              : transfers.length === 0
        ? <p>大家剛好互不相欠，不用再轉帳了 </p>
                : <>
                    <p>照下面轉帳就能結清（已用最少筆數配對）：</p>
                    <div className="settlement-list">
                      {transfers.map((transfer, index) => (
                        <div className="settlement-row" key={index}>
                          <span><b>{transfer.from}</b> 給 <b>{transfer.to}</b></span>
                          <strong>NT$ {transfer.amount.toLocaleString()}</strong>
                        </div>
                      ))}
                    </div>
                  </>}
            <div className="split-total"><span>旅行總支出</span><b>NT$ {total.toLocaleString()}</b></div>
          </aside>
        </div>
        <div className="money-demo-note">雲端記帳採新台幣整數金額，均分餘數逐一分配，結算總和與支出一致。</div>
      </>}
  </>;
}

function CloudDiaryPage({ trip, cloudTrips, onSelectTrip, diaries, members, loading, error, saving, onAdd, onEdit, onDelete }: {
  trip: Trip; cloudTrips: Trip[]; onSelectTrip: (id: string) => void; diaries: CloudDiary[]; members: TripMember[];
  loading: boolean; error: string; saving: boolean;
  onAdd: () => void; onEdit: (diary: CloudDiary) => void; onDelete: (diary: CloudDiary) => void;
}) {
  const authorName = (userId: string) => members.find(member => member.user_id === userId)?.display_name || "旅伴";
  return <>
    <PageHeading eyebrow="POSTCARDS FROM OUR TRIP · CLOUD" title="旅行日記" description="雲端手帳：每天一篇，旅伴共同編輯，換裝置也看得到。" action={<Button onClick={onAdd}><Plus size={17}/> 寫一篇日記</Button>}/>
    <CloudTripBar trip={trip} cloudTrips={cloudTrips} onSelectTrip={onSelectTrip} note="旅行手帳 · 旅伴共同編輯"/>
    {loading ? <p className="trip-load-message" role="status">正在讀取雲端日記…</p>
      : error ? <p className="auth-feedback error" role="alert">{error}</p>
      : <div className="diary-list">
          {diaries.map((diary, i) => (
            <article className="diary-entry" key={diary.id}>
       <div className={`diary-entry-art diary-art-${i % 3}`}>{["","",""][i % 3]}</div>
              <div className="diary-entry-copy">
                <span>{dateLabel(diary.entry_date)}</span>
                <h3>{diary.title}</h3>
                {diary.photo_url && safeImageUrl(diary.photo_url) && <Image className="diary-photo" width={800} height={600} unoptimized src={diary.photo_url} alt={`${diary.title} 照片`} loading="lazy"/>}
                <p>{diary.content || "（這一天還沒寫下內容）"}</p>
                <div className="diary-entry-foot"><span>{authorName(diary.created_by)} 建立</span><span>旅伴共同編輯</span></div>
              </div>
              <span className="cloud-actions">
                <button type="button" className="cloud-action" disabled={saving} onClick={() => onEdit(diary)}>編輯</button>
                <DeleteButton label="日記" saving={saving} onDelete={() => onDelete(diary)}/>
              </span>
            </article>
          ))}
          {diaries.length === 0 && <div className="empty-state"><BookOpen className="empty-icon" size={30}/><b>還沒有日記</b><span>寫下第一天的故事，收進雲端手帳。</span></div>}
        </div>}
  </>;
}

function CloudPlanForm({ plan, defaultDate, onSubmit, saving, error }: { plan: CloudPlan | null; defaultDate: string; onSubmit: (e: FormEvent<HTMLFormElement>) => void; saving: boolean; error: string }) {
  return <>
    <p className="eyebrow">{plan ? "EDIT A STOP" : "ADD A STOP"}</p>
    <h2>{plan ? "編輯行程" : "新增一個景點"}</h2>
    <p className="muted">存進雲端後，旅伴會看到同一份行程。</p>
    <form className="stack-form modal-form" onSubmit={onSubmit}>
      <label>景點名稱（必填）<input name="title" required maxLength={160} defaultValue={plan?.title ?? ""} placeholder="例如：嵐山竹林小徑" autoFocus/></label>
      <label>日期（必填）<input name="visit_date" type="date" required defaultValue={plan?.visit_date ?? defaultDate}/></label>
      <div className="form-row">
        <label>開始時間<input name="start_time" type="time" defaultValue={plan?.start_time?.slice(0, 5) ?? "10:00"}/></label>
        <label>結束時間<input name="end_time" type="time" defaultValue={plan?.end_time?.slice(0, 5) ?? ""}/></label>
      </div>
      <label>地址／景點搜尋<PlaceSearchInput name="address" defaultValue={plan?.address ?? ""} defaultLatitude={plan?.latitude ?? null} defaultLongitude={plan?.longitude ?? null} placeholder="輸入景點或地址，例如：嵐山竹林小徑"/></label>
      <label>備註<textarea name="notes" rows={2} maxLength={4000} defaultValue={plan?.notes ?? ""} placeholder="想記下的提醒…"/></label>
      {error && <p className="auth-feedback error" role="alert">{error}</p>}
   <button className="btn primary full" type="submit" disabled={saving}>{saving ?"正在儲存…" : plan ?"儲存修改" :"新增景點"}</button>
    </form>
  </>;
}

function CloudExpenseForm({ expense, shareMemberIds, shareAmounts = {}, members, currentUserId, onSubmit, saving, error }: { expense: CloudExpense | null; shareMemberIds: string[]; shareAmounts?: Record<string, number>; members: TripMember[]; currentUserId: string | null; onSubmit: (e: FormEvent<HTMLFormElement>) => void; saving: boolean; error: string }) {
  return <>
    <p className="eyebrow">TRIP WALLET</p>
    <h2>{expense ? "編輯這筆支出" : "記下一筆支出"}</h2>
    <p className="muted">存進雲端後，分帳結算會自動更新。</p>
    <form className="stack-form modal-form" onSubmit={onSubmit}>
      <label>支出名稱（必填）<input name="title" required maxLength={160} defaultValue={expense?.title ?? ""} placeholder="例如：第一天晚餐" autoFocus/></label>
      <div className="form-row">
        <label>金額（新台幣，必填）<input name="amount" required type="number" min="1" max={MAX_EXPENSE_TWD} step="1" defaultValue={expense?.amount_twd ?? ""} placeholder="0"/></label>
        <label>分類<select name="category" defaultValue={expense?.category ?? "food"}>{Object.entries(EXPENSE_CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      <div className="form-row">
        <label>付款人<select name="payer_id" defaultValue={expense?.payer_id ?? currentUserId ?? members[0]?.user_id} required>
          {members.map(member => <option key={member.user_id} value={member.user_id}>{member.display_name || "旅伴"}{member.user_id === currentUserId ? "（你）" : ""}</option>)}
        </select></label>
        <label>支出日期<input name="spent_on" type="date" required defaultValue={expense?.spent_on ?? todayLocal()}/></label>
      </div>
      <label>分攤方式<select name="split_method" defaultValue="equal">
        <option value="equal">平均分攤</option><option value="custom">自訂金額（下方填每人金額，加總要等於支出）</option>
      </select></label>
      <fieldset className="share-members">
        <legend>分攤成員</legend>
        {members.length ? members.map(member => (
          <label className="share-member" key={member.user_id}>
            <input type="checkbox" name="share_member_ids" value={member.user_id} defaultChecked={!expense || shareMemberIds.includes(member.user_id)}/>
            {member.display_name || "旅伴"}{member.user_id === currentUserId ? "（你）" : ""}
            <input type="number" min="0" step="1" name={`share_amount_${member.user_id}`} defaultValue={shareAmounts[member.user_id] ?? ""} placeholder="自訂金額" aria-label={`${member.display_name || "旅伴"} 自訂分攤金額`} style={{ width: 110, marginLeft: 8 }}/>
          </label>
        )) : <p className="muted">正在讀取旅伴名單…</p>}
      </fieldset>
      <label>備註<input name="notes" maxLength={2000} defaultValue={expense?.notes ?? ""} placeholder="例如：含服務費"/></label>
      {error && <p className="auth-feedback error" role="alert">{error}</p>}
   <button className="btn primary full" type="submit" disabled={saving || members.length === 0}>{saving ?"正在儲存…" : expense ?"儲存修改" :"儲存支出"}</button>
    </form>
  </>;
}

function CloudDiaryForm({ diary, defaultDate, onSubmit, saving, error }: { diary: CloudDiary | null; defaultDate: string; onSubmit: (e: FormEvent<HTMLFormElement>) => void; saving: boolean; error: string }) {
  return <>
    <p className="eyebrow">TRAVEL JOURNAL</p>
    <h2>{diary ? "編輯日記" : "寫下今天的故事"}</h2>
    <p className="muted">每天一篇，旅伴可以共同編輯同一篇。</p>
    <form className="stack-form modal-form" onSubmit={onSubmit}>
      <label>日記標題（必填）<input name="title" required maxLength={160} defaultValue={diary?.title ?? ""} placeholder="今天最想記住的事…" autoFocus/></label>
      <label>日期（必填）<input name="entry_date" type="date" required defaultValue={diary?.entry_date ?? defaultDate}/></label>
      <label>旅行故事<textarea name="content" rows={5} maxLength={12000} defaultValue={diary?.content ?? ""} placeholder="寫下今天遇見的風景、味道和心情…"/></label>
      {diary?.photo_url && <p className="muted">已有照片；不選新照片就保留。</p>}
      <label className="btn secondary post-image-picker"><ImagePlus size={16}/> 加一張照片（15MB 內自動壓縮）<input type="file" name="diary_photo" accept="image/jpeg,image/png,image/webp,image/gif" hidden/></label>
      {error && <p className="auth-feedback error" role="alert">{error}</p>}
   <button className="btn primary full" type="submit" disabled={saving}>{saving ?"正在儲存…" : diary ?"儲存修改" :"收進旅行手帳"}</button>
    </form>
  </>;
}

function CreateTripForm({ onSubmit, saving, error }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void | Promise<void>; saving: boolean; error: string }) {
  const [name, setName] = useState("");
  const [destination, setDestination] = useState("");
  const [emoji, setEmoji] = useState("🧳");
  const [cover, setCover] = useState("gradient:mint");
  const emojiTouched = useRef(false);
  return <>
    <p className="eyebrow">A NEW ADVENTURE</p>
    <h2>建立一趟新旅行</h2>
    <p className="muted">先把旅程的基本資料收進手帳，再選一個標誌和背景，像 Notion 一樣。</p>
    <form className="stack-form modal-form" onSubmit={onSubmit}>
      <label>旅行名稱（必填）<input name="name" required maxLength={100} placeholder="例如：沖繩海島放空日" autoFocus
        value={name} onChange={e => setName(e.target.value)} /></label>
      <label>目的地<input name="destination" maxLength={160} placeholder="例如：日本・沖繩" value={destination}
        onChange={e => { setDestination(e.target.value); if (!emojiTouched.current) setEmoji(defaultEmojiFor(e.target.value)); }} /></label>
      <TripStylePicker emoji={emoji} setEmoji={v => { emojiTouched.current = true; setEmoji(v); }}
        cover={cover} setCover={setCover} previewName={name} previewPlace={destination}/>
      <div className="form-row">
        <label>開始日期<input name="start_date" type="date" /></label>
        <label>結束日期<input name="end_date" type="date" /></label>
      </div>
      <label>旅行簡介<textarea name="description" maxLength={2000} placeholder="這趟旅行想做些什麼？" rows={3}/></label>
      {error && <p className="auth-feedback error" role="alert">{error}</p>}
   <button className="btn primary full" type="submit" disabled={saving}>{saving ?"正在建立旅行…" :"建立旅行"}</button>
    </form>
  </>;
}

function TripSettingsForm({ trip, onSubmit, saving, error, onDelete }: { trip: Trip; onSubmit: (event: FormEvent<HTMLFormElement>) => void | Promise<void>; saving: boolean; error: string; onDelete: () => void }) {
  const [name, setName] = useState(trip.name);
  const [destination, setDestination] = useState(trip.place === "目的地待補" ? "" : trip.place);
  const [emoji, setEmoji] = useState(trip.emoji || "🧳");
  const [cover, setCover] = useState(trip.cover || "gradient:mint");
  return <>
    <p className="eyebrow">TRIP SETTINGS</p>
    <h2><Settings size={15}/> 旅行設置</h2>
    <p className="muted">改旅行名稱、目的地、日期、標誌和背景圖，儲存後旅行卡和封面會一起更新。</p>
    <form className="stack-form modal-form" onSubmit={onSubmit}>
      <label>旅行名稱（必填）<input name="name" required maxLength={100} placeholder="例如：沖繩海島放空日" autoFocus
        value={name} onChange={e => setName(e.target.value)} /></label>
      <label>目的地<input name="destination" maxLength={160} placeholder="例如：日本・沖繩"
        value={destination} onChange={e => setDestination(e.target.value)} /></label>
      <TripStylePicker emoji={emoji} setEmoji={setEmoji} cover={cover} setCover={setCover}
        previewName={name} previewPlace={destination} initialCoverUrl={trip.coverUrl}/>
      <div className="form-row">
        <label>開始日期<input name="start_date" type="date" defaultValue={trip.start || ""} /></label>
        <label>結束日期<input name="end_date" type="date" defaultValue={trip.end || ""} /></label>
      </div>
      <label>旅行簡介<textarea name="description" maxLength={2000} placeholder="這趟旅行想做些什麼？" rows={3}
        defaultValue={trip.description === "一起出發，慢慢收集旅途回憶。" ? "" : trip.description}/></label>
      {error && <p className="auth-feedback error" role="alert">{error}</p>}
   <button className="btn primary full" type="submit" disabled={saving}>{saving ?"正在儲存…" :"儲存旅行設置"}</button>
    </form>
    <div className="trip-settings-danger">
      <b>刪除這趟旅行</b>
      <span>整趟旅行和裡面的行程、記帳、日記、聊天、相簿都會一起刪掉，救不回來。</span>
      <button type="button" className="btn danger-outline" onClick={onDelete} disabled={saving}><Trash2 size={15}/> 刪除旅行…</button>
    </div>
  </>;
}

function DeleteTripForm({ trip, onConfirm, onCancel, saving, error }: { trip: Trip; onConfirm: () => void; onCancel: () => void; saving: boolean; error: string }) {
  const [countdown, setCountdown] = useState(5);
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);
  return <>
    <p className="eyebrow">DELETE TRIP</p>
    <h2><Trash2 size={15}/> 刪除「{trip.name}」？</h2>
    <p className="delete-warning">{trip.source === "supabase"
      ? <>這趟雲端旅行會<strong className="delete-danger">整趟刪除</strong>：<strong className="delete-danger">成員、邀請、行程、記帳、日記、聊天訊息和相簿照片都會一起消失</strong>，旅伴也看不到了。<strong className="delete-danger">刪了就救不回來</strong>，請先確定真的不要了。</>
      : <>這趟本機旅行和它自己的行程會<strong className="delete-danger">整趟刪除</strong>，<strong className="delete-danger">刪了就救不回來</strong>。</>}</p>
    <form className="stack-form modal-form" onSubmit={e => { e.preventDefault(); if (countdown === 0 && !saving) onConfirm(); }}>
      <p className="delete-countdown" aria-live="polite">{countdown > 0 ? `請先看完上面的警告，再想一想… ${countdown} 秒後才能刪除` : "倒數結束，確定不要這趟旅行了嗎？"}</p>
      {error && <p className="auth-feedback error" role="alert">{error}</p>}
      <button className="btn danger full" type="submit" disabled={countdown > 0 || saving}>{saving ? "正在刪除…" : countdown > 0 ? `確定刪除（${countdown}）` : "確定刪除，救不回來"}</button>
      <button className="btn secondary full" type="button" onClick={onCancel} disabled={saving}>先不要刪</button>
    </form>
  </>;
}

/* ===== 2026-12-19 大更新元件 ===== */
type SharedSpot = { day: number; time: string; name: string; address: string; latitude?: number | null; longitude?: number | null; note?: string };
type SharedTemplate = { id: string; author_id: string; title: string; destination: string; description: string; icon: string; cover_style: string; cover_url: string | null; days: number; spots: SharedSpot[]; created_at: string; author_name?: string };
type NextSpot = { name: string; date: string; time: string; address?: string; latitude?: number | null; longitude?: number | null };

function NextStopCard({ spots }: { spots: NextSpot[] }) {
  const today = todayLocal();
  const upcoming = [...spots].filter(s => s.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const next = upcoming[0] ?? [...spots].sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!next) return <section className="next-stop-card"><span className="eyebrow">NEXT STOP</span><h3>還沒有下一站</h3><p className="muted">到行程管理加第一個景點，這裡就會顯示下一站。</p><Link className="btn primary" href="/itinerary">前往行程管理</Link></section>;
  return <section className="next-stop-card"><span className="eyebrow">NEXT STOP · 下一站</span>
    <h3><MapPin size={18}/> {next.name}</h3>
    <p className="muted">{dateLabel(next.date)} {next.time}{next.address ? ` · ${next.address}` : ""}</p>
    <div className="extra-row"><Link className="btn primary" href="/itinerary">看行程</Link>
    <a className="btn secondary" href={mapsUrl(next.name, next.address ?? "", next.latitude, next.longitude)} target="_blank" rel="noopener noreferrer"><Navigation size={15}/> 導航</a></div>
  </section>;
}

const WEATHER_LABEL: Record<number, string> = { 0: "晴朗", 1: "大致晴朗", 2: "局部多雲", 3: "陰天", 45: "霧", 48: "霧凇", 51: "毛毛雨", 53: "毛毛雨", 55: "毛毛雨", 61: "小雨", 63: "雨", 65: "大雨", 71: "小雪", 73: "雪", 75: "大雪", 80: "陣雨", 81: "陣雨", 82: "大陣雨", 95: "雷雨", 96: "雷雨冰雹", 99: "雷雨冰雹" };
function WeatherCard({ place, latitude, longitude }: { place: string; latitude?: number | null; longitude?: number | null }) {
  const [days, setDays] = useState<Array<{ date: string; label: string; min: number; max: number; rain: number }>>([]);
  const [status, setStatus] = useState("正在查天氣…");
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        let lat = latitude ?? null, lng = longitude ?? null;
        if (lat == null || lng == null) {
          const query = place.split(/[・·,，]/).pop()?.trim() || place;
          const geo = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=zh&format=json`);
          const geoData = await geo.json() as { results?: Array<{ latitude: number; longitude: number }> };
          lat = geoData.results?.[0]?.latitude ?? null; lng = geoData.results?.[0]?.longitude ?? null;
        }
        if (lat == null || lng == null) { if (active) setStatus("查不到這個目的地的天氣，行程加了定位景點後會更準。"); return; }
        const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`);
        if (!res.ok) throw new Error("weather failed");
        const data = await res.json() as { daily?: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: Array<number | null> } };
        if (!active || !data.daily) return;
        setDays(data.daily.time.map((date, i) => ({ date, label: WEATHER_LABEL[data.daily!.weather_code[i]] ?? "天氣變化", min: Math.round(data.daily!.temperature_2m_min[i]), max: Math.round(data.daily!.temperature_2m_max[i]), rain: data.daily!.precipitation_probability_max[i] ?? 0 })));
        setStatus("");
      } catch { if (active) setStatus("天氣暫時查不到（Open-Meteo），不影響其他功能。"); }
    })();
    return () => { active = false; };
  }, [place, latitude, longitude]);
  return <section className="extra-panel"><h3><CloudSun size={18}/> {place} 未來 7 天天氣</h3>
    {status ? <p className="muted">{status}</p> : <div className="weather-days">{days.map(day =>
      <div className="weather-day" key={day.date}><b>{shortDate(day.date)}</b><div>{day.label}</div>
      <div>{day.min}°–{day.max}°C</div><small>降雨 {day.rain}%</small></div>)}</div>}
    <small className="muted">資料來源 Open-Meteo，免金鑰即時查詢。</small></section>;
}

type PackingItem = { id: string; label: string; checked: boolean };
function PackingList({ tripId, cloud, toast }: { tripId: string; cloud: boolean; toast: (s: string) => void }) {
  const [items, setItems] = useState<PackingItem[]>([]);
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const localKey = `hope-trip-packing-${tripId}`;
  useEffect(() => {
    let active = true;
    if (!cloud) {
      queueMicrotask(() => { try { setItems(JSON.parse(localStorage.getItem(localKey) || "[]") as PackingItem[]); } catch { setItems([]); } });
      return;
    }
    createClient().from("packing_items").select("id, label, checked").eq("trip_id", tripId).order("created_at", { ascending: true })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) { setStatus("打包清單還沒開通：執行合併 SQL 後就能和旅伴共用。"); return; }
        setItems((data ?? []) as PackingItem[]);
      }, () => { if (active) setStatus("打包清單讀取失敗，請稍後再試。"); });
    return () => { active = false; };
  }, [tripId, cloud, localKey]);
  const saveLocal = (next: PackingItem[]) => { setItems(next); try { localStorage.setItem(localKey, JSON.stringify(next)); } catch { /* 忽略 */ } };
  async function add() {
    const label = text.trim(); if (!label) return;
    setText("");
    if (!cloud) { saveLocal([...items, { id: String(Date.now()), label, checked: false }]); return; }
    const { data, error } = await createClient().from("packing_items").insert({ trip_id: tripId, label }).select("id, label, checked").single();
    if (error) { toast("新增失敗，請先執行合併 SQL 再試"); return; }
    setItems(current => [...current, data as PackingItem]);
  }
  async function toggle(item: PackingItem) {
    const next = items.map(i => i.id === item.id ? { ...i, checked: !i.checked } : i);
    if (!cloud) { saveLocal(next); return; }
    setItems(next);
    const { error } = await createClient().from("packing_items").update({ checked: !item.checked }).eq("id", item.id);
    if (error) { setItems(items); toast("更新失敗，請稍後再試"); }
  }
  async function remove(item: PackingItem) {
    if (!cloud) { saveLocal(items.filter(i => i.id !== item.id)); return; }
    const { error } = await createClient().from("packing_items").delete().eq("id", item.id);
    if (error) { toast("刪除失敗，請稍後再試"); return; }
    setItems(current => current.filter(i => i.id !== item.id));
  }
  const done = items.filter(i => i.checked).length;
  return <section className="extra-panel"><h3><Luggage size={18}/> 打包清單 {items.length ? `（${done}/${items.length}）` : ""}</h3>
    {status && <p className="muted">{status}</p>}
    {items.length ? items.map(item => <div className={`packing-item ${item.checked ? "done" : ""}`} key={item.id}>
      <input type="checkbox" checked={item.checked} onChange={() => void toggle(item)} aria-label={`勾選 ${item.label}`}/>
      <span>{item.label}</span>
      <button type="button" className="icon-button" onClick={() => void remove(item)} aria-label={`刪除 ${item.label}`}><Trash2 size={15}/></button>
    </div>) : <p className="muted">還沒加東西，先加護照、充電器、雨傘吧。</p>}
    <form className="extra-row" onSubmit={e => { e.preventDefault(); void add(); }}>
      <input value={text} onChange={e => setText(e.target.value)} maxLength={120} placeholder="例如：行動電源" aria-label="新增打包項目"/>
      <button className="btn primary" type="submit" disabled={!text.trim()}>加入</button>
    </form>
    <small className="muted">{cloud ? "雲端共用，旅伴看得到勾選狀態。" : "本機清單，只存在這台裝置。"}</small>
  </section>;
}

function BudgetPanel({ trip, total, byCategory, toast }: { trip: Trip; total: number; byCategory: Array<{ label: string; amount: number }>; toast: (s: string) => void }) {
  const localKey = `hope-trip-budget-${trip.id}`;
  const [budget, setBudget] = useState<number>(() => {
    if (trip.budget) return trip.budget;
    try { return Number(localStorage.getItem(localKey)) || 0; } catch { return 0; }
  });
  const [input, setInput] = useState("");
  const [currency, setCurrency] = useState("TWD");
  useEffect(() => { if (trip.budget) queueMicrotask(() => setBudget(trip.budget!)); }, [trip.budget]);
  async function save() {
    const value = Math.max(0, Math.floor(Number(input) || 0));
    setBudget(value); setInput("");
    try { localStorage.setItem(localKey, String(value)); } catch { /* 忽略 */ }
    if (trip.source === "supabase") {
      const { error } = await createClient().from("trips").update({ budget_twd: value || null }).eq("id", String(trip.id));
      if (error) { toast("預算先存在這台裝置；執行合併 SQL 後會同步雲端"); return; }
      toast("預算已存進雲端，旅伴看得到");
    } else toast("預算已存在這台裝置");
  }
  const pct = budget > 0 ? Math.min(100, Math.round(total / budget * 100)) : 0;
  const cur = CURRENCIES[currency];
  const maxCat = Math.max(1, ...byCategory.map(c => c.amount));
  return <section className="extra-panel"><h3><Wallet size={18}/> 預算與分類統計</h3>
    {budget > 0 ? <>
      <p>已花 NT$ {total.toLocaleString()} / 預算 NT$ {budget.toLocaleString()}（{pct}%）
        {total > budget ? <b> 已超支 NT$ {(total - budget).toLocaleString()}</b> : <> 還剩 NT$ {(budget - total).toLocaleString()}</>}</p>
      <div className={`budget-bar ${total > budget ? "over" : ""}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }}/></div>
    </> : <p className="muted">還沒設定這趟旅行的預算。</p>}
    <form className="extra-row" onSubmit={e => { e.preventDefault(); void save(); }}>
      <input type="number" min="0" step="1" value={input} onChange={e => setInput(e.target.value)} placeholder="設定總預算（新台幣）" aria-label="旅行總預算"/>
      <button className="btn secondary" type="submit" disabled={!input}>儲存預算</button>
      <label>換算顯示 <select value={currency} onChange={e => setCurrency(e.target.value)} aria-label="幣別換算">
        {Object.entries(CURRENCIES).map(([code, c]) => <option key={code} value={code}>{c.label}</option>)}
      </select></label>
      <span>總支出約 {cur.symbol} {Math.round(total * cur.rate).toLocaleString()}{currency !== "TWD" ? "（固定約略匯率，僅供參考）" : ""}</span>
    </form>
    {byCategory.some(c => c.amount > 0) && <div className="category-bars">
      {byCategory.filter(c => c.amount > 0).sort((a, b) => b.amount - a.amount).map(c =>
        <div className="category-bar" key={c.label}><span>{c.label}</span>
          <i><b style={{ width: `${Math.round(c.amount / maxCat * 100)}%` }}/></i>
          <span>NT$ {c.amount.toLocaleString()}</span></div>)}
    </div>}
  </section>;
}
