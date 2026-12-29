"use client";

import dynamic from "next/dynamic";
import LocalSettings from "@/components/LocalSettings";
import { assetUrl } from "@/lib/assets";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  LOCAL_DATA_KEY,
  createAccount,
  createNote,
  createPlainQuest,
  deleteAccount,
  deleteNote,
  deleteTask,
  getLocalDashboard,
  importTasks,
  previewImport,
  restoreBackup,
  updateAccount,
  updateTask,
} from "@/lib/local-store";
import { CATALOG, matchAvatar, matchWeapon, stripAccents, type CatalogAvatar, type CatalogWeapon } from "@/lib/catalog";
import type {
  AccountFarmPlan,
  FarmBossEntry,
  FarmDomainEntry,
  FarmEnemyEntry,
  FarmLocalEntry,
  Need,
  PlanDay,
  PlanEntry,
  TaskDisplay,
} from "@/lib/calc";

type Task = {
  id: number;
  accountId: number;
  subjectType: string;
  subject: string;
  rawLine: string;
  fromLevel: number | null;
  toLevel: number | null;
  rarity: number | null;
  done: boolean;
  display: TaskDisplay;
};

type Account = {
  id: number;
  label: string;
  email: string;
  password: string;
  reputation: number;
  reputationName: string;
  buddy: string;
  questStatus: string;
  notes: string;
  active: boolean;
  tasks: Task[];
  doneCount: number;
  totalCount: number;
  need: Need;
  farmPlan: AccountFarmPlan;
};

type Note = { id: number; accountId: number | null; content: string; createdAt: string };

type Dashboard = {
  generatedAt: string;
  startDate: string;
  resinBudget: number;
  coreIcons: { mora: string; heroWit: string; crown: string };
  accounts: Account[];
  notes: Note[];
  totals: Need;
  combinedFarmPlan: AccountFarmPlan;
  plan: { days: PlanDay[]; unscheduled: PlanEntry[]; totalResin: number };
};

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => <p className="text-sm text-slate-500">Đang tải bản đồ...</p>,
});

type Tab = "accounts" | "map" | "overview" | "plan" | "import" | "notes" | "settings";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "accounts", label: "Tài khoản & Cần farm" },
  { id: "map", label: "Bản đồ" },
  { id: "overview", label: "Tổng hợp chung" },
  { id: "plan", label: "Lịch farm 7 ngày" },
  { id: "import", label: "Nhập liệu" },
  { id: "notes", label: "Ghi chú" },
  { id: "settings", label: "Cài đặt & App" },
];

const TYPE_LABEL: Record<string, string> = {
  character: "NV",
  weapon: "VK",
  talent: "TP",
  reputation: "DV",
  quest: "Quest",
  other: "Khác",
};

const TYPE_BADGE: Record<string, string> = {
  character: "bg-violet-50 text-violet-700 border-violet-200",
  weapon: "bg-amber-50 text-amber-700 border-amber-200",
  talent: "bg-sky-50 text-sky-700 border-sky-200",
  reputation: "bg-emerald-50 text-emerald-700 border-emerald-200",
  quest: "bg-rose-50 text-rose-700 border-rose-200",
  other: "bg-slate-100 text-slate-600 border-slate-200",
};

const RARITY_BG: Record<number, string> = {
  5: "bg-gradient-to-b from-amber-500/25 to-amber-600/40 border-amber-400/70",
  4: "bg-gradient-to-b from-purple-500/25 to-purple-600/40 border-purple-400/70",
  3: "bg-gradient-to-b from-sky-500/20 to-sky-600/35 border-sky-400/60",
  2: "bg-gradient-to-b from-emerald-500/15 to-emerald-600/30 border-emerald-400/50",
  1: "bg-slate-100 border-slate-300",
};

const DAY_NAME_BY_JS_DAY = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

const SAMPLE = `Quest 10: 1299 Danh Vọng - @trà xữa dâu Đã nhận
Nâng Danh Vọng Mondstadt Level 5 -> Level 8.
Nâng Xiao Level 80 -> 90.
Nâng Ayaka Level 70 -> 90.
Nâng Rosa Level 80 -> 90.
Nâng QiQi Level 80 -> 90.
Nâng Diluc Level 80 -> 90.
Nâng Yanfei Level 80 -> 90.
Nâng Charlotte Level 80 -> 90.
Nâng Furina Level 40 -> 90.
Nâng Cánh Thiên Không Level 80 -> 90.
Nâng Nghi Thức Dòng Chảy Vĩnh Hằng Level 80 -> 90.
Nâng Hắc Nham Trường Kiếm Level 80 -> 90.
Nâng Hắc Nham Trảm Đao Level 80 -> 90.
Nâng Thuẫn Kích Level 80 -> 90.
Nâng Thương Thiên Nham Level 80 -> 90.
Nâng Chương Nhạc Lang Thang Level 80 -> 90.
Nâng Mãnh Chương Tế Lễ Level 80 -> 90.
Nâng Mẫu Cổ Hoa Level 80 -> 90.
Quest 10: quest10@example.com matkhau-vi-du

Quest 8: 1437 Danh Vọng - @trà xữa dâu Đã nhận
Làm Nhiệm Vụ Truyền Thuyết ZhongLi Màn 1.
Làm Nhiệm Vụ Truyền Thuyết Childe.
Làm Nhiệm Vụ Truyền Thuyết ZhongLi Màn 2.
Nâng Arlec Level 80 -> 90.
Nâng Barbara Level 80 -> 90.
Nâng Noelle Level 80 -> 90.
Nâng Rosa Level 80 -> 90.
Nâng Raiden Level 50 -> 80.
Nâng Thiên Không Kiếm Level 40 -> 90.
Nâng Đường Cùng Của Sói Level 40 -> 90.
Nâng Nhược Thuỷ Level 40 -> 90.
Nâng Thương Hắc Nham Level 20 -> 90.
Nâng Mẫu Tinh Liêm Level 70 -> 90.
Nâng Hắc Nham Trảm Đao Level 80 -> 90.
Nâng Thiên Phú Raiden từ 2-2-2 lên 6-6-6.
Quest 8: quest8@example.com matkhau-vi-du`;

const fmt = (n: number | undefined | null) => (n ?? 0).toLocaleString("vi-VN");

function todayLocal(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function isDomainOpenToday(days: string[], todayKey: string): boolean {
  if (!todayKey) return false;
  if (!days || days.length === 0) return true;
  return days.includes(todayKey);
}

// Icon component with crisp rarity frame and clean fallback
function GameIcon({
  src,
  alt,
  size = 36,
  rarity,
  rounded = "rounded-md",
  className = "",
}: {
  src: string;
  alt: string;
  size?: number;
  rarity?: number | null;
  rounded?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const bg = rarity && RARITY_BG[rarity] ? RARITY_BG[rarity] : "bg-slate-100 border-slate-200";
  const boxStyle = { width: size, height: size, minWidth: size, minHeight: size };

  if (!src || failed) {
    return (
      <div
        style={boxStyle}
        title={alt}
        className={`flex items-center justify-center border text-[10px] font-bold text-slate-500 ${bg} ${rounded} ${className}`}
      >
        {(alt || "?").slice(0, 2).toUpperCase()}
      </div>
    );
  }

  return (
    <div
      style={boxStyle}
      title={alt}
      className={`relative overflow-hidden border ${bg} ${rounded} ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full object-contain"
      />
    </div>
  );
}

export default function FarmApp() {
  const [tab, setTab] = useState<Tab>("accounts");
  const [data, setData] = useState<Dashboard | null>(null);
  const [resinBudget, setResinBudget] = useState(160);
  const [startDate, setStartDate] = useState("");
  const [todayKey, setTodayKey] = useState("");
  const [todayLabel, setTodayLabel] = useState("");
  const [toast, setToast] = useState("");
  const [mapVisited, setMapVisited] = useState(false);
  const [mapRequest, setMapRequest] = useState<{ accountId: number; n: number } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const savedBudget = Number(localStorage.getItem("gf-resin-budget"));
    if (savedBudget > 0) setResinBudget(savedBudget);
    const d = new Date();
    setStartDate(todayLocal());
    setTodayKey(DAY_NAME_BY_JS_DAY[d.getDay()]);
    setTodayLabel(["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"][d.getDay()]);
  }, []);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2400);
  }, []);

  const load = useCallback(async () => {
    if (!startDate) return;
    try {
      const d = getLocalDashboard(startDate, resinBudget);
      setData(d);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [resinBudget, startDate]);

  useEffect(() => {
    load();
    const onStorage = (event: StorageEvent) => {
      if (event.key === LOCAL_DATA_KEY || event.key === null) void load();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [load]);

  useEffect(() => {
    if (tab === "map") setMapVisited(true);
  }, [tab]);

  const run = useCallback(
    async (fn: () => Promise<unknown>, okMsg?: string) => {
      try {
        await fn();
        if (okMsg) flash(okMsg);
        await load();
      } catch (e) {
        flash(`Lỗi: ${(e as Error).message}`);
      }
    },
    [flash, load],
  );

  const pendingTotal = useMemo(
    () => (data ? data.accounts.reduce((s, a) => s + (a.totalCount - a.doneCount), 0) : 0),
    [data],
  );

  if (error && !data) {
    return (
      <div className="grid min-h-screen place-items-center bg-slate-50 p-6">
        <div className="rounded-lg border border-rose-200 bg-white p-5">
          <p className="font-semibold text-rose-700">Không tải được dữ liệu</p>
          <p className="mt-1 text-sm text-slate-600">{error}</p>
          <p className="mt-3 text-sm text-slate-600">Dữ liệu hiện tại chưa bị xóa. Chọn tệp sao lưu JSON để khôi phục:</p>
          <input
            type="file"
            accept=".json,application/json"
            className="mt-2 block max-w-full text-sm"
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              if (!file) return;
              try {
                if (!window.confirm("Khôi phục sẽ thay dữ liệu local hiện tại. Tiếp tục?")) return;
                restoreBackup(JSON.parse(await file.text()));
                window.location.reload();
              } catch (e) {
                window.alert(`Không thể khôi phục: ${(e as Error).message}`);
              }
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2">
          <div className="flex items-center gap-3">
            <h1 className="text-base font-bold tracking-tight text-slate-900">Genshin Farm Manager</h1>
            <span className="hidden rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600 sm:inline">
              {data ? `${data.accounts.length} acc · ${pendingTotal} việc chờ` : "Đang tải..."}
            </span>
            <span className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700" title="Dữ liệu được lưu trong trình duyệt trên thiết bị này">
              Lưu trên máy
            </span>
            {todayLabel && (
              <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                Hôm nay: {todayLabel}
              </span>
            )}
          </div>
          <nav className="flex flex-wrap gap-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`rounded border px-2.5 py-1 text-xs font-medium transition ${
                  tab === t.id
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-4 right-4 z-30 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-md">
          {toast}
        </div>
      )}

      <main className="mx-auto max-w-[1440px] px-4 py-4">
        {!data ? (
          <p className="text-sm text-slate-500">Đang tải dữ liệu...</p>
        ) : tab === "accounts" ? (
          <AccountsTab
            data={data}
            todayKey={todayKey}
            run={run}
            flash={flash}
            onImport={() => setTab("import")}
            onSettings={() => setTab("settings")}
            onOpenMap={(accountId) => {
              setMapRequest({ accountId, n: Date.now() });
              setTab("map");
            }}
          />
        ) : tab === "map" ? null : tab === "overview" ? (
          <OverviewTab data={data} todayKey={todayKey} flash={flash} />
        ) : tab === "plan" ? (
          <PlanTab
            data={data}
            resinBudget={resinBudget}
            startDate={startDate}
            onBudget={(v) => {
              setResinBudget(v);
              localStorage.setItem("gf-resin-budget", String(v));
            }}
            onStart={setStartDate}
          />
        ) : tab === "import" ? (
          <ImportTab run={run} flash={flash} onImported={() => setTab("accounts")} />
        ) : tab === "notes" ? (
          <NotesTab data={data} run={run} />
        ) : (
          <LocalSettings />
        )}

        {/* Bản đồ giữ nguyên trạng thái khi chuyển tab */}
        {data && mapVisited && (
          <div className={tab === "map" ? "" : "hidden"}>
            <MapView
              accounts={data.accounts.map((a) => ({ id: a.id, label: a.label, farmPlan: a.farmPlan }))}
              combined={data.combinedFarmPlan}
              todayKey={todayKey}
              flash={flash}
              request={mapRequest}
            />
          </div>
        )}
      </main>
    </div>
  );
}

// ============================================================================
// Block hiển thị "Cần farm gì" (dùng chung cho từng acc và tổng hợp chung)
// Bỏ qua Mora/EXP/Gem chung - chỉ hiện Boss, Sách, Bí cảnh VK, Quái, Đặc sản
// ============================================================================

function FarmPlanGrid({
  plan,
  todayKey,
  compact = false,
}: {
  plan: AccountFarmPlan;
  todayKey: string;
  compact?: boolean;
}) {
  const [onlyToday, setOnlyToday] = useState(false);

  const hasAny =
    plan.worldBosses.length > 0 ||
    plan.weeklyBosses.length > 0 ||
    plan.talentBooks.length > 0 ||
    plan.weaponDomains.length > 0 ||
    plan.enemies.length > 0 ||
    plan.localSpecialties.length > 0;

  if (!hasAny) {
    return (
      <p className="rounded border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
        Không còn nguyên liệu đặc thù cần farm (mọi việc đã xong hoặc chỉ còn nhiệm vụ/danh vọng).
      </p>
    );
  }

  const shownBooks = onlyToday
    ? plan.talentBooks.filter((d) => isDomainOpenToday(d.days, todayKey))
    : plan.talentBooks;
  const shownWeapons = onlyToday
    ? plan.weaponDomains.filter((d) => isDomainOpenToday(d.days, todayKey))
    : plan.weaponDomains;

  return (
    <div className="space-y-3">
      {(plan.talentBooks.length > 0 || plan.weaponDomains.length > 0) && (
        <div className="flex items-center justify-end gap-2">
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={onlyToday}
              onChange={(e) => setOnlyToday(e.target.checked)}
              className="h-3.5 w-3.5"
            />
            Chỉ hiện bí cảnh mở hôm nay
          </label>
        </div>
      )}

      {/* Boss thế giới & Boss tuần */}
      {(plan.worldBosses.length > 0 || plan.weeklyBosses.length > 0) && (
        <section>
          <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
            <span>Boss cần đánh</span>
            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-700">
              {plan.worldBosses.length + plan.weeklyBosses.length}
            </span>
          </h4>
          <div className={`grid gap-2 ${compact ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2 xl:grid-cols-3"}`}>
            {plan.worldBosses.map((b) => (
              <BossCard key={`wb-${b.matId}`} entry={b} weekly={false} />
            ))}
            {plan.weeklyBosses.map((b) => (
              <BossCard key={`wk-${b.matId}`} entry={b} weekly={true} />
            ))}
          </div>
        </section>
      )}

      {/* Sách thiên phú */}
      {shownBooks.length > 0 && (
        <section>
          <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
            <span>Sách Thiên Phú (Bí Cảnh)</span>
            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] text-sky-800">{shownBooks.length}</span>
          </h4>
          <div className={`grid gap-2 ${compact ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2 xl:grid-cols-3"}`}>
            {shownBooks.map((d) => (
              <DomainCard key={d.key} entry={d} todayKey={todayKey} kind="book" />
            ))}
          </div>
        </section>
      )}

      {/* Bí cảnh đột phá vũ khí */}
      {shownWeapons.length > 0 && (
        <section>
          <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
            <span>Nguyên Liệu Vũ Khí (Bí Cảnh)</span>
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">{shownWeapons.length}</span>
          </h4>
          <div className={`grid gap-2 ${compact ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2 xl:grid-cols-3"}`}>
            {shownWeapons.map((d) => (
              <DomainCard key={d.key} entry={d} todayKey={todayKey} kind="weapon" />
            ))}
          </div>
        </section>
      )}

      {/* Đánh quái lấy nguyên liệu */}
      {plan.enemies.length > 0 && (
        <section>
          <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
            <span>Đánh quái lấy nguyên liệu (NV &amp; VK)</span>
            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-700">{plan.enemies.length}</span>
          </h4>
          <div className={`grid gap-2 ${compact ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2 xl:grid-cols-3"}`}>
            {plan.enemies.map((e) => (
              <EnemyCard key={e.key} entry={e} />
            ))}
          </div>
        </section>
      )}

      {/* Đặc sản khu vực */}
      {plan.localSpecialties.length > 0 && (
        <section>
          <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
            <span>Đặc sản khu vực (0 resin, hồi 48h)</span>
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">{plan.localSpecialties.length}</span>
          </h4>
          <div className={`grid gap-2 ${compact ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2 xl:grid-cols-3"}`}>
            {plan.localSpecialties.map((loc) => (
              <LocalCard key={loc.matId} entry={loc} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function BossCard({ entry: b, weekly }: { entry: FarmBossEntry; weekly: boolean }) {
  return (
    <div
      className={`flex gap-2.5 rounded border p-2 ${
        weekly ? "border-rose-200 bg-rose-50/40" : "border-slate-200 bg-white"
      }`}
    >
      <GameIcon src={b.bossIcon} alt={b.bossName} size={52} rarity={weekly ? 5 : 4} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-1">
          <p className="truncate text-xs font-bold text-slate-900" title={b.bossName}>
            {b.bossName}
          </p>
          {weekly && (
            <span className="shrink-0 rounded bg-rose-100 px-1 py-0.2 text-[10px] font-medium text-rose-700">
              Tuần
            </span>
          )}
        </div>
        <div className="mt-1 flex items-center gap-1.5">
          <GameIcon src={b.matIcon} alt={b.matName} size={22} rarity={weekly ? 5 : 4} />
          <span className="truncate text-[11px] text-slate-700" title={b.matName}>
            {b.matName}
          </span>
          <span className="ml-auto shrink-0 rounded bg-slate-900 px-1.5 py-0.5 text-[11px] font-bold text-white">
            ×{b.count}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-1">
          <div className="flex -space-x-1">
            {b.forItems.map((fi) => (
              <GameIcon
                key={`${fi.kind}-${fi.name}`}
                src={fi.icon}
                alt={`${fi.name}${fi.count ? ` (×${fi.count})` : ""}`}
                size={20}
                rounded="rounded-full"
                className="ring-1 ring-white"
              />
            ))}
          </div>
          <span className="text-[10px] text-slate-500">
            ~{b.runsMin}–{b.runsMax} lượt
          </span>
        </div>
      </div>
    </div>
  );
}

function DomainCard({
  entry: d,
  todayKey,
  kind,
}: {
  entry: FarmDomainEntry;
  todayKey: string;
  kind: "book" | "weapon";
}) {
  const open = isDomainOpenToday(d.days, todayKey);
  return (
    <div
      className={`rounded border p-2 ${
        open ? "border-emerald-300 bg-emerald-50/35" : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex items-start gap-2">
        <GameIcon src={d.primaryIcon} alt={d.seriesName} size={42} rarity={kind === "book" ? 3 : 4} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <p className="truncate text-xs font-bold text-slate-900" title={d.seriesName}>
              {d.seriesName}
            </p>
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                open ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"
              }`}
            >
              {open ? `Mở (${d.daysVi})` : d.daysVi || "Mọi ngày"}
            </span>
          </div>
          {d.domainName && d.domainName !== d.seriesName && (
            <p className="truncate text-[10px] text-slate-500" title={d.domainName}>
              {d.domainName}
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap gap-1">
            {d.mats.map((m) => (
              <span
                key={m.id}
                title={m.name}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1 py-0.5 text-[11px] font-medium"
              >
                <GameIcon src={m.icon} alt={m.name} size={18} rarity={m.rank} rounded="rounded-sm" />
                <span>×{m.count}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-1.5 flex items-center gap-1 border-t border-slate-100 pt-1.5">
        <span className="text-[10px] text-slate-400">Dùng cho:</span>
        <div className="flex flex-wrap gap-1">
          {d.forItems.map((fi) => (
            <span
              key={`${fi.kind}-${fi.name}`}
              title={`${fi.name}${fi.from && fi.to ? ` (${fi.from}→${fi.to})` : ""}`}
              className="inline-flex items-center gap-1 rounded bg-slate-100 pr-1.5 text-[10px] text-slate-700"
            >
              <GameIcon src={fi.icon} alt={fi.name} size={18} rounded="rounded-sm" />
              <span className="max-w-24 truncate">{fi.name}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function EnemyCard({ entry: e }: { entry: FarmEnemyEntry }) {
  return (
    <div className="rounded border border-slate-200 bg-white p-2">
      <div className="flex items-start gap-2">
        <GameIcon src={e.enemyIcon} alt={e.enemyName} size={46} rarity={3} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-bold text-slate-900" title={e.enemyName}>
            {e.enemyName}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {e.mats.map((m) => (
              <span
                key={m.id}
                title={m.name}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[11px] font-medium"
              >
                <GameIcon src={m.icon} alt={m.name} size={18} rarity={m.rank} rounded="rounded-sm" />
                <span>×{m.count}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1 border-t border-slate-100 pt-1.5">
        {e.forItems.map((fi) => (
          <GameIcon
            key={`${fi.kind}-${fi.name}`}
            src={fi.icon}
            alt={fi.name}
            size={20}
            rounded="rounded-sm"
            rarity={fi.kind === "character" ? 5 : fi.kind === "talent" ? 4 : 3}
          />
        ))}
        <span className="ml-auto text-[10px] text-slate-500">{e.forItems.length} món dùng</span>
      </div>
    </div>
  );
}

function LocalCard({ entry: loc }: { entry: FarmLocalEntry }) {
  return (
    <div className="flex items-center gap-2 rounded border border-slate-200 bg-white p-2">
      <GameIcon src={loc.matIcon} alt={loc.matName} size={38} rarity={1} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1">
          <p className="truncate text-xs font-semibold text-slate-900" title={loc.matName}>
            {loc.matName}
          </p>
          <span className="shrink-0 rounded bg-emerald-700 px-1.5 py-0.5 text-[11px] font-bold text-white">
            ×{loc.count}
          </span>
        </div>
        {loc.hint && (
          <p className="truncate text-[10px] text-slate-500" title={loc.hint}>
            {loc.hint}
          </p>
        )}
        <div className="mt-1 flex gap-1">
          {loc.forItems.map((fi) => (
            <GameIcon key={fi.name} src={fi.icon} alt={fi.name} size={18} rounded="rounded-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Tab 1: Tài khoản & Cần farm (màn hình làm việc chính!)
// ============================================================================

function AccountsTab({
  data,
  todayKey,
  run,
  flash,
  onOpenMap,
  onImport,
  onSettings,
}: {
  data: Dashboard;
  todayKey: string;
  run: (fn: () => Promise<unknown>, okMsg?: string) => Promise<void>;
  flash: (m: string) => void;
  onOpenMap: (accountId: number) => void;
  onImport: () => void;
  onSettings: () => void;
}) {
  const [selectedId, setSelectedId] = useState<number | "all">("all");
  const [newLabel, setNewLabel] = useState("");
  const [filter, setFilter] = useState("");

  const addAccount = () =>
    run(async () => {
      if (!newLabel.trim()) return;
      createAccount(newLabel);
      setNewLabel("");
    }, "Đã thêm tài khoản");

  const list = data.accounts.filter((a) => {
    if (selectedId !== "all" && a.id !== selectedId) return false;
    if (!filter) return true;
    const f = filter.toLowerCase();
    return (
      a.label.toLowerCase().includes(f) ||
      a.buddy.toLowerCase().includes(f) ||
      a.email.toLowerCase().includes(f) ||
      a.tasks.some((t) => t.display.displayName.toLowerCase().includes(f))
    );
  });

  return (
    <div className="space-y-3">
      {/* Thanh chọn nhanh tài khoản */}
      <div className="flex flex-wrap items-center gap-2 rounded border border-slate-200 bg-white px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            onClick={() => setSelectedId("all")}
            className={`rounded border px-2.5 py-1 text-xs font-medium ${
              selectedId === "all"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            Tất cả ({data.accounts.length})
          </button>
          {data.accounts.map((a) => (
            <button
              key={a.id}
              onClick={() => setSelectedId(a.id)}
              className={`rounded border px-2.5 py-1 text-xs font-medium ${
                selectedId === a.id
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {a.label}{" "}
              <span className={selectedId === a.id ? "text-slate-300" : "text-slate-400"}>
                {a.doneCount}/{a.totalCount}
              </span>
            </button>
          ))}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Tìm acc / NV / VK..."
            className="w-44 rounded border border-slate-300 px-2 py-1 text-xs focus:border-slate-900 focus:outline-none"
          />
          <input
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addAccount()}
            placeholder="Thêm acc (vd: Quest 12)"
            className="w-40 rounded border border-slate-300 px-2 py-1 text-xs focus:border-slate-900 focus:outline-none"
          />
          <button
            onClick={addAccount}
            className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
          >
            + Acc
          </button>
        </div>
      </div>

      {data.accounts.length === 0 ? (
        <div className="rounded border border-slate-200 bg-white p-6 text-center">
          <h2 className="text-sm font-semibold text-slate-900">Chưa có dữ liệu trên trình duyệt này</h2>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-5 text-slate-500">
            Thêm nhiệm vụ mới hoặc khôi phục bản sao lưu. Nếu bạn từng dùng bản database, dữ liệu cũ chưa bị xóa;
            xem hướng dẫn chuyển dữ liệu trong phần Cài đặt.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button onClick={onImport} className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800">
              Nhập nhiệm vụ
            </button>
            <button onClick={onSettings} className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Khôi phục / chuyển dữ liệu cũ
            </button>
          </div>
        </div>
      ) : list.length === 0 ? (
        <div className="rounded border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          Không có tài khoản khớp bộ lọc.
        </div>
      ) : null}

      <div className="space-y-4">
        {list.map((a) => (
          <AccountCard key={a.id} account={a} todayKey={todayKey} run={run} flash={flash} onOpenMap={onOpenMap} />
        ))}
      </div>
    </div>
  );
}

function AccountCard({
  account: a,
  todayKey,
  run,
  flash,
  onOpenMap,
}: {
  account: Account;
  todayKey: string;
  run: (fn: () => Promise<unknown>, okMsg?: string) => Promise<void>;
  flash: (m: string) => void;
  onOpenMap: (accountId: number) => void;
}) {
  const [view, setView] = useState<"farm" | "tasks" | "both">("both");
  const [showPass, setShowPass] = useState(false);
  const [editCred, setEditCred] = useState(false);
  const [email, setEmail] = useState(a.email);
  const [password, setPassword] = useState(a.password);
  const [buddy, setBuddy] = useState(a.buddy);
  const [repValue, setRepValue] = useState(String(a.reputation));
  const [questStatus, setQuestStatus] = useState(a.questStatus);
  const [notes, setNotes] = useState(a.notes);

  useEffect(() => {
    setEmail(a.email);
    setPassword(a.password);
    setBuddy(a.buddy);
    setRepValue(String(a.reputation));
    setQuestStatus(a.questStatus);
    setNotes(a.notes);
  }, [a.email, a.password, a.buddy, a.reputation, a.questStatus, a.notes]);

  const patchAccount = (body: Record<string, unknown>, msg?: string) =>
    run(async () => updateAccount(a.id, body), msg);

  const patchTask = (id: number, body: Record<string, unknown>) =>
    run(async () => updateTask(id, body));

  const removeTask = (id: number) => run(async () => deleteTask(id), "Đã xóa việc");

  const addUpgradePlan = (lines: string[]) =>
    run(async () => {
      const result = importTasks(lines.join("\n"), a.id);
      flash(result.tasksAdded ? `Đã thêm ${result.tasksAdded} mục nâng cấp` : "Tiến trình này đã có");
    });

  const addPlainQuest = (title: string) =>
    run(async () => createPlainQuest(a.id, title), "Đã thêm quest");

  const copy = async (text: string, label: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      flash(`Đã copy ${label}`);
    } catch {
      flash("Không copy được");
    }
  };

  const pct = a.totalCount ? Math.round((a.doneCount / a.totalCount) * 100) : 0;

  return (
    <section className={`rounded border border-slate-200 bg-white ${a.active ? "" : "opacity-65"}`}>
      {/* Header gọn, dễ đọc, copy nhanh Email/Pass */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold text-slate-900">{a.label}</h2>
          {a.reputation > 0 && (
            <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800">
              {fmt(a.reputation)} DV
            </span>
          )}
          {a.buddy && (
            <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-700">
              @{a.buddy}
            </span>
          )}
          {a.questStatus && (
            <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700">
              {a.questStatus}
            </span>
          )}
          {!a.active && (
            <span className="rounded bg-slate-300 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
              Tạm tắt
            </span>
          )}
        </div>

        {/* Đăng nhập nhanh */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {a.email && (
            <button
              onClick={() => copy(a.email, "email")}
              title="Bấm để copy email"
              className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:bg-slate-100"
            >
              {a.email}
            </button>
          )}
          {a.password && (
            <div className="flex items-center overflow-hidden rounded border border-slate-200 bg-white">
              <button
                onClick={() => copy(a.password, "mật khẩu")}
                title="Bấm để copy mật khẩu"
                className="px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:bg-slate-100"
              >
                {showPass ? a.password : "••••••••"}
              </button>
              <button
                onClick={() => setShowPass((s) => !s)}
                className="border-l border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-slate-100"
              >
                {showPass ? "ẩn" : "hiện"}
              </button>
            </div>
          )}
          <span className="ml-1 font-semibold text-slate-800">
            {a.doneCount}/{a.totalCount} ({pct}%)
          </span>
          <button
            onClick={() => setEditCred((v) => !v)}
            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100"
          >
            {editCred ? "Đóng sửa" : "Sửa acc"}
          </button>
        </div>
      </div>

      {/* Thanh sửa thông tin tài khoản (ẩn mặc định cho gọn) */}
      {editCred && (
        <div className="grid gap-2 border-b border-slate-200 bg-amber-50/40 px-3 py-2 text-xs sm:grid-cols-3 lg:grid-cols-5">
          <label className="space-y-0.5">
            <span className="text-slate-500">Email</span>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => email !== a.email && patchAccount({ email }, "Đã lưu email")}
              className="w-full rounded border bg-white px-2 py-1"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-slate-500">Mật khẩu</span>
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={() => password !== a.password && patchAccount({ password }, "Đã lưu mật khẩu")}
              className="w-full rounded border bg-white px-2 py-1"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-slate-500">Bạn bè</span>
            <input
              value={buddy}
              onChange={(e) => setBuddy(e.target.value)}
              onBlur={() => buddy !== a.buddy && patchAccount({ buddy }, "Đã lưu")}
              className="w-full rounded border bg-white px-2 py-1"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-slate-500">Danh vọng</span>
            <input
              type="number"
              value={repValue}
              onChange={(e) => setRepValue(e.target.value)}
              onBlur={() => Number(repValue) !== a.reputation && patchAccount({ reputation: Number(repValue) }, "Đã lưu")}
              className="w-full rounded border bg-white px-2 py-1"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-slate-500">Trạng thái</span>
            <input
              value={questStatus}
              onChange={(e) => setQuestStatus(e.target.value)}
              onBlur={() => questStatus !== a.questStatus && patchAccount({ questStatus }, "Đã lưu")}
              className="w-full rounded border bg-white px-2 py-1"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-3 lg:col-span-5">
            <button
              onClick={() => patchAccount({ resetTasks: true }, "Đã reset tiến độ")}
              className="rounded border bg-white px-2 py-1 hover:bg-slate-50"
            >
              Reset tiến độ
            </button>
            <button
              onClick={() => patchAccount({ active: !a.active }, a.active ? "Đã tắt acc" : "Đã bật acc")}
              className="rounded border bg-white px-2 py-1 hover:bg-slate-50"
            >
              {a.active ? "Tạm tắt acc" : "Bật lại acc"}
            </button>
            <button
              onClick={() => {
                if (confirm(`Xóa tài khoản ${a.label} và toàn bộ việc?`)) {
                  run(async () => deleteAccount(a.id), "Đã xóa acc");
                }
              }}
              className="rounded border border-rose-200 bg-white px-2 py-1 text-rose-600 hover:bg-rose-50"
            >
              Xóa acc
            </button>
          </div>
        </div>
      )}

      {/* Thanh chuyển góc nhìn trong từng acc */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5 text-xs">
        <div className="flex items-center gap-1">
          {(
            [
              ["both", "Song song"],
              ["farm", "Chỉ cần farm gì"],
              ["tasks", "Chỉ danh sách việc"],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setView(k)}
              className={`rounded px-2 py-0.5 font-medium ${
                view === k ? "bg-slate-200 text-slate-900" : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        {a.farmPlan.unmatchedTasks.length > 0 && (
          <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800">
            Chưa khớp catalog: {a.farmPlan.unmatchedTasks.join(", ")}
          </span>
        )}
      </div>

      {/* Nội dung chính: CẦN FARM GÌ + DANH SÁCH VIỆC */}
      <div
        className={`grid gap-4 p-3 ${
          view === "both" ? "lg:grid-cols-12" : "grid-cols-1"
        }`}
      >
        {(view === "farm" || view === "both") && (
          <div className={view === "both" ? "lg:col-span-7" : ""}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-900">
                Cần farm gì cho {a.label}
              </h3>
              <span className="flex items-center gap-2 text-[11px] text-slate-500">
                Boss · Sách · Bí cảnh VK · Quái · Đặc sản
                <button
                  onClick={() => onOpenMap(a.id)}
                  className="rounded bg-sky-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-sky-700"
                >
                  Xem trên bản đồ
                </button>
              </span>
            </div>
            <div className="max-h-[720px] overflow-y-auto overscroll-contain pr-1">
              <FarmPlanGrid plan={a.farmPlan} todayKey={todayKey} compact />
            </div>
          </div>
        )}

        {(view === "tasks" || view === "both") && (
          <div className={view === "both" ? "lg:col-span-5" : ""}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-900">
                Danh sách việc ({a.doneCount}/{a.totalCount})
              </h3>
            </div>

            <div className="max-h-[480px] divide-y divide-slate-100 overflow-y-auto overscroll-contain rounded border border-slate-200">
              {a.tasks.length === 0 && (
                <p className="p-3 text-xs text-slate-500">Chưa có việc.</p>
              )}
              {a.tasks.map((t) => (
                <TaskRow key={t.id} task={t} patchTask={patchTask} removeTask={removeTask} />
              ))}
            </div>

            <AccountUpgradeComposer onAdd={addUpgradePlan} />
            <PlainQuestEntry onAdd={addPlainQuest} />

            <div className="mt-2">
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                onBlur={() => notes !== a.notes && patchAccount({ notes }, "Đã lưu ghi chú")}
                rows={2}
                placeholder={`Ghi chú riêng cho ${a.label}...`}
                className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}


type UpgradeChoice =
  | { kind: "character"; item: CatalogAvatar }
  | { kind: "weapon"; item: CatalogWeapon };

type SkillPlan = { from: number; to: number; skip: boolean };
const DEFAULT_SKILLS: SkillPlan[] = [
  { from: 1, to: 6, skip: true },
  { from: 1, to: 6, skip: true },
  { from: 1, to: 6, skip: true },
];
const SKILL_NAMES = ["Đánh thường", "Kỹ năng", "Nộ nguyên tố"];

function AccountUpgradeComposer({ onAdd }: { onAdd: (lines: string[]) => void }) {
  const [kind, setKind] = useState<UpgradeChoice["kind"]>("character");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<UpgradeChoice | null>(null);
  const [fromLevel, setFromLevel] = useState(1);
  const [toLevel, setToLevel] = useState(90);
  const [skipLevel, setSkipLevel] = useState(false);
  const [skills, setSkills] = useState<SkillPlan[]>(DEFAULT_SKILLS);
  const [showResults, setShowResults] = useState(false);
  const levels = [1, 20, 40, 50, 60, 70, 80, 90];
  const skillLevels = Array.from({ length: 10 }, (_, i) => i + 1);

  const choices = useMemo<UpgradeChoice[]>(() => {
    const source: UpgradeChoice[] = kind === "character"
      ? Object.values(CATALOG.avatars).map((item) => ({ kind: "character", item }))
      : Object.values(CATALOG.weapons).map((item) => ({ kind: "weapon", item }));
    const q = stripAccents(query.trim().toLocaleLowerCase());
    return source
      .filter(({ item }) => !q || stripAccents(`${item.name} ${item.route}`.toLocaleLowerCase()).includes(q))
      .sort((a, b) => a.item.name.localeCompare(b.item.name, "vi"))
      .slice(0, 8);
  }, [kind, query]);

  const reset = () => {
    setSelected(null);
    setQuery("");
    setFromLevel(1);
    setToLevel(90);
    setSkipLevel(false);
    setSkills(DEFAULT_SKILLS);
  };

  const submit = () => {
    if (!selected) return;
    const lines: string[] = [];
    if (!skipLevel && fromLevel < toLevel) {
      lines.push(selected.kind === "character"
        ? `Nâng nhân vật ${selected.item.name} Level ${fromLevel} -> ${toLevel}`
        : `Nâng cấp vũ khí ${selected.item.name} Level ${fromLevel} -> ${toLevel}`);
    }
    if (selected.kind === "character") {
      const activeSkills = skills.some((skill) => !skill.skip && skill.to > skill.from);
      if (activeSkills) {
        const from = skills.map((skill) => skill.from).join("-");
        const to = skills.map((skill) => skill.skip ? skill.from : skill.to).join("-");
        lines.push(`Nâng Thiên Phú ${selected.item.name} từ ${from} lên ${to}`);
      }
    }
    if (lines.length === 0) return;
    onAdd(lines);
    reset();
  };

  const hasSkillWork = selected?.kind === "character" && skills.some((skill) => !skill.skip && skill.to > skill.from);
  const canSubmit = !!selected && ((!skipLevel && fromLevel < toLevel) || hasSkillWork);

  return (
    <div className="mt-2 rounded-lg border border-violet-200 bg-violet-50/50 p-2.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-slate-800">Thêm tiến trình nâng cấp</p>
          <p className="text-[11px] text-slate-500">Chọn nhân vật hoặc vũ khí trong danh mục.</p>
        </div>
        <div className="flex rounded-md border border-slate-200 bg-white p-0.5">
          {([ ["character", "Nhân vật"], ["weapon", "Vũ khí"] ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => { setKind(value); setSelected(null); setQuery(""); setSkipLevel(false); setSkills(DEFAULT_SKILLS); setFromLevel(1); setToLevel(90); setShowResults(false); }}
              className={`rounded px-2 py-1 text-[10px] font-semibold ${kind === value ? "bg-violet-700 text-white" : "text-slate-600 hover:bg-slate-50"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <label className="mb-1 flex items-center gap-1.5 text-[10px] text-slate-600">
        <input type="checkbox" checked={skipLevel} onChange={(e) => setSkipLevel(e.target.checked)} className="h-3.5 w-3.5" />
        Bỏ qua nâng cấp cấp (chỉ thêm thiên phú nếu đã chọn)
      </label>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(78px,.7fr)_minmax(78px,.7fr)]">
        <div className="relative min-w-0">
          <label className="mb-1 block text-[10px] font-medium text-slate-600">{kind === "character" ? "Tìm nhân vật" : "Tìm vũ khí"}</label>
          <input
            value={selected ? selected.item.name : query}
            onChange={(e) => { setSelected(null); setQuery(e.target.value); setShowResults(true); }}
            onFocus={() => setShowResults(true)}
            onBlur={() => window.setTimeout(() => setShowResults(false), 120)}
            placeholder={kind === "character" ? "Gõ tên nhân vật…" : "Gõ tên vũ khí…"}
            autoComplete="off"
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-xs outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
          />
          {showResults && !selected && choices.length > 0 && (
            <div className="absolute z-30 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-slate-200 bg-white p-1 shadow-xl">
              {choices.map((choice) => (
                <button
                  key={`${choice.kind}-${choice.item.id}`}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => { setSelected(choice); setQuery(choice.item.name); setFromLevel(1); setToLevel(90); setSkipLevel(false); setSkills(DEFAULT_SKILLS); setShowResults(false); }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-violet-50"
                >
                  <GameIcon
                    src={assetUrl(choice.kind === "character" ? `/game-icons/characters/${choice.item.icon}.webp` : `/game-icons/weapons/${choice.item.icon}.webp`)}
                    alt={choice.item.name}
                    size={28}
                    rarity={choice.item.rank}
                    rounded="rounded-md"
                  />
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-800">{choice.item.name}</span>
                  <span className="shrink-0 text-[10px] text-slate-500">{choice.item.rank}★</span>
                </button>
              ))}
            </div>
          )}
          {showResults && !selected && query.trim() && choices.length === 0 && (
            <div className="absolute z-30 mt-1 w-full rounded-md border border-slate-200 bg-white p-3 text-xs text-slate-500 shadow-xl">Không tìm thấy mục phù hợp.</div>
          )}
        </div>
        <label className="block">
          <span className="mb-1 block text-[10px] font-medium text-slate-600">Cấp hiện tại</span>
          <select disabled={skipLevel} value={fromLevel} onChange={(e) => { const n = Number(e.target.value); setFromLevel(n); if (toLevel <= n) setToLevel(levels.find((level) => level > n) ?? n); }} className="w-full rounded-md border border-slate-300 bg-white px-1.5 py-2 text-xs disabled:bg-slate-100 disabled:text-slate-400">
            {levels.filter((level) => level < toLevel || level === fromLevel).map((level) => <option key={level} value={level}>Lv {level}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] font-medium text-slate-600">Mục tiêu</span>
          <select disabled={skipLevel} value={toLevel} onChange={(e) => setToLevel(Number(e.target.value))} className="w-full rounded-md border border-slate-300 bg-white px-1.5 py-2 text-xs disabled:bg-slate-100 disabled:text-slate-400">
            {levels.filter((level) => level > fromLevel || level === toLevel).map((level) => <option key={level} value={level}>Lv {level}</option>)}
          </select>
        </label>
      </div>

      {selected?.kind === "character" && (
        <section className="mt-2 rounded-md border border-violet-100 bg-white/80 p-2">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold text-slate-700">Thiên phú <span className="font-normal text-slate-500">(tùy chọn)</span></span>
            <span className="text-[9px] text-slate-400">Để “Bỏ qua” nếu không farm skill</span>
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
            {skills.map((skill, index) => (
              <div key={SKILL_NAMES[index]} className={`min-w-0 rounded border p-1.5 ${skill.skip ? "border-slate-200 bg-slate-50" : "border-sky-200 bg-sky-50/50"}`}>
                <div className="mb-1 flex min-w-0 items-center justify-between gap-1">
                  <span className="truncate text-[9px] font-semibold text-slate-700">{SKILL_NAMES[index]}</span>
                  <label className="flex shrink-0 items-center gap-1 text-[9px] text-slate-500">
                    <input type="checkbox" checked={skill.skip} onChange={(e) => setSkills((prev) => prev.map((item, i) => i === index ? { ...item, skip: e.target.checked } : item))} className="h-3 w-3" />
                    Bỏ qua
                  </label>
                </div>
                <div className="flex items-center gap-1">
                  <select aria-label={`${SKILL_NAMES[index]} cấp hiện tại`} disabled={skill.skip} value={skill.from} onChange={(e) => { const from = Number(e.target.value); setSkills((prev) => prev.map((item, i) => i === index ? { ...item, from, to: item.to <= from ? Math.min(10, from + 1) : item.to } : item)); }} className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1 py-1 text-[9px] disabled:bg-slate-100 disabled:text-slate-400">
                    {skillLevels.filter((level) => level < skill.to || level === skill.from).map((level) => <option key={level} value={level}>{level}</option>)}
                  </select>
                  <span className="text-[9px] text-slate-400">→</span>
                  <select aria-label={`${SKILL_NAMES[index]} cấp mục tiêu`} disabled={skill.skip} value={skill.to} onChange={(e) => { const to = Number(e.target.value); setSkills((prev) => prev.map((item, i) => i === index ? { ...item, to } : item)); }} className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1 py-1 text-[9px] disabled:bg-slate-100 disabled:text-slate-400">
                    {skillLevels.filter((level) => level > skill.from || level === skill.to).map((level) => <option key={level} value={level}>{level}</option>)}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] text-slate-500">
          {selected?.kind === "weapon" ? "Vũ khí không có cấp thiên phú." : "Bỏ qua cấp nếu chỉ muốn nâng thiên phú; skill bỏ qua mặc định."}
        </span>
        <button type="button" disabled={!canSubmit} onClick={submit} className="rounded-md bg-violet-700 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:bg-slate-300">
          Thêm tiến trình
        </button>
      </div>
    </div>
  );
}

function PlainQuestEntry({ onAdd }: { onAdd: (title: string) => void }) {
  const [title, setTitle] = useState("");
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim()) return;
    onAdd(title);
    setTitle("");
  };
  return (
    <form onSubmit={submit} className="mt-2 rounded-lg border border-slate-200 bg-white p-2.5">
      <div className="mb-1.5">
        <p className="text-xs font-semibold text-slate-800">Quest tự nhập</p>
        <p className="text-[10px] text-slate-500">Text thuần; đánh dấu xong bằng checkbox cạnh quest.</p>
      </div>
      <div className="flex min-w-0 gap-1.5">
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={180} placeholder="Ví dụ: Hoàn thành nhiệm vụ truyền thuyết…" className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-2 text-xs outline-none focus:border-slate-800" />
        <button type="submit" disabled={!title.trim()} className="shrink-0 rounded-md bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-300">Thêm quest</button>
      </div>
    </form>
  );
}

function TaskRow({
  task: t,
  patchTask,
  removeTask,
}: {
  task: Task;
  patchTask: (id: number, body: Record<string, unknown>) => Promise<void>;
  removeTask: (id: number) => Promise<void>;
}) {
  const disp = t.display;
  const avatar = t.subjectType === "character" ? matchAvatar(t.subject) : null;
  const weapon = t.subjectType === "weapon" ? matchWeapon(t.subject) : null;
  const iconSrc = avatar
    ? assetUrl(`/game-icons/characters/${avatar.icon}.webp`)
    : weapon
      ? assetUrl(`/game-icons/weapons/${weapon.icon}.webp`)
      : disp.icon;
  const [expanded, setExpanded] = useState(false);
  return (
    <div className={`px-2 py-1.5 text-xs hover:bg-slate-50 ${t.done ? "bg-slate-50/70 opacity-60" : ""}`}>
      <div className="flex min-w-0 items-center gap-2">
        <input
          type="checkbox"
          checked={t.done}
          onChange={(e) => patchTask(t.id, { done: e.target.checked })}
          aria-label={`${t.done ? "Bỏ hoàn thành" : "Hoàn thành"}: ${disp.displayName}`}
          className="h-3.5 w-3.5 shrink-0"
        />
        <GameIcon src={iconSrc} alt={disp.displayName} size={28} rarity={disp.rarity} rounded="rounded" />
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className={`shrink-0 rounded border px-1 py-0.5 text-[9px] font-semibold leading-none ${TYPE_BADGE[t.subjectType] ?? TYPE_BADGE.other}`}>
            {TYPE_LABEL[t.subjectType] ?? "Khác"}
          </span>
          <span className={`min-w-0 flex-1 truncate font-semibold text-slate-900 ${t.done ? "line-through" : ""}`} title={disp.displayName}>
            {disp.displayName}
          </span>
          {disp.rarity && ["character", "weapon"].includes(t.subjectType) && (
            <span className="hidden shrink-0 text-[10px] font-semibold text-amber-600 sm:inline">{disp.rarity}★</span>
          )}
          {!disp.matched && ["character", "weapon", "talent"].includes(t.subjectType) && (
            <span className="hidden shrink-0 rounded bg-amber-100 px-1 text-[9px] text-amber-800 sm:inline">chưa khớp</span>
          )}
          {t.fromLevel !== null && t.toLevel !== null && (
            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">Lv {t.fromLevel} → {t.toLevel}</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          title={expanded ? "Thu gọn chi tiết" : "Xem chi tiết và vật liệu"}
          className="shrink-0 rounded px-1.5 py-1 text-[10px] font-medium text-slate-500 hover:bg-slate-200 hover:text-slate-800"
        >
          {expanded ? "Ẩn" : "Chi tiết"}
        </button>
        <button
          type="button"
          onClick={() => removeTask(t.id)}
          title="Xóa việc"
          aria-label={`Xóa ${disp.displayName}`}
          className="shrink-0 px-1 text-sm leading-none text-slate-400 hover:text-rose-600"
        >
          ×
        </button>
      </div>

      {expanded && (
        <div className="ml-6 mt-2 space-y-1.5 border-l-2 border-slate-200 pl-2.5">
          {t.fromLevel !== null && t.toLevel !== null && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-600">
              <span className="font-medium">Cấp:</span>
              <input
                type="number"
                min={1}
                max={90}
                defaultValue={t.fromLevel}
                aria-label="Cấp hiện tại"
                onBlur={(e) => { const value = Number(e.target.value); if (value !== t.fromLevel) patchTask(t.id, { fromLevel: value }); }}
                className="w-12 rounded border border-slate-200 bg-white px-1 py-0.5 text-center"
              />
              <span>→</span>
              <input
                type="number"
                min={1}
                max={90}
                defaultValue={t.toLevel}
                aria-label="Cấp mục tiêu"
                onBlur={(e) => { const value = Number(e.target.value); if (value !== t.toLevel) patchTask(t.id, { toLevel: value }); }}
                className="w-12 rounded border border-slate-200 bg-white px-1 py-0.5 text-center"
              />
            </div>
          )}
          {disp.preview.length > 0 && !t.done && (
            <div className="flex flex-wrap gap-1">
              {disp.preview.map((ch, idx) => (
                <span
                  key={`${ch.kind}-${idx}`}
                  className="inline-flex max-w-full items-center gap-1 rounded border border-slate-200 bg-white px-1 py-0.5 text-[10px] text-slate-600"
                >
                  <GameIcon src={ch.icon} alt={ch.label} size={16} rounded="rounded-sm" />
                  <span className="max-w-36 truncate">{ch.label}</span>
                  {ch.daysVi && <span className="shrink-0 font-semibold text-emerald-700">{ch.daysVi}</span>}
                </span>
              ))}
            </div>
          )}
          {disp.preview.length === 0 && <span className="text-[10px] text-slate-500">Không có vật liệu xem trước.</span>}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Tab 2: Tổng hợp chung (gộp tất cả acc đang bật)
// ============================================================================

function OverviewTab({
  data,
  todayKey,
  flash,
}: {
  data: Dashboard;
  todayKey: string;
  flash: (m: string) => void;
}) {
  const t = data.totals;
  const active = data.accounts.filter((a) => a.active);
  const done = data.accounts.reduce((s, a) => s + a.doneCount, 0);
  const total = data.accounts.reduce((s, a) => s + a.totalCount, 0);

  const copySummary = async () => {
    const lines = [
      `TỔNG HỢP FARM (${data.startDate})`,
      `Mora: ${fmt(t.mora)} | Hero's Wit: ${fmt(t.heroWit)} | Resin ước tính: ${fmt(data.plan.totalResin)}`,
      "",
      "BOSS CẦN ĐÁNH:",
      ...data.combinedFarmPlan.worldBosses.map((b) => `- ${b.bossName}: ${b.matName} x${b.count}`),
      ...data.combinedFarmPlan.weeklyBosses.map((b) => `- [Tuần] ${b.bossName}: ${b.matName} x${b.count}`),
      "",
      "SÁCH THIÊN PHÚ:",
      ...data.combinedFarmPlan.talentBooks.map((d) => `- ${d.seriesName} (${d.daysVi}): ${d.totalCount} quyển`),
      "",
      "BÍ CẢNH VŨ KHÍ:",
      ...data.combinedFarmPlan.weaponDomains.map((d) => `- ${d.seriesName} (${d.daysVi}): ${d.totalCount} món`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      flash("Đã copy tổng hợp");
    } catch {
      flash("Không copy được");
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatBox label="Tài khoản bật" value={`${active.length}/${data.accounts.length}`} />
        <StatBox label="Tiến độ việc" value={`${done}/${total}`} />
        <StatBox label="Mora tổng" value={fmt(t.mora)} icon={data.coreIcons.mora} />
        <StatBox label="Kinh nghiệm Anh Hùng" value={`≈ ${fmt(t.heroWit)}`} icon={data.coreIcons.heroWit} />
      </div>

      <section className="rounded border border-slate-200 bg-white p-3">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            Tổng hợp cần farm (gộp tất cả tài khoản đang bật)
          </h2>
          <button
            onClick={copySummary}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
          >
            Copy tổng hợp
          </button>
        </div>
        <FarmPlanGrid plan={data.combinedFarmPlan} todayKey={todayKey} compact />
      </section>

      <section className="rounded border border-slate-200 bg-white p-3">
        <h2 className="mb-2 text-sm font-bold text-slate-900">Nhiệm vụ / Danh vọng còn chờ</h2>
        <ul className="divide-y divide-slate-100 text-xs">
          {data.accounts.flatMap((a) =>
            a.tasks
              .filter((tk) => !tk.done && ["quest", "reputation", "other"].includes(tk.subjectType))
              .map((tk) => (
                <li key={tk.id} className="flex items-center gap-2 py-1.5">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                    {a.label}
                  </span>
                  {tk.display.icon && <GameIcon src={tk.display.icon} alt={tk.subject} size={22} rounded="rounded-full" />}
                  <span className="text-slate-800">
                    {tk.display.displayName}
                    {tk.fromLevel !== null && tk.toLevel !== null ? ` (Lv ${tk.fromLevel} → ${tk.toLevel})` : ""}
                  </span>
                </li>
              )),
          )}
        </ul>
      </section>
    </div>
  );
}

function StatBox({ label, value, icon }: { label: string; value: string; icon?: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded border border-slate-200 bg-white px-3 py-2">
      {icon && <GameIcon src={icon} alt={label} size={32} rarity={4} />}
      <div>
        <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
        <p className="text-base font-bold text-slate-900">{value}</p>
      </div>
    </div>
  );
}

// ============================================================================
// Tab 3: Lịch farm 7 ngày (theo ngày mở bí cảnh THẬT của game!)
// ============================================================================

function PlanTab({
  data,
  resinBudget,
  startDate,
  onBudget,
  onStart,
}: {
  data: Dashboard;
  resinBudget: number;
  startDate: string;
  onBudget: (v: number) => void;
  onStart: (v: string) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3 rounded border border-slate-200 bg-white px-3 py-2 text-xs">
        <label>
          <span className="block text-slate-500">Ngày bắt đầu</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => onStart(e.target.value)}
            className="mt-0.5 rounded border border-slate-300 px-2 py-1"
          />
        </label>
        <label>
          <span className="block text-slate-500">Resin / ngày</span>
          <input
            type="number"
            min={20}
            step={20}
            value={resinBudget}
            onChange={(e) => onBudget(Number(e.target.value) || 0)}
            className="mt-0.5 w-24 rounded border border-slate-300 px-2 py-1"
          />
        </label>
        <p className="text-slate-500">
          Tổng resin ước tính (boss + sách + bí cảnh VK):{" "}
          <b className="text-slate-900">{fmt(data.plan.totalResin)}</b>. Lịch xếp theo đúng ngày mở thật của từng bí cảnh trong game.
        </p>
      </div>

      <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-4">
        {data.plan.days.map((day) => {
          const pct = day.resinBudget ? Math.min(100, Math.round((day.resinUsed / day.resinBudget) * 100)) : 0;
          return (
            <div key={day.date} className="rounded border border-slate-200 bg-white p-2.5">
              <div className="flex items-baseline justify-between">
                <h3 className="text-xs font-bold text-slate-900">
                  {day.weekdayLabel} · {day.date.slice(5)}
                </h3>
                <span className="text-[11px] font-medium text-slate-600">
                  {fmt(day.resinUsed)}/{fmt(day.resinBudget)} resin
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded bg-slate-100">
                <div className="h-full bg-sky-600" style={{ width: `${pct}%` }} />
              </div>
              {day.domains.length > 0 && (
                <p className="mt-1.5 truncate text-[10px] text-emerald-700" title={day.domains.join(", ")}>
                  Mở: {day.domains.join(", ")}
                </p>
              )}
              <ul className="mt-2 space-y-1.5 text-xs">
                {day.entries.length === 0 && <li className="text-slate-400">Không có việc phù hợp</li>}
                {day.entries.map((e, i) => (
                  <li key={i} className="flex items-center gap-2 rounded border border-slate-100 bg-slate-50 p-1.5">
                    <GameIcon src={e.icon} alt={e.title} size={28} rounded="rounded-sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-800">{e.account}</span>
                        <span className="text-[10px] text-slate-500">
                          {e.kind === "gather" ? "0 resin" : `${e.runs} lượt · ${e.resin}`}
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-slate-600" title={e.title}>
                        {e.title}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {data.plan.unscheduled.length > 0 && (
        <section className="rounded border border-slate-200 bg-white p-3">
          <h2 className="mb-2 text-xs font-bold uppercase text-slate-700">
            Còn lại sau 7 ngày ({data.plan.unscheduled.length} mục)
          </h2>
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {data.plan.unscheduled.map((e, i) => (
              <div key={i} className="flex items-center gap-2 rounded border border-slate-100 bg-slate-50 p-1.5 text-xs">
                <GameIcon src={e.icon} alt={e.title} size={26} rounded="rounded-sm" />
                <div className="min-w-0 flex-1">
                  <span className="font-semibold text-slate-800">{e.account}</span>
                  <p className="truncate text-[11px] text-slate-600">{e.title}</p>
                </div>
                <span className="shrink-0 text-[10px] text-slate-500">
                  {e.runs} lượt ({e.resin})
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ============================================================================
// Tab 4: Nhập liệu thông minh (có xem trước + ảnh + độ hiếm thật!)
// ============================================================================

type PreviewResponse = {
  accounts: Array<{
    label: string;
    email?: string;
    password?: string;
    reputation?: number;
    buddy?: string;
    questStatus?: string;
  }>;
  tasks: Array<{
    label: string | null;
    subjectType: string;
    subject: string;
    fromLevel: number | null;
    toLevel: number | null;
    rarity: number | null;
    icon: string;
    matched: boolean;
    done: boolean;
  }>;
  skipped: string[];
};

function ImportTab({
  run,
  flash,
  onImported,
}: {
  run: (fn: () => Promise<unknown>, okMsg?: string) => Promise<void>;
  flash: (m: string) => void;
  onImported: () => void;
}) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [result, setResult] = useState<null | {
    accounts: number;
    tasksAdded: number;
    duplicates: number;
    skipped: string[];
    unmatched?: string[];
  }>(null);
  const [busy, setBusy] = useState(false);

  const doPreview = async (input: string) => {
    if (!input.trim()) {
      setPreview(null);
      return;
    }
    try {
      const r: PreviewResponse = previewImport(input);
      setPreview(r);
    } catch (e) {
      flash(`Lỗi xem trước: ${(e as Error).message}`);
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      const r = importTasks(text);
      setResult(r);
      flash(`Đã lưu ${r.tasksAdded} việc (bỏ qua ${r.duplicates} trùng)`);
      await run(async () => {});
      setText("");
      setPreview(null);
      if (r.tasksAdded > 0) onImported();
    } catch (e) {
      flash(`Lỗi: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <section className="rounded border border-slate-200 bg-white p-3 lg:col-span-6">
        <h2 className="text-sm font-bold text-slate-900">Dán danh sách nhiệm vụ</h2>
        <p className="mt-1 text-xs text-slate-500">
          Nhận diện tự động: <code>Quest N: ...</code> / <code>Acc N: ...</code>, email + mật khẩu, danh vọng,{" "}
          <code>{"Nâng X Level 80 -> 90"}</code>, <code>X 80-&gt;90</code>, <code>Nâng Thiên Phú X 2-2-2 lên 6-6-6</code>,{" "}
          <code>Làm Nhiệm Vụ ...</code>. Hỗ trợ tên viết tắt (Rosa, Arlec, Raiden, Ayaka, Childe) và dấu cũ/mới (Nhược Thuỷ / Nhược Thủy, Mãnh/Mảnh Chương Tế Lễ).
        </p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={18}
          placeholder="Dán nội dung vào đây..."
          className="mt-2 w-full rounded border border-slate-300 p-2 font-mono text-xs focus:border-slate-900 focus:outline-none"
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            onClick={() => doPreview(text)}
            disabled={!text.trim()}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-40"
          >
            Xem trước nhận diện
          </button>
          <button
            onClick={submit}
            disabled={busy || !text.trim()}
            className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
          >
            {busy ? "Đang lưu..." : "Lưu trên thiết bị"}
          </button>
          <button
            onClick={() => {
              setText(SAMPLE);
              doPreview(SAMPLE);
            }}
            className="rounded border border-slate-200 px-3 py-1.5 text-xs hover:bg-slate-50"
          >
            Dán mẫu Quest 10 &amp; 8
          </button>
          <button
            onClick={() => {
              setText("");
              setPreview(null);
            }}
            className="rounded border border-slate-200 px-3 py-1.5 text-xs hover:bg-slate-50"
          >
            Xóa
          </button>
        </div>

        {result && (
          <div className="mt-3 rounded border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-900">
            Đã thêm <b>{result.tasksAdded}</b> việc · Bỏ qua <b>{result.duplicates}</b> việc trùng ·{" "}
            <b>{result.accounts}</b> tài khoản.
            {result.unmatched && result.unmatched.length > 0 && (
              <div className="mt-1 text-amber-800">
                Chưa khớp catalog: {result.unmatched.join(", ")}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="rounded border border-slate-200 bg-white p-3 lg:col-span-6">
        <h2 className="text-sm font-bold text-slate-900">Kết quả xem trước</h2>
        {!preview ? (
          <p className="mt-2 text-xs text-slate-500">
            Bấm <b>Xem trước nhận diện</b> hoặc <b>Dán mẫu Quest 10 &amp; 8</b> để kiểm tra từng dòng trước khi lưu.
          </p>
        ) : (
          <div className="mt-2 space-y-3 text-xs">
            <div className="flex flex-wrap gap-2">
              {preview.accounts.map((a) => (
                <div key={a.label} className="rounded border border-slate-200 bg-slate-50 px-2 py-1">
                  <b>{a.label}</b>
                  {a.reputation ? ` · ${fmt(a.reputation)} DV` : ""}
                  {a.buddy ? ` · @${a.buddy}` : ""}
                  {a.questStatus ? ` · ${a.questStatus}` : ""}
                  {a.email ? ` · ${a.email}` : ""}
                </div>
              ))}
            </div>

            <div className="max-h-[460px] divide-y divide-slate-100 overflow-y-auto rounded border border-slate-200">
              {preview.tasks.map((t, idx) => (
                <div key={idx} className="flex items-center gap-2 px-2 py-1">
                  <GameIcon src={t.icon} alt={t.subject} size={28} rarity={t.rarity} rounded="rounded-sm" />
                  <span className="w-16 shrink-0 text-[10px] font-semibold text-slate-500">
                    {t.label ?? "Chưa gán"}
                  </span>
                  <span
                    className={`rounded border px-1 py-0.2 text-[10px] font-semibold ${
                      TYPE_BADGE[t.subjectType] ?? TYPE_BADGE.other
                    }`}
                  >
                    {TYPE_LABEL[t.subjectType] ?? "Khác"}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{t.subject}</span>
                  {t.rarity && ["character", "weapon"].includes(t.subjectType) && (
                    <span className="text-[10px] font-bold text-amber-600">{t.rarity}★</span>
                  )}
                  {t.fromLevel !== null && t.toLevel !== null && (
                    <span className="shrink-0 text-[11px] text-slate-500">
                      {t.fromLevel}→{t.toLevel}
                    </span>
                  )}
                  {!t.matched && ["character", "weapon", "talent"].includes(t.subjectType) && (
                    <span className="shrink-0 rounded bg-amber-100 px-1 text-[10px] text-amber-800">?</span>
                  )}
                </div>
              ))}
            </div>

            {preview.skipped.length > 0 && (
              <div className="rounded border border-amber-200 bg-amber-50 p-2 text-amber-800">
                <b>Bỏ qua ({preview.skipped.length}):</b> {preview.skipped.join(" | ")}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

// ============================================================================
// Tab 5: Ghi chú
// ============================================================================

function NotesTab({
  data,
  run,
}: {
  data: Dashboard;
  run: (fn: () => Promise<unknown>, okMsg?: string) => Promise<void>;
}) {
  const [content, setContent] = useState("");
  const [accountId, setAccountId] = useState<string>("");

  const add = () =>
    run(async () => {
      if (!content.trim()) return;
      createNote(content, accountId ? Number(accountId) : null);
      setContent("");
    }, "Đã lưu ghi chú");

  const labelOf = (id: number | null) => data.accounts.find((a) => a.id === id)?.label ?? "Chung";

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <section className="rounded border border-slate-200 bg-white p-3">
        <h2 className="text-sm font-bold">Thêm ghi chú</h2>
        <select
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          className="mt-2 w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
        >
          <option value="">Ghi chú chung</option>
          {data.accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={5}
          placeholder="VD: Quest 8 đã đánh xong boss tuần thứ 2..."
          className="mt-2 w-full rounded border border-slate-300 p-2 text-xs"
        />
        <button onClick={add} className="mt-2 rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">
          Lưu ghi chú
        </button>
      </section>

      <section className="space-y-2 lg:col-span-2">
        {data.notes.length === 0 && <p className="text-xs text-slate-500">Chưa có ghi chú.</p>}
        {data.notes.map((n) => (
          <div key={n.id} className="rounded border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold">{labelOf(n.accountId)}</span>
              <button
                onClick={() => run(async () => deleteNote(n.id), "Đã xóa ghi chú")}
                className="text-rose-600 hover:underline"
              >
                xóa
              </button>
            </div>
            <p className="mt-1.5 whitespace-pre-wrap text-xs text-slate-800">{n.content}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
