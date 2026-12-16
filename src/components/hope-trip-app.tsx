"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  Album, ArrowLeft, ArrowRight, Bell, BookOpen, CalendarDays, Camera,
  ChevronDown, ChevronRight, CircleHelp, Compass, Heart,
  Home, ImagePlus, LogOut, MapPin, Menu, MessageCircle, MoreHorizontal, Plus,
  Search, Send, Settings, Share2, Sparkles, Star, Sun, Users, Wallet, X,
} from "lucide-react";

type Trip = { id: string | number; name: string; place: string; dates: string; start: string; end: string; people: number; tone: string; emoji: string; description: string; source?: "demo" | "supabase" };
type Expense = { id: number; title: string; amount: number; category: string; payer: string; date: string };
type Diary = { id: number; title: string; day: string; body: string };
type Post = { id: number; place: string; author: string; description: string; emoji: string; liked: boolean; rating: string };
type Message = { id: number; author: string; text: string; time: string; mine?: boolean };
type Plan = { id: number; day: number; time: string; name: string; place: string; note: string; emoji: string };
type TripMember = { user_id: string; role: "owner" | "member"; joined_at: string; display_name: string; avatar_url: string | null };
type MyTripInvitation = { invitation_id: string; trip_id: string; trip_name: string; destination: string; owner_name: string; created_at: string; expires_at: string | null };
type OwnerTripInvitation = { invitation_id: string; invitee_email: string; invitee_name: string; created_at: string; expires_at: string | null };
// 階段1 雲端資料型別（對應 itinerary_items / expenses / expense_shares / diary_entries）
type CloudPlan = { id: string; trip_id: string; title: string; visit_date: string; start_time: string | null; end_time: string | null; address: string; notes: string; created_by: string };
type CloudExpense = { id: string; trip_id: string; title: string; amount_twd: number; category: string; payer_id: string; spent_on: string; notes: string; created_by: string };
type CloudShare = { id: string; expense_id: string; user_id: string; share_amount_twd: number };
type CloudDiary = { id: string; trip_id: string; entry_date: string; title: string; content: string; created_by: string };
type CloudList<T> = { tripId: string | null; items: T[]; loading: boolean; error: string };
const emptyCloudList = <T,>(): CloudList<T> => ({ tripId: null, items: [], loading: false, error: "" });
const EXPENSE_CATEGORIES: Record<string, string> = { food: "餐飲", transport: "交通", lodging: "住宿", tickets: "門票", shopping: "購物", other: "其他" };
const MAX_EXPENSE_TWD = 10000000; // 與階段0 migration 的金額上限一致
function todayLocal() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
function dateLabel(value: string) { return value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$1/$2/$3"); }
function shortDate(value: string) { const m = value.match(/^\d{4}-(\d{2})-(\d{2})$/); return m ? `${Number(m[1])}/${Number(m[2])}` : value; }
function timeLabel(value: string | null) { return value ? value.slice(0, 5) : "未定"; }
// 雲端錯誤中文化：不把資料庫原始訊息直接丟給使用者
function friendlyCloudError(error: unknown, fallback: string) {
  const message = errorMessage(error, "");
  if (/permission denied|row-level security|42501/i.test(message)) return "權限不足：請確認你是這趟旅行的成員，且已在 Supabase 執行階段0的安全 migration。";
  if (/duplicate key|unique/i.test(message)) return "這一天已經有一篇日記了，請改編輯那一篇。";
  if (/check constraint|violates/i.test(message)) return "資料格式不正確，請檢查日期、時間與金額後再試。";
  if (/failed to fetch|network/i.test(message)) return "目前無法連線，請檢查網路後再試。";
  if (/jwt|not authenticated|401/i.test(message)) return "登入狀態已過期，請重新登入。";
  return fallback;
}

const starterTrips: Trip[] = [
  { id: 1, name: "京都慢慢散步", place: "日本・京都", dates: "2026/12/18 — 12/22", start: "2026-12-18", end: "2026-12-22", people: 4, tone: "lavender", emoji: "⛩️", description: "一起迷路、一起吃抹茶的冬日旅行。", source: "demo" },
  { id: 2, name: "台南吃吃喝喝", place: "台灣・台南", dates: "2027/01/08 — 01/10", start: "2027-01-08", end: "2027-01-10", people: 3, tone: "peach", emoji: "🍮", description: "把口袋名單通通吃一遍！", source: "demo" },
  { id: 3, name: "花東看海計畫", place: "台灣・花蓮", dates: "2027/02/14 — 02/16", start: "2027-02-14", end: "2027-02-16", people: 5, tone: "blue", emoji: "🌊", description: "沿著海線收集陽光與風景。", source: "demo" },
];
const startExpenses: Expense[] = [
  { id: 1, title: "京都町家民宿", amount: 8400, category: "住宿", payer: "小安", date: "12/18" },
  { id: 2, title: "機場巴士車票", amount: 920, category: "交通", payer: "阿哲", date: "12/18" },
  { id: 3, title: "抹茶拿鐵和點心", amount: 680, category: "餐飲", payer: "小安", date: "12/19" },
];
const startPosts: Post[] = [
  { id: 1, place: "京都・哲學之道", author: "小安", description: "早上人很少，沿著水道散步超療癒，記得帶一杯熱咖啡。", emoji: "🍁", liked: false, rating: "散步推薦" },
  { id: 2, place: "台南・漁光島", author: "米米", description: "夕陽把整片海染成橘色，坐在沙灘上發呆就是最好的行程。", emoji: "🌅", liked: true, rating: "私房景點" },
  { id: 3, place: "花蓮・山度空間", author: "阿哲", description: "海景咖啡配上山線的風，窗邊的位置一定要先預約！", emoji: "☕", liked: false, rating: "咖啡地圖" },
];
const startPlans: Plan[] = [
  { id: 1, day: 1, time: "09:30", name: "抵達關西國際機場", place: "大阪府泉佐野市", emoji: "✈️", note: "搭乘 HARUKA 前往京都" },
  { id: 2, day: 1, time: "13:00", name: "錦市場吃午餐", place: "京都市中京區", emoji: "🍡", note: "先吃豆乳甜甜圈！" },
  { id: 3, day: 1, time: "15:30", name: "清水寺散步", place: "京都市東山區", emoji: "⛩️", note: "沿著二年坂慢慢走" },
  { id: 4, day: 2, time: "10:00", name: "嵐山竹林小徑", place: "京都市右京區", emoji: "🎋", note: "想搭小火車的要提早買票" },
  { id: 5, day: 2, time: "13:30", name: "渡月橋與午餐", place: "京都市右京區", emoji: "🍱", note: "試試看湯豆腐料理" },
];
const navItems = [
  { href: "/", label: "首頁", icon: Home }, { href: "/trips", label: "我的旅行", icon: Compass },
  { href: "/itinerary", label: "行程管理", icon: CalendarDays }, { href: "/expenses", label: "共同記帳", icon: Wallet },
  { href: "/album", label: "旅行相簿", icon: Album }, { href: "/diary", label: "每日日記", icon: BookIcon },
  { href: "/chat", label: "旅行聊天室", icon: MessageCircle }, { href: "/community", label: "碰碰小社群", icon: Heart },
];
function BookIcon(props: React.ComponentProps<"svg">) { return <BookOpen {...props} />; }
const imageFor = (place: string) => place.includes("京都") ? "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1200&q=85" : place.includes("台南") ? "https://images.unsplash.com/photo-1545569341-9eb8b30979d9?auto=format&fit=crop&w=1200&q=85" : "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=85";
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
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export default function HopeTripApp() {
  const pathname = usePathname();
  const router = useRouter();
  const section = pathname.split("/").filter(Boolean)[0] || "home";
  const authPage = section === "login" || section === "register";
  const [trips, setTrips] = useState<Trip[]>(starterTrips);
  const [expenses, setExpenses] = useState<Expense[]>(startExpenses);
  const [plans, setPlans] = useState<Plan[]>(startPlans);
  const [posts, setPosts] = useState<Post[]>(startPosts);
  const [messages, setMessages] = useState<Message[]>([
    { id: 1, author: "小安", text: "民宿訂好囉！離車站走路大概 8 分鐘 🏠", time: "10:24" },
    { id: 2, author: "米米", text: "太棒了～我來整理附近早餐店的口袋名單！", time: "10:31" },
    { id: 3, author: "阿哲", text: "大家想不想找一天去嵐山？聽說冬天很美", time: "10:42" },
    { id: 4, author: "你", text: "想！我把竹林小徑加進行程 ✨", time: "10:45", mine: true },
  ]);
  const [diaries, setDiaries] = useState<Diary[]>([
    { id: 1, title: "抵達京都的第一天", day: "Day 1・12 月 18 日", body: "一下飛機就感受到京都清涼的冬風。放好行李後，我們鑽進巷子裡找到一間小小的烏龍麵店。熱呼呼的湯，讓旅程正式開始了。" },
    { id: 2, title: "在清水寺遇見楓紅", day: "Day 2・12 月 19 日", body: "今天的陽光剛剛好。沿著二年坂慢慢走，轉角的烤糰子香氣讓我們又停下來了。" },
  ]);
  const [modal, setModal] = useState("");
  const [toast, setToast] = useState("");
  const [chatText, setChatText] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [avatar, setAvatar] = useState("🌼");
  const [savedPhotos, setSavedPhotos] = useState<string[]>([]);
  const [activeDay, setActiveDay] = useState(1);
  const [hydrated, setHydrated] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [profileDisplayName, setProfileDisplayName] = useState("旅伴");
  const [authReady, setAuthReady] = useState(false);
  const [cloudTrips, setCloudTrips] = useState<Trip[]>([]);
  const [cloudTripsLoading, setCloudTripsLoading] = useState(false);
  const [cloudTripsError, setCloudTripsError] = useState("");
  const [tripSaving, setTripSaving] = useState(false);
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
  const [cloudPlanDate, setCloudPlanDate] = useState("");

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

      if (!userId) return;

      Promise.resolve(supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle())
        .then(({ data }) => {
          if (!active || requestId !== profileRequest) return;
          const savedName = data?.display_name?.trim();
          setProfileDisplayName(savedName || fallbackName || "旅伴");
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
    if (!authReady) return;
    if (!authUserId) return;

    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setCloudTripsLoading(true);
      setCloudTripsError("");
      Promise.resolve(createClient().from("trips")
        .select("id, name, destination, description, start_date, end_date, created_at, trip_members(count)")
        .order("created_at", { ascending: false }))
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
            emoji: "🧳",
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
    loadList("plans", setPlans, startPlans, item =>
      hasStrings("time", "name", "place", "note", "emoji")(item) && typeof item.day === "number");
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
      const rawAvatar = localStorage.getItem("hope-trip-avatar");
      const parsedAvatar: unknown = rawAvatar ? JSON.parse(rawAvatar) : null;
      if (typeof parsedAvatar === "string" && parsedAvatar.length <= 8) queueMicrotask(() => setAvatar(parsedAvatar));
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
    save("avatar", avatar);
  }, [hydrated, trips, expenses, plans, posts, diaries, messages, savedPhotos, avatar]);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(""), 2600); return () => clearTimeout(id); }, [toast]);
  useEffect(() => {
    if (!modal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !tripSaving && !inviteSaving && !cloudSaving) setModal("");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modal, tripSaving, inviteSaving, cloudSaving]);

  const visibleTrips = [...cloudTrips, ...trips];
  const tripPathId = section === "trip" ? pathname.split("/").filter(Boolean)[1] : undefined;
  const activeTrip = (tripPathId ? visibleTrips.find(trip => String(trip.id) === tripPathId) : undefined)
    || visibleTrips.find(trip => trip.source === "supabase" && String(trip.id) === selectedTripId)
    || visibleTrips.find(trip => trip.source === "supabase")
    || starterTrips[0];
  const currentTripId = activeTrip.source === "supabase" ? String(activeTrip.id) : null;
  const cloudMode = Boolean(authUserId && currentTripId);
  const tripRosterReady = Boolean(currentTripId && tripMembersTripId === currentTripId);
  const isTripOwner = tripRosterReady && tripMembers.some(member => member.role === "owner" && member.user_id === authUserId);
  const title = section === "trip" ? activeTrip.name : ({ home: "我的小旅行", trips: "我的旅行", itinerary: "每日行程", expenses: "一起記帳", album: "旅行相簿", diary: "旅行日記", chat: "旅伴聊天室", community: "碰碰小社群", profile: "我的個人資料" } as Record<string, string>)[section] || "我的小旅行";
  const totalExpense = expenses.reduce((sum, item) => sum + item.amount, 0);
  const members = ["小安", "阿哲", "米米", "你"];
  const showToast = (message: string) => setToast(message);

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
      Promise.resolve(supabase.from("trip_members").select("user_id, role, joined_at").eq("trip_id", currentTripId).order("joined_at", { ascending: true }))
      .then(async ({ data, error }) => {
        if (error) throw error;
        const rows = (data ?? []) as Array<{ user_id: string; role: "owner" | "member"; joined_at: string }>;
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
        .select("id, trip_id, title, visit_date, start_time, end_time, address, notes, created_by")
        .eq("trip_id", tripId)
        .order("visit_date", { ascending: true })
        .order("start_time", { ascending: true, nullsFirst: false })
        .order("sort_order", { ascending: true }))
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
      Promise.resolve(supabase.from("diary_entries")
        .select("id, trip_id, entry_date, title, content, created_by")
        .eq("trip_id", tripId)
        .order("entry_date", { ascending: false }))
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
      const payload = { trip_id: currentTripId, title, visit_date: visitDate, start_time: startTime, end_time: endTime, address, notes };
      const query = editingPlan
        ? supabase.from("itinerary_items").update(payload).eq("id", editingPlan.id).eq("trip_id", currentTripId)
        : supabase.from("itinerary_items").insert({ ...payload, created_by: authUserId });
      const { data, error } = await query.select("id, trip_id, title, visit_date, start_time, end_time, address, notes, created_by").single();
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
      showToast(editingPlan ? "行程已更新到雲端 📍" : "行程已存進雲端，旅伴也看得到 📍");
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
      showToast("行程已從雲端刪除 🗑️");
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
    const validShareIds = shareMemberIds.filter(id => tripMembers.some(member => member.user_id === id));
    if (!validShareIds.length) { setCloudFormError("至少勾選一位分攤成員。"); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(spentOn)) { setCloudFormError("請選擇支出日期。"); return; }
    if (notes.length > 2000) { setCloudFormError("備註太長了，請縮短一點。"); return; }
    setCloudSaving(true);
    setCloudFormError("");
    const supabase = createClient();
    let createdExpenseId: string | null = null;
    try {
      const { data, error } = await supabase.from("expenses").insert({
        trip_id: currentTripId, title, amount_twd: amount, category,
        payer_id: payerId, spent_on: spentOn, notes, split_method: "equal", created_by: authUserId,
      }).select("id, trip_id, title, amount_twd, category, payer_id, spent_on, notes, created_by").single();
      if (error) throw error;
      const saved = data as CloudExpense;
      createdExpenseId = saved.id;
      // 整數均分：餘數逐一分給前面的分攤成員，總和與支出金額一致。
      const base = Math.floor(amount / validShareIds.length);
      const remainder = amount - base * validShareIds.length;
      const shareRows = validShareIds.map((userId, index) => ({
        expense_id: saved.id, user_id: userId, share_amount_twd: base + (index < remainder ? 1 : 0),
      }));
      const { data: savedShares, error: shareError } = await supabase.from("expense_shares").insert(shareRows)
        .select("id, expense_id, user_id, share_amount_twd");
      if (shareError) throw shareError;
      setCloudExpenses(current => current.tripId !== currentTripId ? current : { ...current, items: [saved, ...current.items] });
      setCloudShares(current => [...current, ...((savedShares ?? []) as CloudShare[])]);
      setModal("");
      showToast("支出已存進雲端，分帳自動算好了 🧾");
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
      showToast("支出已從雲端刪除 🗑️");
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
      const payload = { trip_id: currentTripId, entry_date: entryDate, title, content };
      const query = editingDiary
        ? supabase.from("diary_entries").update(payload).eq("id", editingDiary.id).eq("trip_id", currentTripId)
        : supabase.from("diary_entries").insert({ ...payload, created_by: authUserId });
      const { data, error } = await query.select("id, trip_id, entry_date, title, content, created_by").single();
      if (error) throw error;
      const saved = data as CloudDiary;
      setCloudDiaries(current => current.tripId !== currentTripId ? current : {
        ...current,
        items: [...current.items.filter(item => item.id !== saved.id), saved]
          .sort((a, b) => b.entry_date.localeCompare(a.entry_date)),
      });
      setEditingDiary(null);
      setModal("");
      showToast(editingDiary ? "日記已更新到雲端 📔" : "日記已存進雲端手帳 📔");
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
      showToast("日記已從雲端刪除 🗑️");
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
      setInviteEmail("");
      setModal("");
      showToast(`已向 ${invitation.invitee_email} 發出待接受邀請 ✉️`);
    } catch (error) {
      setInviteError(errorMessage(error, "邀請失敗，請稍後再試。"));
    } finally {
      setInviteSaving(false);
    }
  }

  async function acceptTripInvitation(invitationId: string) {
    try {
      const { data, error } = await createClient().rpc("accept_trip_invitation_by_id", { p_invitation_id: invitationId });
      if (error) throw error;
      if (!data) throw new Error("邀請沒有完成，請重新整理後再試。");
      setMyInvitations(current => current.filter(invitation => invitation.invitation_id !== invitationId));
      setTripRefreshVersion(version => version + 1);
      showToast("已加入旅行！旅行空間正在更新 🧳");
    } catch (error) {
      showToast(errorMessage(error, "接受邀請失敗，請稍後再試。"));
    }
  }

  function openTripCreator() {
    setTripError("");
    if (!authReady) {
      showToast("正在確認登入狀態，請稍候一下 🌱");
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
    const start = String(data.get("start_date") || "") || null;
    const end = String(data.get("end_date") || "") || null;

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
        body: JSON.stringify({ name, destination, description, start_date: start, end_date: end }),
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
        emoji: "🧳",
        description: row.description || "一起出發，慢慢收集旅途回憶。",
        source: "supabase",
      }, ...current.filter(trip => trip.id !== row.id)]);
      setModal("");
      showToast("旅行已建立並存進雲端，出發吧 🧳");
    } catch (error) {
      setTripError(`建立失敗：${errorMessage(error, "未知錯誤，請稍後再試。")}`);
    } finally {
      setTripSaving(false);
    }
  }
  function submitExpense(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget); const amount = Math.round(Number(d.get("amount")));
    if (!String(d.get("title") || "").trim() || amount <= 0) return;
    setExpenses([{ id: Date.now(), title: String(d.get("title")), amount, category: String(d.get("category")), payer: String(d.get("payer")), date: "今天" }, ...expenses]); setModal(""); showToast("支出新增完成 ✨");
  }
  function submitDiary(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget); const titleText = String(d.get("title") || "").trim(); const body = String(d.get("body") || "").trim();
    if (!titleText || !body) return;
    setDiaries([{ id: Date.now(), title: titleText, day: `Day ${diaries.length + 1}・今天`, body }, ...diaries]); setModal(""); showToast("日記已收進旅行手帳 📔");
  }
  function submitPlan(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget); const name = String(d.get("name") || "").trim();
    if (!name) return;
    setPlans([...plans, { id: Date.now(), day: activeDay, time: String(d.get("time") || "10:00"), name, place: String(d.get("place") || "京都"), note: String(d.get("note") || ""), emoji: "📍" }]);
    setModal(""); showToast(`已加入 Day ${activeDay} 行程 📍`);
  }
  function submitPost(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget); const place = String(d.get("place") || "").trim(); const description = String(d.get("description") || "").trim();
    if (!place || !description) return;
    setPosts([{ id: Date.now(), place, author: "你", description, emoji: "📍", liked: false, rating: "新分享" }, ...posts]); setModal(""); showToast("景點分享已發布 🌷");
  }
  function sendMessage(e: FormEvent<HTMLFormElement>) { e.preventDefault(); if (!chatText.trim()) return; setMessages([...messages, { id: Date.now(), author: "你", text: chatText.trim(), time: new Date().toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" }), mine: true }]); setChatText(""); }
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
      if (section === "register") {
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
    const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
    const selected = Array.from(files).slice(0, 6);
    const accepted = selected.filter(file =>
      ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type) &&
      file.size <= MAX_PHOTO_BYTES);
    if (!accepted.length) {
      showToast("請選擇 2MB 以內的 JPG、PNG、WebP 或 GIF 照片 📸");
      return;
    }
    if (accepted.length < selected.length) {
      showToast("有些照片格式或大小不符，已略過，只加入符合的照片 📸");
    }
    const readers = accepted.map(file => new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    }));
    Promise.all(readers).then(images => {
      const valid = images.filter((image): image is string => Boolean(image));
      if (!valid.length) {
        showToast("照片讀取失敗，請換一張再試 📸");
        return;
      }
      setSavedPhotos(current => [...valid, ...current].slice(0, 12));
      showToast("照片已加入本機 Demo 相簿 📸");
    });
  }

  if (authPage) return <div className="auth-wrap"><Link href="/" className="brand auth-brand"><span className="brand-mark">✿</span><span>好碰遊 <small>HOPE TRIP</small></span></Link><div className="auth-card"><div className="auth-art">🧳<span>✦</span><i>☁️</i></div><p className="eyebrow">{section === "login" ? "WELCOME BACK" : "YOUR JOURNEY STARTS HERE"}</p><h1>{section === "login" ? "旅伴，歡迎回來！" : "一起展開新旅程"}</h1><p className="muted center">{section === "login" ? "登入後繼續整理你們的小旅行" : "建立帳號，把每一趟旅行收進手帳"}</p><form className="stack-form" onSubmit={submitAuth}><label>電子郵件<input name="email" required type="email" autoComplete="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="hello@example.com" /></label><label>密碼<input name="password" required type="password" minLength={8} autoComplete={section === "login" ? "current-password" : "new-password"} placeholder="至少 8 個字元" /></label>{section === "register" && <label>暱稱（1–60 字）<input name="display_name" required minLength={1} maxLength={60} autoComplete="nickname" placeholder="大家怎麼稱呼你？" /></label>}{authError && <p className="auth-feedback error" role="alert">{authError}</p>}{authMessage && <p className="auth-feedback success" role="status">{authMessage}</p>}<button className="btn primary full" type="submit" disabled={authLoading}>{authLoading ? "請稍候…" : section === "login" ? "登入好碰遊" : "建立我的帳號"}<ArrowRight size={17}/></button>{section === "register" && <button className="auth-resend" type="button" onClick={resendConfirmation} disabled={authLoading}>{authLoading ? "請稍候…" : "已經註冊了？重新寄送確認信"}</button>}</form><div className="auth-switch">{section === "login" ? <>還沒有帳號？ <Link href="/register">免費註冊</Link></> : <>已經有帳號了？ <Link href="/login">登入</Link></>}</div><p className="demo-note">{supabaseConfigured ? "🌱 帳號會透過 Supabase Auth 建立與驗證" : `🌱 ${SUPABASE_NOT_CONFIGURED}`}</p></div><Link href="/" className="back-link"><ArrowLeft size={15}/> 回到首頁</Link></div>;

  return <div className="app-frame">
    <aside className={`sidebar ${mobileMenu ? "open" : ""}`}>
      <Link href="/" className="brand"><span className="brand-mark">✿</span><span>好碰遊<small>HOPE TRIP</small></span></Link>
      <div className="nav-caption">一起去旅行</div>
      <nav className="side-nav">{navItems.map(({ href, label, icon: Icon }) => <Link key={href} href={href} onClick={() => setMobileMenu(false)} className={`nav-link ${(section === "home" ? href === "/" : href === `/${section}`) ? "selected" : ""}`}><Icon size={18} strokeWidth={1.8}/>{label}{label === "旅行聊天室" && <span className="nav-dot"/>}</Link>)}</nav>
      <div className="sidebar-trip"><div className="sidebar-trip-top"><span className="mini-emoji">{activeTrip.emoji}</span><span className="live-dot"/></div><p>最近的小旅行</p><strong>{activeTrip.name}</strong><span>{activeTrip.source === "supabase" ? "雲端旅行空間" : "Demo 範例旅行"}</span><Link href={`/trip/${activeTrip.id}`}>打開旅行空間 <ArrowRight size={14}/></Link></div>
      <div className="sidebar-bottom"><Link href="/profile" className={`nav-link ${section === "profile" ? "selected" : ""}`}><Settings size={18}/>個人資料</Link><div className="demo-label"><span/>{cloudMode ? "雲端旅行模式" : "Demo 展示模式"}</div></div>
    </aside>

    <main className="main-area">
      <header className="topbar"><button className="icon-button mobile-menu-button" onClick={() => setMobileMenu(!mobileMenu)} aria-label="開啟導覽"><Menu size={21}/></button><div className="crumb">好碰遊 <span>/</span> <b>{title}</b></div><div className="top-actions"><button className="icon-button notification" onClick={() => router.push("/")} aria-label="前往旅行邀請"><Bell size={19}/>{myInvitations.length > 0 && <i/>}</button><Link href="/profile" className="user-chip"><span className="avatar">{avatar}</span><span>嗨，{profileDisplayName || "旅伴"}</span><ChevronDown size={14}/></Link></div></header>
      {mobileMenu && <button className="mobile-scrim" onClick={() => setMobileMenu(false)} aria-label="關閉導覽"/>}
      <div className="page-content">
        {section === "home" && <Dashboard displayName={profileDisplayName} trips={visibleTrips} onCreate={openTripCreator} invitations={myInvitations} invitationsLoading={myInvitationsLoading} invitationsError={myInvitationsError} onAcceptInvitation={acceptTripInvitation} />}
        {section === "trips" && <TripsPage trips={visibleTrips} onCreate={openTripCreator} canCreate={authReady && Boolean(authUserId)} authReady={authReady} loading={cloudTripsLoading} error={cloudTripsError} />}
        {section === "trip" && <TripPage trip={activeTrip} members={tripRosterReady ? tripMembers : []} membersLoading={Boolean(currentTripId) && (!tripRosterReady || tripMembersLoading)} membersError={tripRosterReady ? tripMembersError : ""} isOwner={isTripOwner} invitations={tripRosterReady && isTripOwner ? ownerInvitations : []} invitationsError={tripRosterReady && isTripOwner ? ownerInvitationsError : ""} onInvite={() => { setInviteError(""); setInviteEmail(""); setModal("invite"); }} onOpenItinerary={() => router.push("/itinerary")} />}
        {section === "itinerary" && (cloudMode
          ? <CloudItineraryPage trip={activeTrip} cloudTrips={cloudTrips} onSelectTrip={setSelectedTripId} plans={cloudPlans.tripId === currentTripId ? cloudPlans.items : []} loading={cloudPlans.tripId !== currentTripId || cloudPlans.loading} error={cloudPlans.tripId === currentTripId ? cloudPlans.error : ""} date={cloudPlanDate} setDate={setCloudPlanDate} saving={cloudSaving} onAdd={() => { setEditingPlan(null); openCloudModal("cloud-plan"); }} onEdit={plan => { setEditingPlan(plan); openCloudModal("cloud-plan"); }} onDelete={deleteCloudPlan} toast={showToast}/>
          : <><DemoModeNote authReady={authReady} signedIn={Boolean(authUserId)} feature="行程管理"/><ItineraryPage plans={plans.filter(item => item.day === activeDay)} day={activeDay} setDay={setActiveDay} onAdd={() => setModal("itinerary")} toast={showToast}/></>)}
        {section === "expenses" && (cloudMode
          ? <CloudExpensesPage trip={activeTrip} cloudTrips={cloudTrips} onSelectTrip={setSelectedTripId} expenses={cloudExpenses.tripId === currentTripId ? cloudExpenses.items : []} shares={cloudShares} members={tripRosterReady ? tripMembers : []} membersLoading={!tripRosterReady || tripMembersLoading} loading={cloudExpenses.tripId !== currentTripId || cloudExpenses.loading} error={cloudExpenses.tripId === currentTripId ? cloudExpenses.error : ""} saving={cloudSaving} onAdd={() => openCloudModal("cloud-expense")} onDelete={deleteCloudExpense} />
          : <><DemoModeNote authReady={authReady} signedIn={Boolean(authUserId)} feature="共同記帳"/><ExpensesPage expenses={expenses} members={members} total={totalExpense} onAdd={() => setModal("expense")} toast={showToast} /></>)}
        {section === "album" && <AlbumPage photos={savedPhotos} onUpload={addPhotos} />}
        {section === "diary" && (cloudMode
          ? <CloudDiaryPage trip={activeTrip} cloudTrips={cloudTrips} onSelectTrip={setSelectedTripId} diaries={cloudDiaries.tripId === currentTripId ? cloudDiaries.items : []} members={tripRosterReady ? tripMembers : []} loading={cloudDiaries.tripId !== currentTripId || cloudDiaries.loading} error={cloudDiaries.tripId === currentTripId ? cloudDiaries.error : ""} saving={cloudSaving} onAdd={() => { setEditingDiary(null); openCloudModal("cloud-diary"); }} onEdit={diary => { setEditingDiary(diary); openCloudModal("cloud-diary"); }} onDelete={deleteCloudDiary} />
          : <><DemoModeNote authReady={authReady} signedIn={Boolean(authUserId)} feature="旅行日記"/><DiaryPage diaries={diaries} onAdd={() => setModal("diary")} /></>)}
        {section === "chat" && <ChatPage messages={messages} text={chatText} setText={setChatText} onSend={sendMessage} toast={showToast} />}
        {section === "community" && <CommunityPage posts={posts} onAdd={() => setModal("post")} onLike={id => setPosts(posts.map(p => p.id === id ? {...p, liked: !p.liked} : p))} toast={showToast} />}
        {section === "profile" && <ProfilePage avatar={avatar} displayName={profileDisplayName} setAvatar={setAvatar} toast={showToast} onSignOut={signOut} onInvitations={() => router.push("/")} />}
        {!["home", "trips", "trip", "itinerary", "expenses", "album", "diary", "chat", "community", "profile"].includes(section) && (
          <div className="empty-state not-found-state">
            <span className="not-found-emoji">🧭</span>
            <b>找不到這個頁面</b>
            <span>這個角落還沒被探索，先回首頁看看小旅行吧！</span>
            <Link className="btn primary" href="/">回到首頁</Link>
          </div>
        )}
      </div>
    </main>

    <nav className="mobile-nav">{navItems.slice(0, 5).map(({ href, label, icon: Icon }) => <Link key={href} href={href} className={(section === "home" ? href === "/" : href === `/${section}`) ? "active" : ""}><Icon size={20}/><span>{label === "我的旅行" ? "旅行" : label === "行程管理" ? "行程" : label === "共同記帳" ? "記帳" : label === "旅行相簿" ? "相簿" : "首頁"}</span></Link>)}</nav>
    {toast && <div className="toast" role="status" aria-live="polite"><span>✓</span>{toast}</div>}
    {modal && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !tripSaving && !inviteSaving && !cloudSaving) setModal(""); }}><div className="modal-card" role="dialog" aria-modal="true"><button className="modal-close" onClick={() => !tripSaving && !inviteSaving && !cloudSaving && setModal("")} aria-label="關閉" disabled={tripSaving || inviteSaving || cloudSaving}><X size={19}/></button>{modal === "trip" ? <CreateTripForm onSubmit={submitTrip} saving={tripSaving} error={tripError}/> : modal === "invite" ? <InviteForm email={inviteEmail} setEmail={setInviteEmail} onSubmit={submitInvite} saving={inviteSaving} error={inviteError}/> : modal === "cloud-plan" ? <CloudPlanForm plan={editingPlan} defaultDate={cloudPlanDate || activeTrip.start || todayLocal()} onSubmit={submitCloudPlan} saving={cloudSaving} error={cloudFormError}/> : modal === "cloud-expense" ? <CloudExpenseForm members={tripRosterReady ? tripMembers : []} currentUserId={authUserId} onSubmit={submitCloudExpense} saving={cloudSaving} error={cloudFormError}/> : modal === "cloud-diary" ? <CloudDiaryForm diary={editingDiary} defaultDate={activeTrip.start || todayLocal()} onSubmit={submitCloudDiary} saving={cloudSaving} error={cloudFormError}/> : <ModalForm type={modal} onTrip={submitTrip} onExpense={submitExpense} onDiary={submitDiary} onPlan={submitPlan} onPost={submitPost} />}</div></div>}
  </div>;
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) { return <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="muted">{description}</p></div>{action}</div>; }
function Button({ children, onClick, secondary = false }: { children: ReactNode; onClick: () => void; secondary?: boolean }) { return <button onClick={onClick} className={`btn ${secondary ? "secondary" : "primary"}`}>{children}</button>; }
function TripCover({ trip, small = false }: { trip: Trip; small?: boolean }) { return <div className={`trip-cover ${trip.tone} ${small ? "small" : ""}`} style={{ backgroundImage: `linear-gradient(180deg, transparent, rgba(43,56,48,.36)), url("${imageFor(trip.place)}")` }}><span className="cover-place"><MapPin size={13}/>{trip.place}</span><span className="cover-sticker">{trip.emoji}</span></div>; }
function Dashboard({ displayName, trips, onCreate, invitations, invitationsLoading, invitationsError, onAcceptInvitation }: { displayName: string; trips: Trip[]; onCreate: () => void; invitations: MyTripInvitation[]; invitationsLoading: boolean; invitationsError: string; onAcceptInvitation: (id: string) => void }) {
  return <>
    <section className="welcome-banner"><div className="welcome-copy"><span className="sun-tag"><Sun size={14}/> 今天也適合出發</span><h1>嗨，{displayName || "旅伴"} <span>👋</span><br/>準備好下一趟旅行了嗎？</h1><p>把想去的地方、想吃的美食，<br className="desktop-break"/>和喜歡的人一起慢慢收進手帳裡。</p><Button onClick={onCreate}><Plus size={17}/> 建立新旅行</Button></div><div className="welcome-art"><div className="cloud cloud-one">☁</div><div className="sun-circle"/><div className="mountain mountain-back"/><div className="mountain mountain-front"/><div className="travel-stamp">HOPE<br/>TRIP<br/><span>✿</span></div><div className="little-plane">✈</div><div className="banner-caption">collect little moments</div></div><div className="banner-sparkle sparkle-a">✦</div><div className="banner-sparkle sparkle-b">✳</div></section>
    <section className="section-block"><div className="section-heading"><div><p className="eyebrow">YOUR NEXT ADVENTURE</p><h2>即將開始的小旅行 <span className="hand-underline">✦</span></h2></div><Link className="text-link" href="/trips">所有旅行 <ArrowRight size={15}/></Link></div><div className="trip-grid">{trips.slice(0, 3).map((trip, i) => <Link href={`/trip/${trip.id}`} key={trip.id} className={`trip-card ${i === 0 ? "featured" : ""}`}><TripCover trip={trip}/><div className="trip-card-body"><div className="trip-card-title"><h3>{trip.name}</h3><span className={`trip-source ${trip.source === "supabase" ? "cloud" : "demo"}`}>{trip.source === "supabase" ? "雲端" : "Demo"}</span></div><p className="trip-meta"><CalendarDays size={14}/>{trip.dates}</p><div className="trip-card-foot"><span><Users size={14}/>{trip.people} 位旅伴</span><span className={`status-pill ${i === 0 ? "soon" : "planning"}`}>{i === 0 ? "即將出發" : "規劃中"}</span></div></div></Link>)}{trips.length === 0 && <div className="empty-state">🌱<b>還沒有旅行</b><span>建立一趟小旅行，開始邀請朋友吧！</span></div>}</div></section>
    <div className="dashboard-bottom"><section className="recent-card"><div className="section-heading compact"><div><p className="eyebrow">MEMORIES TOGETHER</p><h2>最近旅行紀錄</h2></div><Link className="text-link" href="/trips">查看全部 <ArrowRight size={15}/></Link></div><div className="memory-row"><div className="memory-photo" style={{backgroundImage:`url("${imageFor("台南")}")`}}>🌿</div><div className="memory-copy"><span className="memory-date">2026 年 10 月</span><b>台南的午後散步</b><span>和米米、阿哲一起收集老屋和甜點 ☀️</span></div><div className="memory-count"><Camera size={15}/> 18 張回憶</div></div><div className="memory-row"><div className="memory-photo photo-blue">🌊</div><div className="memory-copy"><span className="memory-date">2026 年 7 月</span><b>花蓮兩天一夜</b><span>海風、星星，還有吃不完的麻糬</span></div><div className="memory-count"><Camera size={15}/> 26 張回憶</div></div></section><aside className="invite-card"><div className="invite-icon"><Bell size={19}/></div><span className="eyebrow">TRIP INVITATIONS</span><h3>旅行邀請</h3>{invitationsLoading ? <p>正在查看寄給你的邀請…</p> : invitationsError ? <p className="auth-feedback error" role="alert">{invitationsError}</p> : invitations.length ? <div className="dashboard-invitations">{invitations.map(invitation => <div className="dashboard-invitation" key={invitation.invitation_id}><b>{invitation.trip_name}</b><span>{invitation.owner_name} 邀請你一起出發</span><button className="btn primary" onClick={() => onAcceptInvitation(invitation.invitation_id)}>接受邀請</button></div>)}</div> : <p>目前沒有待接受的邀請。朋友邀請你一起出發時，會顯示在這裡。</p>}<div className="invite-doodle">✉️</div></aside></div>
    <div className="demo-disclaimer"><Sparkles size={14}/> 標示「雲端」的旅行儲存在 Supabase；標示「Demo」的是本機範例資料。</div>
  </>;
}
function TripsPage({ trips, onCreate, canCreate, authReady, loading, error }: { trips: Trip[]; onCreate: () => void; canCreate: boolean; authReady: boolean; loading: boolean; error: string }) {
  const [query, setQuery] = useState("");
  const filteredTrips = trips.filter(trip =>
    trip.name.toLowerCase().includes(query.trim().toLowerCase()) ||
    trip.place.toLowerCase().includes(query.trim().toLowerCase()));
  const createAction = canCreate
    ? <Button onClick={onCreate}><Plus size={17}/> 建立新旅行</Button>
    : authReady
      ? <Link className="btn secondary" href="/login">登入後建立旅行 <ArrowRight size={16}/></Link>
      : <button className="btn secondary" disabled>確認登入狀態…</button>;
  return <>
    <PageHeading eyebrow="YOUR TRAVEL NOTEBOOK" title="我的旅行" description="每一趟旅行，都是和朋友一起寫下的故事。" action={createAction}/>
    {loading && <p className="trip-load-message" role="status">正在讀取你在 Supabase 的旅行…</p>}
    {error && <p className="auth-feedback error trip-load-error" role="alert">{error}</p>}
    <div className="filter-row"><span className="filter-chip active">全部旅行 <span>{trips.length}</span></span><span className="filter-chip">即將出發</span><span className="filter-chip">旅行回憶</span><div className="search-box"><Search size={16}/><input placeholder="搜尋旅行或目的地" value={query} onChange={e => setQuery(e.target.value)} aria-label="搜尋旅行"/></div></div>
    <div className="trip-grid all-trips">{filteredTrips.map((trip, i) => <Link href={`/trip/${trip.id}`} key={trip.id} className="trip-card" data-name={trip.name}><TripCover trip={trip}/><div className="trip-card-body"><div className="trip-card-title"><h3>{trip.name}</h3><span className={`trip-source ${trip.source === "supabase" ? "cloud" : "demo"}`}>{trip.source === "supabase" ? "雲端" : "Demo"}</span></div><p className="trip-meta"><CalendarDays size={14}/>{trip.dates}</p><p className="trip-description">{trip.description}</p><div className="trip-card-foot"><span><Users size={14}/>{trip.people} 位旅伴</span><span className={`status-pill ${i === 0 ? "soon" : "planning"}`}>{i === 0 ? "即將出發" : "規劃中"}</span></div></div></Link>)}{filteredTrips.length === 0 && !loading && <div className="empty-state">🌱<b>{query ? "找不到符合的旅行" : "還沒有旅行"}</b><span>{query ? "換個關鍵字找找看，或建立一趟新的小旅行。" : "建立一趟小旅行，開始邀請朋友吧！"}</span></div>}</div>
  </>;
}
function TripPage({ trip, members, membersLoading, membersError, isOwner, invitations, invitationsError, onInvite, onOpenItinerary }: { trip: Trip; members: TripMember[]; membersLoading: boolean; membersError: string; isOwner: boolean; invitations: OwnerTripInvitation[]; invitationsError: string; onInvite: () => void; onOpenItinerary: () => void }) {
  const cloudTrip = trip.source === "supabase";
  return <><div className="detail-cover" style={{ backgroundImage: `linear-gradient(90deg, rgba(39,52,45,.72), rgba(39,52,45,.05)), url("${imageFor(trip.place)}")` }}><Link href="/trips" className="cover-back"><ArrowLeft size={16}/> 我的旅行</Link><div className="detail-cover-copy"><span className="status-pill soon">{cloudTrip ? "雲端旅行空間" : "Demo 範例旅行"}</span><h1>{trip.name}</h1><p><MapPin size={16}/>{trip.place} <span>·</span> <CalendarDays size={16}/>{trip.dates}</p></div>{cloudTrip && isOwner && <button className="cover-share" onClick={onInvite}><Share2 size={16}/> 邀請旅伴</button>}</div><div className="trip-detail-grid"><div><section className="detail-panel"><div className="panel-heading"><div><p className="eyebrow">OUR LITTLE PLAN</p><h2>旅行小檔案</h2></div></div><p className="detail-description">{trip.description}</p><div className="detail-stats"><div><span>旅伴</span><b><Users size={16}/> {cloudTrip ? members.length : trip.people} 位</b></div><div><span>旅行日期</span><b><CalendarDays size={16}/> {trip.dates || "尚未設定"}</b></div><div><span>旅程狀態</span><b><span className="status-dot"/> 規劃中</b></div></div></section><section className="detail-panel"><div className="panel-heading"><div><p className="eyebrow">YOUR TRAVEL BUDDIES</p><h2>這次一起出發</h2></div>{cloudTrip && isOwner && <button className="text-link" onClick={onInvite}>+ 邀請旅伴</button>}</div>{!cloudTrip ? <p className="muted">這是本機 Demo 範例旅行，沒有連結雲端成員。</p> : membersLoading ? <p className="trip-load-message">正在讀取旅伴名單…</p> : membersError ? <p className="auth-feedback error" role="alert">{membersError}</p> : members.length ? <div className="member-list">{members.map((member, i) => <div className="member" key={member.user_id}><span className={`member-avatar a${i % 4}`}>{safeImageUrl(member.avatar_url) ? <span role="img" aria-label="旅伴頭像" style={{ backgroundImage: `url("${safeImageUrl(member.avatar_url)}")` }}/> : ["🌼", "🐻", "🐱", "🍀"][i % 4]}</span><b>{member.display_name || "旅伴"}</b><span className={`owner-tag ${member.role === "owner" ? "" : "member-tag"}`}>{member.role === "owner" ? "管理者" : "成員"}</span></div>)}</div> : <div className="empty-state">🌱<b>目前讀不到成員資料</b><span>請確認你已加入這趟旅行。</span></div>}{cloudTrip && isOwner && <div className="pending-invitations"><h3>待接受邀請 <span>{invitations.length}</span></h3>{invitationsError ? <p className="auth-feedback error" role="alert">{invitationsError}</p> : invitations.length ? invitations.map(invitation => <div className="pending-invitation" key={invitation.invitation_id}><div><b>{invitation.invitee_name}</b><span>{invitation.invitee_email}</span></div><small>待接受</small></div>) : <p className="muted">目前沒有待接受邀請。</p>}</div>}{cloudTrip && !isOwner && !membersLoading && <p className="muted member-permission-note">你是這趟旅行的成員，可以和旅伴一起規劃。</p>}</section></div><div className="detail-side"><section className="next-plan-card"><span className="eyebrow">UP NEXT</span><h3>行程正在長大中 🌱</h3><p>先把期待的景點收進每日行程吧！</p><Button onClick={onOpenItinerary}>前往行程管理 <ArrowRight size={15}/></Button></section><section className="detail-panel quick-links"><p className="eyebrow">TRIP SPACE</p><Link href="/expenses"><Wallet size={17}/> 共同記帳 <ArrowRight size={14}/></Link><Link href="/album"><Album size={17}/> 旅行相簿 <ArrowRight size={14}/></Link><Link href="/chat"><MessageCircle size={17}/> 旅伴聊天室 <ArrowRight size={14}/></Link></section></div></div></>;
}
function ItineraryPage({ plans, day, setDay, onAdd, toast }: { plans: Plan[]; day: number; setDay: (n: number) => void; onAdd: () => void; toast: (s: string) => void }) {
  return <><PageHeading eyebrow="DAY BY DAY" title="每日行程" description="把期待的地方排進每一天，旅行慢慢成形。" action={<Button onClick={onAdd}><Plus size={17}/> 新增景點</Button>}/><div className="trip-context"><span>⛩️</span><div><b>京都慢慢散步</b><small>2026/12/18 — 12/22 · 4 位旅伴</small></div><ChevronDown size={17}/></div><div className="day-tabs">{[1,2,3,4,5].map((n) => <button className={day === n ? "selected" : ""} onClick={() => setDay(n)} key={n}><small>DAY</small><b>{n}</b><span>{["12/18","12/19","12/20","12/21","12/22"][n-1]}</span></button>)}<button className="all-days" onClick={() => toast("目前顯示單日行程 🌷")}>全部行程 <ArrowRight size={14}/></button></div><div className="itinerary-layout"><div className="timeline">{plans.map(item => <article className="plan-item" key={item.name}><div className="timeline-time">{item.time}</div><div className="timeline-rail"><span>{item.emoji}</span><i/></div><div className="plan-card"><div className="plan-card-top"><div><h3>{item.name}</h3><p><MapPin size={14}/>{item.place}</p></div><button className="dots" onClick={() => toast("景點選項：Demo 版可新增與查看") }><MoreHorizontal size={18}/></button></div><p className="plan-note">✎ {item.note}</p><div className="plan-card-foot"><span>預計停留 1.5 小時</span><button onClick={() => toast("已在地圖上標示景點 📍")}><MapPin size={14}/> 地圖定位</button><span className="plan-assignees">小安・米米</span></div></div></article>)}<button className="add-stop" onClick={onAdd}><Plus size={16}/> 把下一個期待的地方加進來</button></div><div className="map-card"><div className="map-art"><div className="map-land land-a"/><div className="map-land land-b"/><div className="map-river"/><div className="map-road road-a"/><div className="map-road road-b"/>{plans.map((p,i)=><button key={p.name} style={{left:`${[28,61,45][i]}%`,top:`${[36,54,73][i]}%`}} className={`map-pin pin-${i}`} onClick={() => toast(`${p.name} · ${p.place}`)}>{i+1}</button>)}<span className="map-label ml-a">京都御所</span><span className="map-label ml-b">鴨川</span><span className="map-label ml-c">東山區</span><span className="map-attribution">© OpenStreetMap contributors</span></div><div className="map-caption"><MapPin size={15}/> Day {day} 景點地圖 <span>示意位置</span></div></div></div></>; }
function ExpensesPage({ expenses, members, total, onAdd, toast }: { expenses: Expense[]; members: string[]; total: number; onAdd: () => void; toast: (s: string) => void }) { const paid: Record<string, number> = { 小安: 9080, 阿哲: 920, 米米: 0, 你: 0 }; expenses.forEach(x => paid[x.payer] = (paid[x.payer] || 0) + (x.date === "今天" ? x.amount : 0)); return <><PageHeading eyebrow="TRAVEL WALLET" title="一起記帳" description="每一筆旅行花費，都清清楚楚記在這裡。" action={<Button onClick={onAdd}><Plus size={17}/> 新增支出</Button>}/><div className="trip-context"><span>⛩️</span><div><b>京都慢慢散步</b><small>2026/12/18 — 12/22 · 4 位旅伴</small></div><ChevronDown size={17}/></div><div className="expense-summary"><div className="total-expense"><div className="summary-icon"><Wallet size={20}/></div><span>旅行總支出</span><b>NT$ {total.toLocaleString()}</b><small>目前記錄 {expenses.length} 筆支出</small></div>{members.map((name,i)=><div className="person-expense" key={name}><span className={`member-avatar a${i}`}>{["🌼", "🐻", "🐱", "🍀"][i]}</span><small>{name} 已付款</small><b>NT$ {(paid[name] || 0).toLocaleString()}</b><span className="paid-label">實際付款</span></div>)}</div><div className="ledger-grid"><section className="detail-panel expense-list"><div className="panel-heading"><div><p className="eyebrow">RECENT EXPENSES</p><h2>支出明細</h2></div><button className="filter-chip">全部分類 <ChevronDown size={14}/></button></div>{expenses.length ? expenses.map((item,i)=><div className="expense-row" key={item.id}><span className={`expense-icon expense-${i%5}`}>{["🏠","🚌","🍵","🍜","🎟️"][i%5]}</span><div className="expense-desc"><b>{item.title}</b><span>{item.date} · {item.category} · {item.payer} 付款</span></div><strong>NT$ {item.amount.toLocaleString()}</strong><button className="dots" aria-label="支出選項"><MoreHorizontal size={17}/></button></div>) : <div className="empty-state">🧾<b>還沒有支出紀錄</b><span>新增第一筆旅行花費吧！</span></div>}</section><aside className="detail-panel split-card"><p className="eyebrow">FAIR SHARE</p><h2>分帳小幫手</h2><div className="split-doodle">🧮</div><p>目前先以 4 位旅伴平均分攤，讓每個人都知道自己大約要準備多少。</p><div className="split-total"><span>每人平均支出</span><b>NT$ {Math.ceil(total / 4).toLocaleString()}</b></div><button className="btn secondary full" onClick={() => toast("Demo 分帳以均分試算，正式版會算每人應收應付 🧮")}>查看分帳明細 <ArrowRight size={15}/></button></aside></div><div className="money-demo-note">Demo 試算採新台幣整數金額，均分餘額由系統平均分配。</div></>; }
function AlbumPage({ photos, onUpload }: { photos: string[]; onUpload: (f: FileList | null) => void }) { const demo = ["https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=800&q=80", "https://images.unsplash.com/photo-1478436127897-769e1b3f0f36?auto=format&fit=crop&w=800&q=80", "https://images.unsplash.com/photo-1492571350019-22de08371fd3?auto=format&fit=crop&w=800&q=80", "https://images.unsplash.com/photo-1528360983277-13d401cdc186?auto=format&fit=crop&w=800&q=80", "https://images.unsplash.com/photo-1524413840807-0c3cb6fa808d?auto=format&fit=crop&w=800&q=80", "https://images.unsplash.com/photo-1528164344705-47542687000d?auto=format&fit=crop&w=800&q=80"]; return <><PageHeading eyebrow="LITTLE MOMENTS, KEPT HERE" title="旅行相簿" description="把旅途中的風景和笑聲，都好好收藏起來。" action={<label className="btn primary upload-btn"><ImagePlus size={17}/> 上傳照片<input type="file" accept="image/*" multiple onChange={e => onUpload(e.target.files)}/></label>}/><div className="trip-context"><span>⛩️</span><div><b>京都慢慢散步</b><small>2026/12/18 — 12/22 · 共享相簿</small></div><ChevronDown size={17}/></div><div className="album-date"><span>📅</span><div><b>旅行預告小相簿</b><small>2026 年 12 月 18 日</small></div><span className="photo-count">{6+photos.length} 張回憶</span></div><div className="photo-grid">{photos.map((photo,i)=><div className="photo-tile uploaded" key={`${photo.slice(0,30)}${i}`} style={{backgroundImage:`url("${photo}")`}}><span className="photo-overlay">你 · 剛剛</span></div>)}{demo.map((photo,i)=><div className={`photo-tile photo-tile-${i}`} key={photo} style={{backgroundImage:`url("${photo}")`}}><span className="photo-overlay">{["小安","米米","阿哲"][i%3]} · 12/18</span></div>)}</div><div className="album-footnote"><Camera size={15}/> Demo 模式：上傳照片只保存在這台裝置的瀏覽器（localStorage），最多 12 張、每張 2MB 以內；清除瀏覽器資料就會消失，也不會同步給旅伴。共用電腦請不要上傳私人照片。</div></>; }
function DiaryPage({ diaries, onAdd }: { diaries: Diary[]; onAdd: () => void }) { return <><PageHeading eyebrow="POSTCARDS FROM OUR TRIP" title="旅行日記" description="那些只有一起旅行的人才懂的小小瞬間。" action={<Button onClick={onAdd}><Plus size={17}/> 寫一篇日記</Button>}/><div className="trip-context"><span>⛩️</span><div><b>京都慢慢散步</b><small>旅行手帳 · 旅伴共同編輯</small></div><ChevronDown size={17}/></div><div className="diary-cover"><div className="diary-stamp">TRAVEL<br/>JOURNAL<br/><span>✿</span></div><div><p className="eyebrow">OUR KYOTO STORY</p><h2>京都，慢一點也沒關係。</h2><p>把日常留在身後，把喜歡的風景帶回來。</p></div><span className="diary-flower">🌸</span></div><div className="diary-list">{diaries.map((diary,i)=><article className="diary-entry" key={diary.id}><div className={`diary-entry-art diary-art-${i%3}`}>{["🍁","🏮","🌿"][i%3]}</div><div className="diary-entry-copy"><span>{diary.day}</span><h3>{diary.title}</h3><p>{diary.body}</p><div className="diary-entry-foot"><span>小安・米米・阿哲</span><span>📍 京都</span><span>NT$ 1,240</span></div></div><button className="dots"><MoreHorizontal size={18}/></button></article>)}</div></>; }
function ChatPage({ messages, text, setText, onSend, toast }: { messages: Message[]; text: string; setText: (s:string)=>void; onSend:(e:FormEvent<HTMLFormElement>)=>void; toast: (s: string) => void }) { return <><PageHeading eyebrow="SAY HELLO TO YOUR TRAVEL BUDDIES" title="旅伴聊天室" description="集合大家的想法，讓期待的旅行更靠近一點。"/><div className="chat-context"><div className="chat-group-icon">⛩️</div><div><b>京都慢慢散步</b><span><i/> 4 位旅伴 · Demo 群組</span></div><button className="icon-button" onClick={() => toast("聊天室成員：小安、阿哲、米米、你 👥")}><Users size={18}/></button></div><div className="chat-window"><div className="chat-day-divider"><span>今天</span></div><div className="chat-messages">{messages.map((msg,i)=><div className={`chat-message ${msg.mine ? "mine" : ""}`} key={msg.id}>{!msg.mine && <span className={`chat-avatar a${i%3}`}>{["🌼","🐻","🐱"][i%3]}</span>}<div className="chat-bubble-wrap">{!msg.mine && <span className="chat-author">{msg.author}</span>}<div className="chat-bubble">{msg.text}</div><small className="chat-time">{msg.time}</small></div></div>)}</div><div className="typing-hint"><span>🐱</span> 米米正在輸入中…</div><form className="chat-compose" onSubmit={onSend}><button type="button" className="icon-button" onClick={() => toast("Demo：附件功能尚未開放 📎")}><Plus size={20}/></button><input value={text} onChange={e=>setText(e.target.value)} placeholder="寫下想和旅伴說的話…"/><button className="send-button" type="submit" disabled={!text.trim()}><Send size={17}/></button></form></div><p className="chat-demo-note">💬 Demo 聊天室訊息保存在本機瀏覽器，不會即時同步給其他旅伴。</p></>; }
function CommunityPage({ posts, onAdd, onLike, toast }: { posts: Post[]; onAdd:()=>void; onLike:(id:number)=>void; toast:(s:string)=>void }) { return <><PageHeading eyebrow="GOOD PLACES, GOOD PEOPLE" title="碰碰小社群" description="分享喜歡的角落，讓下一趟旅行多一點靈感。" action={<Button onClick={onAdd}><Plus size={17}/> 分享景點</Button>}/><div className="community-hero"><div><span className="community-tag"><Sparkles size={14}/> TRAVEL INSPIRATION</span><h2>每個好地方，都值得<br/>跟朋友分享。<span>🌷</span></h2><p>來自旅伴們的私房景點與旅行靈感</p></div><div className="community-hero-art">📍<span>✿</span><i>✨</i></div></div><div className="community-toolbar"><div><button className="filter-chip active">為你推薦</button><button className="filter-chip">台灣</button><button className="filter-chip">日本</button><button className="filter-chip">咖啡與甜點</button></div><button className="icon-button" onClick={()=>toast("已依最新分享排序") }><ChevronDown size={16}/></button></div><div className="post-grid">{posts.map(post=><article className="post-card" key={post.id}><div className="post-art"><div className="post-art-emoji">{post.emoji}</div><span className="post-tag"><Star size={12}/>{post.rating}</span><button className="post-save" onClick={()=>onLike(post.id)} aria-label="收藏景點"><Heart size={17} fill={post.liked?"currentColor":"none"}/></button></div><div className="post-content"><div className="post-place"><MapPin size={14}/>{post.place}</div><p>{post.description}</p><div className="post-foot"><span className="post-author-avatar">{post.author === "你" ? "🌼" : post.author === "米米" ? "🐱" : "🐻"}</span><span>{post.author} 分享</span><button onClick={()=>toast(`已複製「${post.place}」分享連結`) }><Share2 size={14}/></button></div></div></article>)}</div></>; }
function ProfilePage({ avatar, displayName, setAvatar, toast, onSignOut, onInvitations }: { avatar:string; displayName: string; setAvatar:(s:string)=>void; toast:(s:string)=>void; onSignOut:()=>void; onInvitations:()=>void }) { return <><PageHeading eyebrow="A LITTLE ABOUT YOU" title="我的個人資料" description="讓旅伴更認識你，也可以換一個喜歡的頭像。"/><section className="profile-card"><div className="profile-cover"><span>✦</span><span>☁</span><span>✿</span></div><div className="profile-main"><div className="profile-avatar-wrap"><div className="profile-avatar">{avatar}</div><label className="avatar-edit" title="選擇頭像">✎<input type="file" accept="image/*" onChange={e=>{if(e.target.files?.[0]){const reader=new FileReader();reader.onload=()=>{setAvatar("🖼️");toast("頭像 Demo 預覽已更新");};reader.readAsDataURL(e.target.files[0]);}}}/></label></div><button className="btn secondary edit-profile" onClick={()=>toast("個人資料編輯表單將在下一步補上 ✨")}><Settings size={15}/> 編輯資料</button><h2>{displayName || "旅伴"} <span>🌼</span></h2><p className="profile-handle">好碰遊旅伴 · 讓旅途回憶慢慢累積</p><p className="profile-bio">喜歡慢慢走、到處吃，也喜歡把旅途的小事記下來。<br/>下次想去：北海道看雪 ❄️</p><div className="profile-stats"><div><b>3</b><span>趟旅行</span></div><div><b>12</b><span>收藏景點</span></div><div><b>8</b><span>分享貼文</span></div></div><div className="profile-section"><p className="eyebrow">ACCOUNT SETTINGS</p><button onClick={()=>toast("目前為 Demo 模式，設定不會同步至雲端")}><span><Settings size={17}/>帳號設定</span><ChevronRight size={16}/></button><button onClick={onInvitations}><span><Bell size={17}/>旅行邀請通知</span><ChevronRight size={16}/></button><button onClick={()=>toast("Demo 帳號目前已登入")}><span><CircleHelp size={17}/>使用說明</span><ChevronRight size={16}/></button><button onClick={onSignOut}><span><LogOut size={17}/>登出帳號</span><ChevronRight size={16}/></button></div></div></section></>; }
function InviteForm({ email, setEmail, onSubmit, saving, error }: { email: string; setEmail: (value: string) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; saving: boolean; error: string }) { return <><p className="eyebrow">INVITE A TRAVEL BUDDY</p><h2>邀請旅伴加入</h2><p className="muted">輸入對方註冊好碰遊時使用的電子郵件。邀請會出現在對方登入後的首頁，不會寄送電子郵件。</p><form className="stack-form modal-form" onSubmit={onSubmit}><label>旅伴電子郵件<input name="invitee_email" required type="email" maxLength={320} autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="friend@example.com"/></label>{error && <p className="auth-feedback error" role="alert">{error}</p>}<button className="btn primary full" type="submit" disabled={saving}>{saving ? "正在建立邀請…" : "送出邀請 ✉️"}</button></form></>; }
function ModalForm({ type, onTrip, onExpense, onDiary, onPlan, onPost }: { type:string; onTrip:(e:FormEvent<HTMLFormElement>)=>void; onExpense:(e:FormEvent<HTMLFormElement>)=>void; onDiary:(e:FormEvent<HTMLFormElement>)=>void; onPlan:(e:FormEvent<HTMLFormElement>)=>void; onPost:(e:FormEvent<HTMLFormElement>)=>void }) { const config: Record<string,{eyebrow:string;title:string;desc:string;submit:string}> = {trip:{eyebrow:"A NEW ADVENTURE",title:"建立一趟新旅行",desc:"先取個名字，再把喜歡的人邀進來。",submit:"建立旅行 ✨"},expense:{eyebrow:"TRIP WALLET",title:"記下一筆支出",desc:"每一筆小花費，都讓旅程更有記憶。",submit:"儲存支出"},diary:{eyebrow:"TRAVEL JOURNAL",title:"寫下今天的故事",desc:"留一點文字，給未來的自己回味。",submit:"收進旅行手帳"},post:{eyebrow:"SHARE A GOOD PLACE",title:"分享一個好地方",desc:"讓更多旅伴發現你喜歡的角落。",submit:"發布景點分享"},itinerary:{eyebrow:"ADD A STOP",title:"新增一個景點",desc:"先把想去的地方加進旅行地圖。",submit:"新增景點 ✨"}}; const c=config[type]; return <><p className="eyebrow">{c.eyebrow}</p><h2>{c.title}</h2><p className="muted">{c.desc}</p>{type==="trip"?<form className="stack-form modal-form" onSubmit={onTrip}><label>旅行名稱<input name="name" required placeholder="例如：沖繩海島放空日"/></label><label>目的地<input name="place" required placeholder="例如：日本・沖繩"/></label><div className="form-row"><label>開始日期<input name="start" type="date" required defaultValue="2027-03-01"/></label><label>結束日期<input name="end" type="date" required defaultValue="2027-03-03"/></label></div><label>旅行小描述<textarea name="description" placeholder="這次想一起做些什麼？" rows={2}/></label><button className="btn primary full">{c.submit}</button></form>:type==="expense"?<form className="stack-form modal-form" onSubmit={onExpense}><label>支出名稱<input name="title" required placeholder="例如：第一天晚餐"/></label><div className="form-row"><label>金額（新台幣）<input name="amount" required type="number" min="1" step="1" placeholder="0"/></label><label>分類<select name="category"><option>餐飲</option><option>交通</option><option>住宿</option><option>門票</option><option>購物</option><option>其他</option></select></label></div><label>付款人<select name="payer"><option>你</option><option>小安</option><option>阿哲</option><option>米米</option></select></label><button className="btn primary full">{c.submit}</button></form>:type==="diary"?<form className="stack-form modal-form" onSubmit={onDiary}><label>日記標題<input name="title" required placeholder="今天最想記住的事…"/></label><label>旅行故事<textarea name="body" rows={5} required placeholder="寫下今天遇見的風景、味道和心情…"/></label><button className="btn primary full">{c.submit}</button></form>:type==="post"?<form className="stack-form modal-form" onSubmit={onPost}><label>景點名稱<input name="place" required placeholder="例如：台東・多良車站"/></label><label>分享一下這裡<textarea name="description" required rows={4} placeholder="推薦什麼、什麼時候去最棒？"/></label><button className="btn primary full">{c.submit}</button></form>:<form className="stack-form modal-form" onSubmit={onPlan}><label>景點名稱<input name="name" required placeholder="例如：嵐山竹林小徑"/></label><label>地址<input name="place" placeholder="京都市右京區"/></label><div className="form-row"><label>抵達時間<input name="time" type="time" defaultValue="10:00"/></label><label>預計停留<input name="duration" placeholder="約 1.5 小時"/></label></div><label>備註<textarea name="note" rows={2} placeholder="想記下的提醒…"/></label><button className="btn primary full">{c.submit}</button></form>}</>; }

// ===== 階段1：雲端行程／記帳／日記頁面與表單 =====
// 未登入或尚無雲端旅行時，頁面維持 Demo 展示並清楚標示，
// Demo 資料只存在 localStorage，絕不寫進雲端。
function DemoModeNote({ authReady, signedIn, feature }: { authReady: boolean; signedIn: boolean; feature: string }) {
  return <div className="demo-mode-note" role="note">
    🌱 目前是 <b>Demo 展示模式</b>：{feature}的範例資料只存在這台裝置的瀏覽器，不會同步給旅伴。
    {authReady && (signedIn
      ? <>你已登入，先到「我的旅行」建立一趟雲端旅行，這裡就會切換成雲端資料。</>
      : <><Link href="/login">登入</Link>並建立雲端旅行後，這裡的資料會存到雲端，旅伴也看得到。</>)}
  </div>;
}

function CloudTripBar({ trip, cloudTrips, onSelectTrip, note }: { trip: Trip; cloudTrips: Trip[]; onSelectTrip: (id: string) => void; note: string }) {
  return <div className="trip-context cloud-trip-bar">
    <span>🧳</span>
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

function CloudItineraryPage({ trip, cloudTrips, onSelectTrip, plans, loading, error, date, setDate, saving, onAdd, onEdit, onDelete, toast }: {
  trip: Trip; cloudTrips: Trip[]; onSelectTrip: (id: string) => void; plans: CloudPlan[];
  loading: boolean; error: string; date: string; setDate: (d: string) => void; saving: boolean;
  onAdd: () => void; onEdit: (plan: CloudPlan) => void; onDelete: (plan: CloudPlan) => void; toast: (s: string) => void;
}) {
  const dates = tripDateRange(trip, plans.map(plan => plan.visit_date));
  const activeDate = dates.includes(date) ? date : (dates[0] ?? "");
  const dayPlans = plans.filter(plan => plan.visit_date === activeDate);
  return <>
    <PageHeading eyebrow="DAY BY DAY · CLOUD" title="每日行程" description="雲端行程：你和旅伴編輯的是同一份，換裝置也看得到。" action={<Button onClick={onAdd}><Plus size={17}/> 新增景點</Button>}/>
    <CloudTripBar trip={trip} cloudTrips={cloudTrips} onSelectTrip={onSelectTrip} note="行程存於雲端，成員共同編輯"/>
    {loading ? <p className="trip-load-message" role="status">正在讀取雲端行程…</p>
      : error ? <p className="auth-feedback error" role="alert">{error}</p>
      : <>
        {dates.length > 0 && <div className="day-tabs cloud-day-tabs">{dates.map((value, index) => (
          <button className={value === activeDate ? "selected" : ""} onClick={() => setDate(value)} key={value}>
            <small>DAY</small><b>{index + 1}</b><span>{shortDate(value)}</span>
          </button>
        ))}</div>}
        <div className="itinerary-layout">
          <div className="timeline">
            {dayPlans.map(plan => (
              <article className="plan-item" key={plan.id}>
                <div className="timeline-time">{timeLabel(plan.start_time)}</div>
                <div className="timeline-rail"><span>📍</span><i/></div>
                <div className="plan-card">
                  <div className="plan-card-top">
                    <div><h3>{plan.title}</h3>{plan.address && <p><MapPin size={14}/>{plan.address}</p>}</div>
                    <span className="cloud-actions">
                      <button type="button" className="cloud-action" disabled={saving} onClick={() => onEdit(plan)}>編輯</button>
                      <DeleteButton label="行程" saving={saving} onDelete={() => onDelete(plan)}/>
                    </span>
                  </div>
                  {plan.notes && <p className="plan-note">✎ {plan.notes}</p>}
                  <div className="plan-card-foot">
                    <span>{dateLabel(plan.visit_date)}{plan.end_time ? ` · ${timeLabel(plan.start_time)}–${timeLabel(plan.end_time)}` : ""}</span>
                    {plan.address && <button onClick={() => toast(`「${plan.title}」地址：${plan.address} 📍`)}><MapPin size={14}/> 查看地址</button>}
                  </div>
                </div>
              </article>
            ))}
            {dayPlans.length === 0 && <div className="empty-state">🗓️<b>{dates.length ? "這一天還沒有行程" : "還沒有任何行程"}</b><span>新增第一個想去的地方，旅伴馬上看得到。</span></div>}
            <button className="add-stop" onClick={onAdd}><Plus size={16}/> 把下一個期待的地方加進來</button>
          </div>
        </div>
      </>}
  </>;
}

function CloudExpensesPage({ trip, cloudTrips, onSelectTrip, expenses, shares, members, membersLoading, loading, error, saving, onAdd, onDelete }: {
  trip: Trip; cloudTrips: Trip[]; onSelectTrip: (id: string) => void; expenses: CloudExpense[]; shares: CloudShare[];
  members: TripMember[]; membersLoading: boolean; loading: boolean; error: string; saving: boolean;
  onAdd: () => void; onDelete: (expense: CloudExpense) => void;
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
  const categoryEmoji: Record<string, string> = { food: "🍜", transport: "🚌", lodging: "🏠", tickets: "🎟️", shopping: "🛍️", other: "🧾" };
  return <>
    <PageHeading eyebrow="TRAVEL WALLET · CLOUD" title="一起記帳" description="雲端記帳：支出與分攤即時同步，結算自動算好誰給誰。" action={<Button onClick={onAdd}><Plus size={17}/> 新增支出</Button>}/>
    <CloudTripBar trip={trip} cloudTrips={cloudTrips} onSelectTrip={onSelectTrip} note={`${members.length || trip.people} 位旅伴 · 雲端同步`}/>
    {loading || membersLoading ? <p className="trip-load-message" role="status">正在讀取雲端記帳…</p>
      : error ? <p className="auth-feedback error" role="alert">{error}</p>
      : <>
        <div className="expense-summary">
          <div className="total-expense"><div className="summary-icon"><Wallet size={20}/></div><span>旅行總支出</span><b>NT$ {total.toLocaleString()}</b><small>目前記錄 {expenses.length} 筆支出</small></div>
          {members.map((member, i) => (
            <div className="person-expense" key={member.user_id}>
              <span className={`member-avatar a${i % 4}`}>{["🌼", "🐻", "🐱", "🍀"][i % 4]}</span>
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
                <span className="expense-icon">{categoryEmoji[item.category] ?? "🧾"}</span>
                <div className="expense-desc">
                  <b>{item.title}</b>
                  <span>{dateLabel(item.spent_on)} · {EXPENSE_CATEGORIES[item.category] ?? "其他"} · {memberName(item.payer_id)} 付款{item.notes ? ` · ${item.notes}` : ""}</span>
                  {itemShares.length > 0 && <span>分攤：{itemShares.map(share => `${memberName(share.user_id)} NT$ ${share.share_amount_twd.toLocaleString()}`).join("、")}</span>}
                </div>
                <strong>NT$ {item.amount_twd.toLocaleString()}</strong>
                <DeleteButton label="支出" saving={saving} onDelete={() => onDelete(item)}/>
              </div>;
            }) : <div className="empty-state">🧾<b>還沒有支出紀錄</b><span>新增第一筆旅行花費，旅伴馬上看得到。</span></div>}
          </section>
          <aside className="detail-panel split-card">
            <p className="eyebrow">FAIR SHARE</p><h2>分帳結算</h2>
            <div className="split-doodle">🧮</div>
            {expenses.length === 0
              ? <p>記下第一筆支出後，這裡會算好每個人應收應付。</p>
              : transfers.length === 0
                ? <p>大家剛好互不相欠，不用再轉帳了 🎉</p>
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
              <div className={`diary-entry-art diary-art-${i % 3}`}>{["🍁", "🏮", "🌿"][i % 3]}</div>
              <div className="diary-entry-copy">
                <span>{dateLabel(diary.entry_date)}</span>
                <h3>{diary.title}</h3>
                <p>{diary.content || "（這一天還沒寫下內容）"}</p>
                <div className="diary-entry-foot"><span>{authorName(diary.created_by)} 建立</span><span>旅伴共同編輯</span></div>
              </div>
              <span className="cloud-actions">
                <button type="button" className="cloud-action" disabled={saving} onClick={() => onEdit(diary)}>編輯</button>
                <DeleteButton label="日記" saving={saving} onDelete={() => onDelete(diary)}/>
              </span>
            </article>
          ))}
          {diaries.length === 0 && <div className="empty-state">📔<b>還沒有日記</b><span>寫下第一天的故事，收進雲端手帳。</span></div>}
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
      <label>地址<input name="address" maxLength={500} defaultValue={plan?.address ?? ""} placeholder="京都市右京區"/></label>
      <label>備註<textarea name="notes" rows={2} maxLength={4000} defaultValue={plan?.notes ?? ""} placeholder="想記下的提醒…"/></label>
      {error && <p className="auth-feedback error" role="alert">{error}</p>}
      <button className="btn primary full" type="submit" disabled={saving}>{saving ? "正在儲存…" : plan ? "儲存修改 📍" : "新增景點 ✨"}</button>
    </form>
  </>;
}

function CloudExpenseForm({ members, currentUserId, onSubmit, saving, error }: { members: TripMember[]; currentUserId: string | null; onSubmit: (e: FormEvent<HTMLFormElement>) => void; saving: boolean; error: string }) {
  return <>
    <p className="eyebrow">TRIP WALLET</p>
    <h2>記下一筆支出</h2>
    <p className="muted">存進雲端後，分帳結算會自動更新。</p>
    <form className="stack-form modal-form" onSubmit={onSubmit}>
      <label>支出名稱（必填）<input name="title" required maxLength={160} placeholder="例如：第一天晚餐" autoFocus/></label>
      <div className="form-row">
        <label>金額（新台幣，必填）<input name="amount" required type="number" min="1" max={MAX_EXPENSE_TWD} step="1" placeholder="0"/></label>
        <label>分類<select name="category" defaultValue="food">{Object.entries(EXPENSE_CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      <div className="form-row">
        <label>付款人<select name="payer_id" defaultValue={currentUserId ?? members[0]?.user_id} required>
          {members.map(member => <option key={member.user_id} value={member.user_id}>{member.display_name || "旅伴"}{member.user_id === currentUserId ? "（你）" : ""}</option>)}
        </select></label>
        <label>支出日期<input name="spent_on" type="date" required defaultValue={todayLocal()}/></label>
      </div>
      <fieldset className="share-members">
        <legend>分攤成員（平均分攤）</legend>
        {members.length ? members.map(member => (
          <label className="share-member" key={member.user_id}>
            <input type="checkbox" name="share_member_ids" value={member.user_id} defaultChecked/>
            {member.display_name || "旅伴"}{member.user_id === currentUserId ? "（你）" : ""}
          </label>
        )) : <p className="muted">正在讀取旅伴名單…</p>}
      </fieldset>
      <label>備註<input name="notes" maxLength={2000} placeholder="例如：含服務費"/></label>
      {error && <p className="auth-feedback error" role="alert">{error}</p>}
      <button className="btn primary full" type="submit" disabled={saving || members.length === 0}>{saving ? "正在儲存…" : "儲存支出 🧾"}</button>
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
      {error && <p className="auth-feedback error" role="alert">{error}</p>}
      <button className="btn primary full" type="submit" disabled={saving}>{saving ? "正在儲存…" : diary ? "儲存修改 📔" : "收進旅行手帳 📔"}</button>
    </form>
  </>;
}

function CreateTripForm({ onSubmit, saving, error }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void | Promise<void>; saving: boolean; error: string }) {
  return <>
    <p className="eyebrow">A NEW ADVENTURE</p>
    <h2>建立一趟新旅行</h2>
    <p className="muted">先把旅程的基本資料收進手帳，日期和目的地也可以之後再補上。</p>
    <form className="stack-form modal-form" onSubmit={onSubmit}>
      <label>旅行名稱（必填）<input name="name" required maxLength={100} placeholder="例如：沖繩海島放空日" autoFocus /></label>
      <label>目的地<input name="destination" maxLength={160} placeholder="例如：日本・沖繩" /></label>
      <div className="form-row">
        <label>開始日期<input name="start_date" type="date" /></label>
        <label>結束日期<input name="end_date" type="date" /></label>
      </div>
      <label>旅行簡介<textarea name="description" maxLength={2000} placeholder="這趟旅行想做些什麼？" rows={3}/></label>
      {error && <p className="auth-feedback error" role="alert">{error}</p>}
      <button className="btn primary full" type="submit" disabled={saving}>{saving ? "正在建立旅行…" : "建立旅行 ✨"}</button>
    </form>
  </>;
}
