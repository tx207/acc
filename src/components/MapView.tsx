"use client";

import "leaflet/dist/leaflet.css";
import type { LeafletMouseEvent, Map as LMap } from "leaflet";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AccountFarmPlan } from "@/lib/calc";
import { assetUrl } from "@/lib/assets";
import {
  LOCAL_CHANGE_EVENT,
  LOCAL_DATA_KEY,
  getMapProgress,
  resetMapProgress,
  setMapProgress,
} from "@/lib/local-store";
import {
  DOMAIN_LABEL_ID,
  NODKRAI_LABEL_ID,
  ROUTE_COLORS,
  STATUE_LABEL_ID,
  WAYPOINT_LABEL_ID,
  WAYPOINT_LABEL_IDS,
  cellKey,
  isCollectedNow,
  labelIconUrl,
  loadPoints,
  makeAreaLookup,
  respawnInText,
  type Anchor,
  type LabelInfo,
  type LabelsFile,
  type MapMeta,
  type PointArr,
  type PointsBin,
} from "@/lib/map-data";
import {
  formatDuration,
  planTrip,
  type RoutePoint,
  type Trip,
  type Waypoint,
  type XY,
} from "@/lib/route";

// ============================== Kiểu dữ liệu ==============================

type AccountLite = { id: number; label: string; farmPlan: AccountFarmPlan };

type Props = {
  accounts: AccountLite[];
  combined: AccountFarmPlan;
  todayKey: string;
  flash: (m: string) => void;
  request?: { accountId: number; n: number } | null;
};

type Selected = { labelId: number; pointId: number; x: number; y: number; tripId?: string; stopIndex?: number };

type Hit =
  | { sx: number; sy: number; r: number; pri: 2; sel: Selected }
  | { sx: number; sy: number; r: number; pri: 1; sel: Selected }
  | { sx: number; sy: number; r: number; pri: 3; zoomTo: XY; zoom: number };

type Target = {
  key: string;
  kind: "specialty" | "enemy" | "boss" | "domain";
  name: string;
  icon: string;
  need: number;
  labelIds: number[];
  open?: boolean;
};

type TripRec = {
  id: string;
  name: string;
  color: string;
  visible: boolean;
  labelIds: number[];
  trip: Trip;
  createdAt: number;
};

type SideTab = "targets" | "layers" | "routes";

type Settings = {
  speed: number;
  teleportSeconds: number;
  useTeleport: boolean;
  domainsAsWaypoints: boolean;
  showTpLinks: boolean;
  perRegion: number;
  maxPoints: number;
  scope: string;
  hideCollected: boolean;
};

const DEFAULT_SETTINGS: Settings = {
  speed: 6,
  teleportSeconds: 8,
  useTeleport: true,
  domainsAsWaypoints: true,
  showTpLinks: false,
  perRegion: 30,
  maxPoints: 240,
  scope: "view",
  hideCollected: false,
};

const LS = {
  visible: "gf-map-visible-v3",
  account: "gf-map-account",
  trips: "gf-map-trips-v3",
  view: "gf-map-view-v3",
  settings: "gf-map-settings-v3",
  warm: "gf-map-warm-v3",
};

const KIND_TITLE: Record<Target["kind"], string> = {
  specialty: "Đặc sản",
  boss: "Boss",
  enemy: "Quái",
  domain: "Bí cảnh",
};

function lsGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function lsSet(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* bỏ qua */
  }
}

const fmt = (n: number) => n.toLocaleString("vi-VN");
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Lưới không gian theo nhãn: cellKey -> chỉ số điểm, dựng 1 lần để truy vấn khung nhìn nhanh */
type LabelGrid = { cell: number; map: Map<number, number[]> };
function buildGrid(arr: PointArr, cell: number): LabelGrid {
  const map = new Map<number, number[]>();
  for (let i = 0; i < arr.n; i++) {
    const k = cellKey(arr.xs[i], arr.ys[i], cell);
    const list = map.get(k);
    if (list) list.push(i);
    else map.set(k, [i]);
  }
  return { cell, map };
}

// ============================== Component chính ==============================

export default function MapView({ accounts, combined, todayKey, flash, request }: Props) {
  const [meta, setMeta] = useState<MapMeta | null>(null);
  const [labelsFile, setLabelsFile] = useState<LabelsFile | null>(null);
  const [bin, setBin] = useState<PointsBin | null>(null);
  const [anchors, setAnchors] = useState<Anchor[]>([]);
  const [loadError, setLoadError] = useState("");

  const [tab, setTab] = useState<SideTab>("targets");
  const [visible, setVisible] = useState<Set<number>>(new Set());
  const [visibleReady, setVisibleReady] = useState(false);
  const [profileId, setProfileId] = useState<number>(() => lsGet<number>(LS.account, accounts[0]?.id ?? 0));
  const [progress, setProgress] = useState<Record<number, number>>({});
  const [settings, setSettings] = useState<Settings>(() => ({ ...DEFAULT_SETTINGS, ...lsGet<Partial<Settings>>(LS.settings, {}) }));
  const [selected, setSelected] = useState<Selected | null>(null);
  const [start, setStart] = useState<XY | null>(null);
  const [startMode, setStartMode] = useState(false);
  const [tripsByProfile, setTripsByProfile] = useState<Record<string, TripRec[]>>(() => lsGet(LS.trips, {}));
  const trips = useMemo(() => tripsByProfile[String(profileId)] ?? [], [tripsByProfile, profileId]);
  const setTrips = useCallback<React.Dispatch<React.SetStateAction<TripRec[]>>>(
    (action) => setTripsByProfile((previous) => {
      const key = String(profileId);
      const current = previous[key] ?? [];
      return { ...previous, [key]: typeof action === "function" ? action(current) : action };
    }),
    [profileId],
  );
  const [search, setSearch] = useState("");
  const [mapReady, setMapReady] = useState(false);
  const [openKind, setOpenKind] = useState<Set<Target["kind"]>>(new Set(["specialty", "boss"]));

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapRef = useRef<LMap | null>(null);
  const hitsRef = useRef<Hit[]>([]);
  const iconCache = useRef<Map<number, HTMLImageElement>>(new Map());
  const gridCache = useRef<Map<number, LabelGrid>>(new Map());
  const rafRef = useRef(0);
  const coordRef = useRef<HTMLDivElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const startModeRef = useRef(false);

  const S = useRef({
    visible: new Set<number>(),
    bin: null as PointsBin | null,
    labels: {} as Record<string, LabelInfo>,
    progress: {} as Record<number, number>,
    trips: [] as TripRec[],
    hideCollected: false,
    showTpLinks: false,
    selected: null as Selected | null,
    start: null as XY | null,
    meta: null as MapMeta | null,
  });

  const labels = labelsFile?.labels;
  const areaOf = useMemo(() => makeAreaLookup(anchors), [anchors]);
  const { speed, teleportSeconds, useTeleport, domainsAsWaypoints, hideCollected, scope, showTpLinks, perRegion, maxPoints } = settings;

  // ----- nạp dữ liệu tĩnh -----
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const [m, l, a, p] = await Promise.all([
          fetch(assetUrl("/map/meta.json"), { cache: "force-cache" }).then((r) => r.json() as Promise<MapMeta>),
          fetch(assetUrl("/map/labels.json"), { cache: "force-cache" }).then((r) => r.json() as Promise<LabelsFile>),
          fetch(assetUrl("/map/anchors.json"), { cache: "force-cache" }).then((r) => r.json() as Promise<Anchor[]>),
          loadPoints(),
        ]);
        if (dead) return;
        setMeta(m);
        setLabelsFile(l);
        setAnchors(a);
        setBin(p);
      } catch (e) {
        if (!dead) setLoadError((e as Error).message);
      }
    })();
    return () => {
      dead = true;
    };
  }, []);

  useEffect(() => {
    if (request) setProfileId(request.accountId);
  }, [request]);

  useEffect(() => {
    const refresh = () => {
      try {
        setProgress(getMapProgress(profileId));
      } catch (error) {
        flash(`Không đọc được tiến độ: ${(error as Error).message}`);
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === LOCAL_DATA_KEY || event.key === null) refresh();
    };
    refresh();
    lsSet(LS.account, profileId);
    window.addEventListener("storage", onStorage);
    window.addEventListener(LOCAL_CHANGE_EVENT, refresh);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(LOCAL_CHANGE_EVENT, refresh);
    };
  }, [profileId, flash]);

  useEffect(() => {
    if (profileId !== 0 && !accounts.some((account) => account.id === profileId)) setProfileId(0);
  }, [profileId, accounts]);

  useEffect(() => {
    try {
      localStorage.setItem(LS.trips, JSON.stringify(tripsByProfile));
    } catch {
      flash("Không thể lưu tuyến: bộ nhớ trình duyệt có thể đã đầy.");
    }
  }, [tripsByProfile, flash]);

  const plan = useMemo<AccountFarmPlan>(() => {
    const acc = accounts.find((a) => a.id === profileId);
    return acc ? acc.farmPlan : combined;
  }, [accounts, combined, profileId]);

  const targets = useMemo<Target[]>(() => {
    const out: Target[] = [];
    for (const l of plan.localSpecialties) {
      out.push({ key: `sp-${l.matId}`, kind: "specialty", name: l.matName, icon: l.matIcon, need: l.count, labelIds: l.mapLabelIds });
    }
    for (const b of plan.worldBosses) {
      out.push({ key: `bs-${b.matId}`, kind: "boss", name: b.bossName, icon: b.bossIcon, need: b.count, labelIds: b.mapLabelIds });
    }
    for (const e of plan.enemies) {
      out.push({ key: `en-${e.key}`, kind: "enemy", name: e.enemyName, icon: e.enemyIcon, need: e.totalCount, labelIds: e.mapLabelIds });
    }
    for (const d of [...plan.talentBooks, ...plan.weaponDomains]) {
      out.push({
        key: `dm-${d.key}`,
        kind: "domain",
        name: d.seriesName,
        icon: d.primaryIcon,
        need: d.totalCount,
        labelIds: [DOMAIN_LABEL_ID],
        open: !d.days.length || d.days.includes(todayKey),
      });
    }
    return out;
  }, [plan, todayKey]);

  // ----- lớp hiển thị mặc định: điểm dịch chuyển + mục tiêu (trừ quái) -----
  useEffect(() => {
    if (!labels || !bin || visibleReady) return;
    const preset = () => {
      const ids = new Set<number>([STATUE_LABEL_ID, WAYPOINT_LABEL_ID, NODKRAI_LABEL_ID, DOMAIN_LABEL_ID]);
      for (const t of targets) if (t.kind !== "enemy") t.labelIds.forEach((id) => ids.add(id));
      return new Set(Array.from(ids).filter((id) => labels[String(id)] && bin.byLabel.has(id)));
    };
    const saved = lsGet<number[] | null>(LS.visible, null);
    setVisible(saved && Array.isArray(saved) ? new Set(saved.filter((id) => bin.byLabel.has(id))) : preset());
    setVisibleReady(true);
  }, [labels, bin, targets, visibleReady]);

  useEffect(() => {
    if (visibleReady) lsSet(LS.visible, Array.from(visible));
  }, [visible, visibleReady]);
  useEffect(() => lsSet(LS.settings, settings), [settings]);

  const waypoints = useMemo<Waypoint[]>(() => {
    if (!bin) return [];
    const ids = [...WAYPOINT_LABEL_IDS, ...(domainsAsWaypoints ? [DOMAIN_LABEL_ID] : [])];
    const out: Waypoint[] = [];
    for (const lid of ids) {
      const arr = bin.byLabel.get(lid);
      if (!arr) continue;
      for (let i = 0; i < arr.n; i++) out.push({ id: arr.ids[i], x: arr.xs[i], y: arr.ys[i], labelId: lid });
    }
    return out;
  }, [bin, domainsAsWaypoints]);

  useEffect(() => {
    startModeRef.current = startMode;
    const c = mapRef.current?.getContainer();
    if (c) c.style.cursor = startMode ? "crosshair" : "";
  }, [startMode]);

  // ----- vẽ -----
  const getIcon = useCallback((labelId: number): HTMLImageElement | null => {
    let img = iconCache.current.get(labelId);
    if (!img) {
      img = new Image();
      img.decoding = "async";
      img.onload = () => scheduleDrawRef.current();
      img.src = labelIconUrl(labelId);
      iconCache.current.set(labelId, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  }, []);

  const drawRef = useRef<() => void>(() => {});
  const scheduleDrawRef = useRef<() => void>(() => {});
  scheduleDrawRef.current = () => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      drawRef.current();
    });
  };

  drawRef.current = () => {
    try {
      drawScene();
    } catch {
      /* giữ bản đồ hoạt động kể cả khi lớp vẽ lỗi */
    }
  };

  const drawScene = () => {
    const map = mapRef.current;
    const canvas = canvasRef.current;
    const st = S.current;
    if (!map || !canvas || !st.meta || !st.bin) return;
    const size = map.getSize();
    if (size.x <= 0 || size.y <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(size.x * dpr);
    const chh = Math.round(size.y * dpr);
    if (canvas.width !== cw || canvas.height !== chh) {
      canvas.width = cw;
      canvas.height = chh;
      canvas.style.width = `${size.x}px`;
      canvas.style.height = `${size.y}px`;
    }
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.x, size.y);

    const z = map.getZoom();
    const sc = Math.pow(2, z);
    const tl = map.getPixelBounds().getTopLeft();
    const [ox, oy] = st.meta.origin;
    const offX = ox * sc - tl.x;
    const offY = oy * sc - tl.y;
    const now = Date.now();
    const hits: Hit[] = [];
    const iconSize = Math.max(12, Math.min(34, 12 + (z + 4) * 4.6));
    const half = iconSize / 2;

    // khung nhìn theo toạ độ game (để loại nhãn nằm ngoài)
    const view = {
      x1: (0 - offX) / sc,
      y1: (0 - offY) / sc,
      x2: (size.x - offX) / sc,
      y2: (size.y - offY) / sc,
    };
    const pad = 40 / sc;
    view.x1 -= pad;
    view.y1 -= pad;
    view.x2 += pad;
    view.y2 += pad;

    // zoom càng xa thì gom điểm càng mạnh
    const clusterOn = z <= -1.6;
    const clusterCell = z <= -3 ? 4096 : z <= -2.25 ? 2048 : 1024;
    const shadowOn = st.visible.size <= 24;

    let drawnIcons = 0;
    let drawnClusters = 0;

    st.visible.forEach((lid) => {
      const arr = st.bin!.byLabel.get(lid);
      const label = st.labels[String(lid)];
      if (!arr || !label) return;
      const bb = st.bin!.bbox.get(lid);
      if (bb && (bb.x2 < view.x1 || bb.x1 > view.x2 || bb.y2 < view.y1 || bb.y1 > view.y2)) return;

      // lấy danh sách chỉ số điểm trong khung nhìn
      let idxs: number[] | null = null;
      if (arr.n > 240) {
        let grid = gridCache.current.get(lid);
        if (!grid) {
          grid = buildGrid(arr, 1024);
          gridCache.current.set(lid, grid);
        }
        idxs = [];
        const c0x = Math.floor(view.x1 / grid.cell);
        const c1x = Math.floor(view.x2 / grid.cell);
        const c0y = Math.floor(view.y1 / grid.cell);
        const c1y = Math.floor(view.y2 / grid.cell);
        for (let cy = c0y; cy <= c1y; cy++) {
          for (let cx = c0x; cx <= c1x; cx++) {
            const list = grid.map.get((cx + 4096) * 8192 + (cy + 4096));
            if (list) for (const i of list) idxs.push(i);
          }
        }
      }

      const count = idxs ? idxs.length : arr.n;
      if (count === 0) return;

      const img = getIcon(lid);
      const hue = (lid * 47) % 360;

      // ---- Gom cụm khi zoom xa ----
      if (clusterOn && count > 18) {
        const groups = new Map<number, { sx: number; sy: number; n: number; gx: number; gy: number; ids: number[] }>();
        const iterate = (fn: (i: number) => void) => {
          if (idxs) for (const i of idxs) fn(i);
          else for (let i = 0; i < arr.n; i++) fn(i);
        };
        iterate((i) => {
          const x = arr.xs[i];
          const y = arr.ys[i];
          const sx = x * sc + offX;
          const sy = y * sc + offY;
          if (sx < -30 || sy < -30 || sx > size.x + 30 || sy > size.y + 30) return;
          if (st.hideCollected && isCollectedNow(label, st.progress[arr.ids[i]], now)) return;
          const k = cellKey(x, y, clusterCell);
          let g = groups.get(k);
          if (!g) {
            g = { sx: 0, sy: 0, n: 0, gx: 0, gy: 0, ids: [] };
            groups.set(k, g);
          }
          g.sx += sx;
          g.sy += sy;
          g.gx += x;
          g.gy += y;
          g.n++;
          if (g.ids.length < 400) g.ids.push(arr.ids[i]);
        });
        for (const g of groups.values()) {
          const cx = g.sx / g.n;
          const cy = g.sy / g.n;
          const r = clamp(9 + Math.log2(g.n + 1) * 3.2, 10, 22);
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fillStyle = `hsla(${hue},80%,45%,0.92)`;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = "#fff";
          ctx.stroke();
          ctx.fillStyle = "#fff";
          ctx.font = "bold 10px system-ui,sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(g.n > 999 ? "999+" : String(g.n), cx, cy + 0.5);
          drawnClusters++;
          hits.push({ sx: cx, sy: cy, r: r + 3, pri: 3, zoomTo: { x: g.gx / g.n, y: g.gy / g.n }, zoom: z + 1.5 });
        }
        return;
      }

      // ---- Vẽ từng điểm ----
      if (shadowOn) {
        ctx.shadowColor = "rgba(0,0,0,0.45)";
        ctx.shadowBlur = 2.5;
      }
      const iterate = (fn: (i: number) => void) => {
        if (idxs) for (const i of idxs) fn(i);
        else for (let i = 0; i < arr.n; i++) fn(i);
      };
      iterate((i) => {
        const sx = arr.xs[i] * sc + offX;
        const sy = arr.ys[i] * sc + offY;
        if (sx < -24 || sy < -24 || sx > size.x + 24 || sy > size.y + 24) return;
        const pid = arr.ids[i];
        const col = isCollectedNow(label, st.progress[pid], now);
        if (col && st.hideCollected) return;
        ctx.globalAlpha = col ? 0.34 : 1;
        if (img) {
          ctx.drawImage(img, sx - half, sy - half, iconSize, iconSize);
          drawnIcons++;
        } else {
          ctx.fillStyle = `hsl(${hue},80%,50%)`;
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(3.5, half * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
        if (col) {
          ctx.shadowBlur = 0;
          ctx.globalAlpha = 1;
          ctx.fillStyle = "#16a34a";
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(sx + half * 0.6, sy - half * 0.6, Math.max(3.4, half * 0.34), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (shadowOn) ctx.shadowBlur = 2.5;
        }
        if (hits.length < 6000)
          hits.push({ sx, sy, r: Math.max(9, half), pri: 1, sel: { labelId: lid, pointId: pid, x: arr.xs[i], y: arr.ys[i] } });
      });
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    });

    // ----- tuyến -----
    const drawTrip = (t: TripRec) => {
      const legs = t.trip.legs;
      // nét trắng lót + nét màu
      for (let pass = 0; pass < 2; pass++) {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const leg of legs) {
          const ax = leg.from.x * sc + offX;
          const ay = leg.from.y * sc + offY;
          const bx = leg.to.x * sc + offX;
          const by = leg.to.y * sc + offY;
          if (leg.mode === "walk" || !leg.waypoint) {
            if (ax === bx && ay === by) continue;
            ctx.setLineDash([]);
            ctx.strokeStyle = pass === 0 ? "rgba(255,255,255,0.92)" : t.color;
            ctx.lineWidth = pass === 0 ? 5 : 2.6;
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
          } else {
            const wx = leg.waypoint.x * sc + offX;
            const wy = leg.waypoint.y * sc + offY;
            if (pass === 1 && st.showTpLinks && !(ax === wx && ay === wy)) {
              ctx.setLineDash([6, 6]);
              ctx.globalAlpha = 0.6;
              ctx.strokeStyle = t.color;
              ctx.lineWidth = 1.8;
              ctx.beginPath();
              ctx.moveTo(ax, ay);
              ctx.lineTo(wx, wy);
              ctx.stroke();
              ctx.globalAlpha = 1;
              ctx.setLineDash([]);
            }
            ctx.setLineDash([]);
            ctx.strokeStyle = pass === 0 ? "rgba(255,255,255,0.92)" : t.color;
            ctx.lineWidth = pass === 0 ? 5 : 2.6;
            ctx.beginPath();
            ctx.moveTo(wx, wy);
            ctx.lineTo(bx, by);
            ctx.stroke();
          }
        }
      }
      ctx.setLineDash([]);

      // điểm dừng đánh số (chỉ vẽ khi zoom đủ gần để không rối)
      const radius = z < -2.25 ? 0 : z < -1 ? 6 : 9;
      if (radius > 0) {
        let nextFound = false;
        t.trip.stops.forEach((s, idx) => {
          const sx = s.x * sc + offX;
          const sy = s.y * sc + offY;
          if (sx < -20 || sy < -20 || sx > size.x + 20 || sy > size.y + 20) return;
          const label = st.labels[String(s.labelId)];
          const done = label ? isCollectedNow(label, st.progress[s.id], now) : false;
          const isNext = !done && !nextFound;
          if (isNext) nextFound = true;
          if (isNext) {
            ctx.strokeStyle = t.color;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(sx, sy, radius + 5, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.fillStyle = done ? "#94a3b8" : t.color;
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(sx, sy, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (radius >= 9) {
            ctx.fillStyle = "#fff";
            ctx.font = "bold 10px system-ui,sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(String(idx + 1), sx, sy + 0.5);
          }
          hits.push({
            sx,
            sy,
            r: radius + 3,
            pri: 2,
            sel: { labelId: s.labelId, pointId: s.id, x: s.x, y: s.y, tripId: t.id, stopIndex: idx },
          });
        });
      }

      // nhãn vùng của từng cụm (giúp biết tuyến nào ở đâu, tránh nhầm tuyến chồng nhau)
      if (z <= -0.5) {
        ctx.font = "bold 11px system-ui,sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const c of t.trip.clusters) {
          const sx = c.cx * sc + offX;
          const sy = c.cy * sc + offY;
          if (sx < -60 || sy < -20 || sx > size.x + 60 || sy > size.y + 20) continue;
          const txt = `${c.index + 1}. ${c.result.stops.length} điểm`;
          const w = ctx.measureText(txt).width + 10;
          ctx.fillStyle = "rgba(255,255,255,0.9)";
          ctx.strokeStyle = t.color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          if (typeof ctx.roundRect === "function") ctx.roundRect(sx - w / 2, sy - 26, w, 16, 8);
          else ctx.rect(sx - w / 2, sy - 26, w, 16);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#0f172a";
          ctx.fillText(txt, sx, sy - 18);
        }
      }
    };
    for (const t of st.trips) if (t.visible) drawTrip(t);

    // ----- điểm bắt đầu -----
    if (st.start) {
      const sx = st.start.x * sc + offX;
      const sy = st.start.y * sc + offY;
      ctx.fillStyle = "#dc2626";
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - 8, sy - 20);
      ctx.arc(sx, sy - 24, 9, Math.PI * 0.85, Math.PI * 0.15, false);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = "bold 10px system-ui,sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("S", sx, sy - 24);
    }

    // ----- vòng chọn -----
    if (st.selected) {
      const sx = st.selected.x * sc + offX;
      const sy = st.selected.y * sc + offY;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sx, sy, half + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#0ea5e9";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, half + 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    hitsRef.current = hits;
    if (statRef.current) statRef.current.textContent = `${fmt(drawnIcons)} điểm · ${drawnClusters} cụm`;
  };

  const statRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    S.current = { visible, bin, labels: labels ?? {}, progress, trips, hideCollected, showTpLinks, selected, start, meta };
    scheduleDrawRef.current();
  });

  // ----- Leaflet -----
  const toLatLng = useCallback(
    (x: number, y: number): [number, number] => {
      const [ox, oy] = meta?.origin ?? [0, 0];
      return [-(y + oy), x + ox];
    },
    [meta],
  );

  const findHit = (cx: number, cy: number, extra = 4): Hit | null => {
    let best: Hit | null = null;
    let bd = Infinity;
    for (const h of hitsRef.current) {
      const d = Math.hypot(h.sx - cx, h.sy - cy);
      if (d <= h.r + extra) {
        const score = d - h.pri * 8;
        if (score < bd) {
          bd = score;
          best = h;
        }
      }
    }
    return best;
  };

  useEffect(() => {
    if (!meta || !containerRef.current || mapRef.current) return;
    let cancelled = false;
    let cleanup = () => {};
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current) return;
      const [px, py] = meta.padding;
      const [cw, chh] = meta.originalSize;
      const content = L.latLngBounds([-(py + chh), px], [-py, px + cw]);
      const map = L.map(containerRef.current, {
        crs: L.CRS.Simple,
        minZoom: -4.5,
        maxZoom: 1.5,
        zoomSnap: 0.25,
        zoomDelta: 0.5,
        wheelPxPerZoomLevel: 110,
        zoomAnimation: false,
        fadeAnimation: false,
        markerZoomAnimation: false,
        attributionControl: false,
        zoomControl: false,
        maxBounds: content.pad(0.12),
        maxBoundsViscosity: 0.9,
        preferCanvas: true,
      });
      L.control.zoom({ position: "bottomright", zoomInTitle: "Phóng to", zoomOutTitle: "Thu nhỏ" }).addTo(map);
      // Prepackaged tiles are static files, so the map works without an API or database.
      L.tileLayer(assetUrl(`/map/tiles/${meta.mapVersion}/{z}/{x}_{y}.webp`), {
        tileSize: 256,
        minNativeZoom: meta.minZoom,
        maxNativeZoom: meta.maxZoom,
        minZoom: -4.5,
        maxZoom: 1.5,
        noWrap: true,
        bounds: content,
        errorTileUrl: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
        keepBuffer: 2,
        updateWhenIdle: false,
        updateWhenZooming: false,
      }).addTo(map);

      const saved = lsGet<{ lat: number; lng: number; zoom: number } | null>(LS.view, null);
      if (saved) map.setView([saved.lat, saved.lng], saved.zoom, { animate: false });
      else map.fitBounds(content, { animate: false });

      const canvas = document.createElement("canvas");
      canvas.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;z-index:450";
      containerRef.current.appendChild(canvas);
      canvasRef.current = canvas;
      mapRef.current = map;

      const redraw = () => scheduleDrawRef.current();
      map.on("move zoom viewreset resize", redraw);
      let saveTimer: number | undefined;
      map.on("moveend zoomend", () => {
        window.clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => {
          const c = map.getCenter();
          lsSet(LS.view, { lat: c.lat, lng: c.lng, zoom: map.getZoom() });
        }, 400);
      });

      map.on("click", (e: LeafletMouseEvent) => {
        if (startModeRef.current) {
          const [ox2, oy2] = meta.origin;
          setStart({ x: Math.round(e.latlng.lng - ox2), y: Math.round(-e.latlng.lat - oy2) });
          setStartMode(false);
          return;
        }
        const hit = findHit(e.containerPoint.x, e.containerPoint.y);
        if (hit && "zoomTo" in hit) {
          map.setView(toLatLngRef.current(hit.zoomTo.x, hit.zoomTo.y), hit.zoom, { animate: false });
          return;
        }
        setSelected(hit && "sel" in hit ? hit.sel : null);
      });
      map.on("contextmenu", (e: LeafletMouseEvent) => {
        const [ox2, oy2] = meta.origin;
        setStart({ x: Math.round(e.latlng.lng - ox2), y: Math.round(-e.latlng.lat - oy2) });
        flash("Đã đặt điểm bắt đầu");
      });
      map.on("mousemove", (e: LeafletMouseEvent) => {
        const [ox2, oy2] = meta.origin;
        if (coordRef.current)
          coordRef.current.textContent = `X ${Math.round(e.latlng.lng - ox2)}  ·  Y ${Math.round(-e.latlng.lat - oy2)}  ·  ${map.getZoom().toFixed(2)}`;
        const tip = tipRef.current;
        if (!tip) return;
        const hit = findHit(e.containerPoint.x, e.containerPoint.y, 2);
        if (hit) {
          if ("zoomTo" in hit) tip.textContent = "Bấm để phóng to cụm này";
          else {
            const lb = S.current.labels[String(hit.sel.labelId)];
            tip.textContent = hit.sel.stopIndex !== undefined ? `#${hit.sel.stopIndex + 1} · ${lb?.n ?? ""}` : (lb?.n ?? "");
          }
          tip.style.display = "block";
          tip.style.left = `${e.containerPoint.x + 14}px`;
          tip.style.top = `${e.containerPoint.y + 10}px`;
          map.getContainer().style.cursor = "pointer";
        } else {
          tip.style.display = "none";
          map.getContainer().style.cursor = startModeRef.current ? "crosshair" : "";
        }
      });
      map.on("mouseout", () => {
        if (tipRef.current) tipRef.current.style.display = "none";
      });

      const ro = new ResizeObserver(() => {
        map.invalidateSize();
        scheduleDrawRef.current();
      });
      ro.observe(containerRef.current);

      setMapReady(true);
      scheduleDrawRef.current();
      cleanup = () => {
        ro.disconnect();
        map.remove();
        mapRef.current = null;
        canvasRef.current = null;
      };
    })();
    return () => {
      cancelled = true;
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta]);

  const toLatLngRef = useRef(toLatLng);
  toLatLngRef.current = toLatLng;

  // ----- hành động -----
  const focusGame = useCallback(
    (x: number, y: number, minZoom = -1) => {
      const map = mapRef.current;
      if (!map) return;
      map.setView(toLatLng(x, y), Math.max(map.getZoom(), minZoom), { animate: false });
    },
    [toLatLng],
  );

  const fitBox = useCallback((x1: number, y1: number, x2: number, y2: number) => {
    const map = mapRef.current;
    if (!map) return;
    map.fitBounds(
      [
        toLatLngRef.current(x1, y1),
        toLatLngRef.current(x2, y2),
      ],
      { padding: [60, 60], maxZoom: 0.5, animate: false },
    );
  }, []);

  const setCollected = useCallback(
    async (pointIds: number[], collected: boolean) => {
      if (pointIds.length === 0) return;
      try {
        setProgress(setMapProgress(profileId, pointIds, collected));
      } catch (error) {
        flash(`Không lưu được tiến độ: ${(error as Error).message}`);
      }
    },
    [profileId, flash],
  );

  const toggleLabels = useCallback((ids: number[], on?: boolean) => {
    setVisible((prev) => {
      const next = new Set(prev);
      const want = on ?? !ids.every((id) => next.has(id));
      for (const id of ids) {
        if (want) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  const viewBox = useCallback(() => {
    const map = mapRef.current;
    if (!map || !meta) return null;
    const b = map.getBounds();
    const [ox, oy] = meta.origin;
    return { x1: b.getWest() - ox, x2: b.getEast() - ox, y1: -b.getNorth() - oy, y2: -b.getSouth() - oy };
  }, [meta]);

  /** Lấy điểm còn cần thu của các nhãn, trong phạm vi đã chọn */
  const collectPoints = useCallback(
    (labelIds: number[], bestPerLabel: boolean): RoutePoint[] => {
      if (!bin || !labels) return [];
      const now = Date.now();
      let inScope: (x: number, y: number) => boolean = () => true;
      if (scope !== "all") {
        const b = viewBox();
        if (b) inScope = (x, y) => x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2;
      }
      const out: RoutePoint[] = [];
      const perLabel: RoutePoint[][] = [];
      for (const lid of labelIds) {
        const arr = bin.byLabel.get(lid);
        const label = labels[String(lid)];
        if (!arr || !label) continue;
        const one: RoutePoint[] = [];
        for (let i = 0; i < arr.n; i++) {
          const x = arr.xs[i];
          const y = arr.ys[i];
          if (!inScope(x, y)) continue;
          if (isCollectedNow(label, progress[arr.ids[i]], now)) continue;
          one.push({ id: arr.ids[i], x, y, labelId: lid });
        }
        perLabel.push(one);
        out.push(...one);
      }
      let picked = bestPerLabel ? perLabel.map((g) => g[0]).filter(Boolean) : out;
      // giữ các điểm gần phạm vi nhất nếu vượt giới hạn
      if (picked.length > maxPoints) {
        const b = viewBox();
        const c: XY = start ?? (b ? { x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 } : picked[0]);
        picked = picked
          .map((p) => ({ p, d: (p.x - c.x) ** 2 + (p.y - c.y) ** 2 }))
          .sort((a, b2) => a.d - b2.d)
          .slice(0, maxPoints)
          .map((o) => o.p);
      }
      return picked;
    },
    [bin, labels, scope, viewBox, anchors, progress, maxPoints, start],
  );

  const addTrip = useCallback(
    (labelIds: number[], bestPerLabel: boolean, kindLabel: string, continueFrom?: XY | null) => {
      const ids = Array.from(new Set(labelIds)).filter((id) => labels?.[String(id)] && bin?.byLabel.has(id));
      if (ids.length === 0) {
        flash("Mục tiêu này chưa có vị trí trên bản đồ");
        return;
      }
      const pts = collectPoints(ids, bestPerLabel);
      if (pts.length === 0) {
        flash("Không còn điểm nào trong phạm vi này. Đổi phạm vi hoặc bỏ bớt điểm đã thu.");
        return;
      }
      const trip = planTrip(pts, waypoints, { speed, teleportSeconds, useTeleport, start: continueFrom ?? start }, perRegion);
      if (trip.stops.length === 0) return;
      const regionOf = (x: number, y: number) => areaOf(x, y).split(" › ").pop() ?? "";
      const regions = Array.from(new Set(trip.clusters.map((c) => regionOf(c.cx, c.cy)).filter(Boolean))).slice(0, 2);
      const rec: TripRec = {
        id: `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e3)}`,
        name: `${kindLabel}${regions.length ? ` · ${regions.join(", ")}` : ""} (${trip.stops.length} điểm)`,
        color: ROUTE_COLORS[trips.length % ROUTE_COLORS.length],
        visible: true,
        labelIds: ids,
        trip,
        createdAt: Date.now(),
      };
      setTrips((prev) => [...prev.slice(-9), rec]);
      setTab("routes");
      setVisible((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.add(id));
        return next;
      });
      const xs = trip.stops.map((s) => s.x);
      const ys = trip.stops.map((s) => s.y);
      fitBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
      flash(`${rec.name} · ${trip.clusters.length} vùng · ~${formatDuration(trip.totalSeconds)}`);
    },
    [labels, bin, collectPoints, waypoints, speed, teleportSeconds, useTeleport, start, perRegion, areaOf, trips.length, flash, fitBox],
  );

  const extendTrip = useCallback(
    (rec: TripRec) => {
      const last = rec.trip.stops[rec.trip.stops.length - 1];
      const kindLabel = rec.name.split(" ·")[0];
      addTrip(rec.labelIds, false, `${kindLabel} (nối)`, last ? { x: last.x, y: last.y } : null);
    },
    [addTrip],
  );

  const removeTrip = useCallback((id: string) => setTrips((prev) => prev.filter((t) => t.id !== id)), []);

  // ============================== Render ==============================

  if (loadError) {
    return <div className="rounded border border-rose-200 bg-white p-4 text-sm text-rose-700">Không tải được dữ liệu bản đồ: {loadError}</div>;
  }

  const regionAnchors = anchors.filter((a) => a.d === 0);
  const selLabel = selected ? labels?.[String(selected.labelId)] : undefined;

  return (
    <div className="grid h-[calc(100vh-92px)] min-h-[560px] gap-2 lg:grid-cols-[340px_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col overflow-hidden rounded border border-slate-200 bg-white">
        <div className="space-y-1.5 border-b border-slate-200 p-2">
          <div className="flex items-center gap-1.5">
            <select
              value={profileId}
              onChange={(e) => setProfileId(Number(e.target.value))}
              className="min-w-0 flex-1 rounded border border-slate-300 px-1.5 py-1 text-xs"
              title="Hồ sơ thu thập"
            >
              <option value={0}>Chung (tất cả acc)</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
            <select
              defaultValue=""
              onChange={(e) => {
                const a = anchors.find((x) => x.id === Number(e.target.value));
                if (a) fitBox(a.x1, a.y1, a.x2, a.y2);
                e.target.value = "";
              }}
              className="w-28 shrink-0 rounded border border-slate-300 px-1 py-1 text-xs"
              title="Đi tới vùng"
            >
              <option value="">Tới vùng…</option>
              {regionAnchors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-1">
            {(
              [
                ["targets", "Cần farm"],
                ["routes", `Tuyến (${trips.length})`],
                ["layers", "Điểm"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`flex-1 rounded border px-2 py-1 text-xs font-medium ${
                  tab === k ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {!labels || !bin ? (
            <p className="p-3 text-xs text-slate-500">Đang nạp bản đồ…</p>
          ) : tab === "targets" ? (
            <TargetsPanel
              targets={targets}
              labels={labels}
              bin={bin}
              progress={progress}
              visible={visible}
              toggleLabels={toggleLabels}
              openKind={openKind}
              setOpenKind={setOpenKind}
              onTrip={addTrip}
              onZoom={(ids) => {
                const xs: number[] = [];
                const ys: number[] = [];
                for (const id of ids) {
                  const arr = bin.byLabel.get(id);
                  if (!arr) continue;
                  for (let i = 0; i < arr.n; i++) {
                    xs.push(arr.xs[i]);
                    ys.push(arr.ys[i]);
                  }
                }
                if (xs.length) fitBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
              }}
              onPreset={() => {
                const ids = new Set<number>([STATUE_LABEL_ID, WAYPOINT_LABEL_ID, NODKRAI_LABEL_ID, DOMAIN_LABEL_ID]);
                targets.forEach((t) => {
                  if (t.kind !== "enemy") t.labelIds.forEach((id) => ids.add(id));
                });
                setVisible(new Set(Array.from(ids).filter((id) => bin.byLabel.has(id))));
              }}
            />
          ) : tab === "layers" ? (
            <LayersPanel
              file={labelsFile!}
              bin={bin}
              progress={progress}
              visible={visible}
              setVisible={setVisible}
              toggleLabels={toggleLabels}
              search={search}
              setSearch={setSearch}
            />
          ) : (
            <RoutesPanel
              trips={trips}
              setTrips={setTrips}
              labels={labels}
              progress={progress}
              settings={settings}
              setSettings={setSettings}
              start={start}
              setStart={setStart}
              startMode={startMode}
              setStartMode={setStartMode}
              regionAnchors={regionAnchors}
              targets={targets}
              visible={visible}
              areaOf={areaOf}
              onTrip={addTrip}
              onExtend={extendTrip}
              onRemove={removeTrip}
              onFit={(t) => {
                const xs = t.trip.stops.map((s) => s.x);
                const ys = t.trip.stops.map((s) => s.y);
                fitBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
              }}
              onFocus={(x, y) => focusGame(x, y, -0.5)}
              onSelect={setSelected}
              setCollected={setCollected}
              onReset={async () => {
                if (!confirm("Xóa toàn bộ tiến độ thu thập của hồ sơ này?")) return;
                try {
                  resetMapProgress(profileId);
                  setProgress({});
                  flash("Đã reset tiến độ");
                } catch {
                  flash("Lỗi reset");
                }
              }}
            />
          )}
        </div>
      </aside>

      <div className="relative min-h-[420px] overflow-hidden rounded border border-slate-300" style={{ background: "#0e141c" }}>
        <div ref={containerRef} className="absolute inset-0 isolate" style={{ background: "#0e141c" }} />

        <div className="absolute left-2 top-2 z-10 flex flex-wrap items-center gap-1">
          <Chip
            on={visible.has(WAYPOINT_LABEL_ID)}
            onClick={() => toggleLabels([WAYPOINT_LABEL_ID, NODKRAI_LABEL_ID, STATUE_LABEL_ID], !visible.has(WAYPOINT_LABEL_ID))}
            iconId={WAYPOINT_LABEL_ID}
            text="Dịch chuyển"
          />
          <Chip on={visible.has(DOMAIN_LABEL_ID)} onClick={() => toggleLabels([DOMAIN_LABEL_ID])} iconId={DOMAIN_LABEL_ID} text="Bí cảnh" />
          <Chip on={hideCollected} onClick={() => setSettings((s) => ({ ...s, hideCollected: !s.hideCollected }))} text="Ẩn đã thu" />
          <Chip
            on={startMode}
            onClick={() => setStartMode((v) => !v)}
            text={startMode ? "Bấm lên map…" : "Điểm bắt đầu"}
            danger={startMode}
          />
          {start && <Chip on={false} onClick={() => setStart(null)} text="Xóa S" />}
        </div>

        <div ref={coordRef} className="pointer-events-none absolute bottom-2 left-2 z-10 rounded bg-slate-900/80 px-2 py-1 font-mono text-[11px] text-slate-100">
          X — · Y —
        </div>
        <div className="pointer-events-none absolute bottom-2 right-12 z-10 rounded bg-slate-900/70 px-2 py-1 text-[11px] text-slate-200">
          <span ref={statRef}>—</span>
        </div>
        <div ref={tipRef} className="pointer-events-none absolute z-20 hidden rounded bg-slate-900/90 px-2 py-0.5 text-[11px] font-medium text-white" />

        {!mapReady && <div className="absolute inset-0 z-10 grid place-items-center text-sm text-slate-300">Đang khởi tạo bản đồ…</div>}

        {selected && selLabel && (
          <SelectedCard
            sel={selected}
            label={selLabel}
            groupName={labelsFile?.groups.find((g) => g.id === selLabel.p)?.name ?? ""}
            area={areaOf(selected.x, selected.y)}
            collectedAt={progress[selected.pointId]}
            profileName={profileId === 0 ? "Chung" : (accounts.find((a) => a.id === profileId)?.label ?? "")}
            onClose={() => setSelected(null)}
            onToggle={(c) => setCollected([selected.pointId], c)}
            onStart={() => {
              setStart({ x: selected.x, y: selected.y });
              flash("Đã đặt làm điểm bắt đầu");
            }}
            onCopy={async () => {
              try {
                await navigator.clipboard.writeText(`${selected.x}, ${selected.y}`);
                flash("Đã copy toạ độ");
              } catch {
                flash("Không copy được");
              }
            }}
          />
        )}
      </div>
    </div>
  );
}

// ============================== Component phụ ==============================

function Chip({ on, onClick, iconId, text, danger }: { on: boolean; onClick: () => void; iconId?: number; text: string; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium shadow-sm ${
        on
          ? danger
            ? "border-rose-600 bg-rose-600 text-white"
            : "border-sky-600 bg-sky-600 text-white"
          : "border-slate-300 bg-white/95 text-slate-700 hover:bg-white"
      }`}
    >
      {iconId !== undefined && (
        <span className={on ? "rounded-full bg-white/90 p-px" : ""}>
          <Icon id={iconId} size={15} />
        </span>
      )}
      {text}
    </button>
  );
}

function Icon({ id, size = 20 }: { id: number; size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={labelIconUrl(id)} alt="" width={size} height={size} loading="lazy" decoding="async" className="shrink-0 object-contain" style={{ width: size, height: size }} />
  );
}

function ItemImg({ src, size = 26 }: { src: string; size?: number }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return <div style={{ width: size, height: size }} className="shrink-0 rounded border border-slate-200 bg-slate-100" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" onError={() => setBad(true)} loading="lazy" decoding="async" style={{ width: size, height: size }} className="shrink-0 rounded border border-slate-200 bg-slate-100 object-contain" />
  );
}

function SelectedCard({
  sel,
  label,
  groupName,
  area,
  collectedAt,
  profileName,
  onClose,
  onToggle,
  onStart,
  onCopy,
}: {
  sel: Selected;
  label: LabelInfo;
  groupName: string;
  area: string;
  collectedAt: number | undefined;
  profileName: string;
  onClose: () => void;
  onToggle: (collected: boolean) => void;
  onStart: () => void;
  onCopy: () => void;
}) {
  const now = Date.now();
  const collected = isCollectedNow(label, collectedAt, now);
  const trackable = label.p !== 1;
  return (
    <div className="absolute bottom-10 left-2 z-20 w-72 rounded border border-slate-300 bg-white p-2.5 text-xs shadow-lg">
      <div className="flex items-start gap-2">
        <Icon id={label.id} size={32} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-slate-900">{label.n}</p>
          <p className="truncate text-[11px] text-slate-500">{groupName}</p>
        </div>
        <button onClick={onClose} className="px-1 text-slate-400 hover:text-slate-900">
          ×
        </button>
      </div>
      <div className="mt-2 space-y-0.5 text-[11px] text-slate-600">
        <p>
          Toạ độ: <span className="font-mono text-slate-900">{sel.x}, {sel.y}</span>
        </p>
        {area && (
          <p>
            Khu vực: <span className="text-slate-900">{area}</span>
          </p>
        )}
        {sel.stopIndex !== undefined && (
          <p>
            Điểm dừng thứ <b>{sel.stopIndex + 1}</b> trong tuyến
          </p>
        )}
        {trackable && (
          <p>
            {profileName}:{" "}
            {collectedAt && collected ? (
              <b className="text-emerald-700">đã thu · {respawnInText(label, collectedAt, now)}</b>
            ) : collectedAt ? (
              <b className="text-sky-700">đã hồi</b>
            ) : (
              <b className="text-slate-800">chưa thu</b>
            )}
          </p>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {trackable && (
          <button
            onClick={() => onToggle(!collected)}
            className={`rounded px-2 py-1 font-medium ${collected ? "border border-slate-300 bg-white text-slate-700" : "bg-emerald-600 text-white"}`}
          >
            {collected ? "Bỏ đánh dấu" : "Đã thu"}
          </button>
        )}
        <button onClick={onStart} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">
          Làm điểm bắt đầu
        </button>
        <button onClick={onCopy} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">
          Copy toạ độ
        </button>
      </div>
    </div>
  );
}

// ---------- Cần farm ----------

function TargetsPanel({
  targets,
  labels,
  bin,
  progress,
  visible,
  toggleLabels,
  openKind,
  setOpenKind,
  onTrip,
  onZoom,
  onPreset,
}: {
  targets: Target[];
  labels: Record<string, LabelInfo>;
  bin: PointsBin;
  progress: Record<number, number>;
  visible: Set<number>;
  toggleLabels: (ids: number[], on?: boolean) => void;
  openKind: Set<Target["kind"]>;
  setOpenKind: React.Dispatch<React.SetStateAction<Set<Target["kind"]>>>;
  onTrip: (labelIds: number[], bestPerLabel: boolean, kindLabel: string) => void;
  onZoom: (ids: number[]) => void;
  onPreset: () => void;
}) {
  const now = Date.now();
  const stat = (ids: number[]) => {
    let total = 0;
    let left = 0;
    for (const id of ids) {
      const arr = bin.byLabel.get(id);
      const label = labels[String(id)];
      if (!arr || !label) continue;
      total += arr.n;
      for (let i = 0; i < arr.n; i++) if (!isCollectedNow(label, progress[arr.ids[i]], now)) left++;
    }
    return { total, left };
  };

  const kinds: Target["kind"][] = ["specialty", "boss", "enemy", "domain"];
  const union = (kind: Target["kind"]) => Array.from(new Set(targets.filter((t) => t.kind === kind).flatMap((t) => t.labelIds)));

  if (targets.length === 0) {
    return <p className="p-3 text-xs text-slate-500">Hồ sơ này chưa có mục tiêu farm. Bạn vẫn xem được mọi điểm ở tab “Điểm”.</p>;
  }

  return (
    <div className="p-2">
      <button onClick={onPreset} className="mb-2 w-full rounded border border-slate-300 px-2 py-1 text-[11px] font-medium hover:bg-slate-50">
        Hiện đúng mục tiêu của hồ sơ
      </button>
      {kinds.map((kind) => {
        const rows = targets.filter((t) => t.kind === kind);
        if (rows.length === 0) return null;
        const ids = union(kind);
        const isOpen = openKind.has(kind);
        const onCount = ids.filter((id) => visible.has(id)).length;
        return (
          <div key={kind} className="mb-1.5 rounded border border-slate-200">
            <div className="flex items-center gap-1 bg-slate-50 px-1.5 py-1">
              <input
                type="checkbox"
                checked={onCount === ids.length && ids.length > 0}
                ref={(el) => {
                  if (el) el.indeterminate = onCount > 0 && onCount < ids.length;
                }}
                onChange={() => toggleLabels(ids, onCount !== ids.length)}
                className="h-3.5 w-3.5"
                title="Hiện/ẩn cả nhóm"
              />
              <button
                onClick={() => setOpenKind((p) => (p.has(kind) ? new Set(Array.from(p).filter((x) => x !== kind)) : new Set([...p, kind])))}
                className="flex flex-1 items-center justify-between text-left text-[11px] font-bold uppercase tracking-wide text-slate-700"
              >
                <span>
                  {KIND_TITLE[kind]} <span className="ml-0.5 rounded bg-slate-200 px-1 text-[10px] normal-case">{rows.length}</span>
                </span>
                <span className="text-[10px] font-normal normal-case text-slate-500">{isOpen ? "▾" : "▸"}</span>
              </button>
              {kind !== "domain" && ids.length > 0 && (
                <button
                  onClick={() => onTrip(ids, kind === "boss", KIND_TITLE[kind])}
                  className="rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-sky-700"
                  title="Dựng tuyến cho cả nhóm"
                >
                  Tuyến
                </button>
              )}
            </div>
            {isOpen && (
              <div className="divide-y divide-slate-100">
                {rows.map((t) => {
                  const s = stat(t.labelIds);
                  const onMap = s.total > 0;
                  const on = t.labelIds.length > 0 && t.labelIds.every((id) => visible.has(id));
                  return (
                    <div key={t.key} className="flex items-center gap-1.5 px-1.5 py-1">
                      <input type="checkbox" checked={on} disabled={!onMap} onChange={() => toggleLabels(t.labelIds)} className="h-3.5 w-3.5 shrink-0" />
                      <ItemImg src={t.icon} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-semibold text-slate-900" title={t.name}>
                          {t.name} <span className="font-normal text-slate-500">×{fmt(t.need)}</span>
                          {t.open && <b className="ml-1 text-emerald-700">mở hôm nay</b>}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {onMap ? (kind === "domain" ? `${s.total} bí cảnh` : `còn ${fmt(s.left)}/${fmt(s.total)} điểm`) : "chưa có vị trí"}
                        </p>
                      </div>
                      {onMap && (
                        <span className="flex shrink-0 gap-1">
                          <button onClick={() => onZoom(t.labelIds)} className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] hover:bg-slate-50" title="Xem trên bản đồ">
                            👁
                          </button>
                          {kind !== "domain" && (
                            <button
                              onClick={() => onTrip(t.labelIds, kind === "boss", t.name)}
                              className="rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-sky-700"
                              title="Dựng tuyến"
                            >
                              ⤳
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      <p className="text-[10px] text-slate-400">Quái rất nhiều điểm nên mặc định ẩn. Boss tuần không có trên bản đồ.</p>
    </div>
  );
}

// ---------- Điểm ----------

function LayersPanel({
  file,
  bin,
  progress,
  visible,
  setVisible,
  toggleLabels,
  search,
  setSearch,
}: {
  file: LabelsFile;
  bin: PointsBin;
  progress: Record<number, number>;
  visible: Set<number>;
  setVisible: (s: Set<number>) => void;
  toggleLabels: (ids: number[], on?: boolean) => void;
  search: string;
  setSearch: (s: string) => void;
}) {
  const [open, setOpen] = useState<Set<number>>(new Set([10]));
  const q = search.trim().toLowerCase();
  const done = useMemo(() => {
    const out: Record<number, number> = {};
    for (const id of Object.keys(progress)) {
      const pid = Number(id);
      out[pid] = 1;
    }
    return out;
  }, [progress]);

  const presets: Array<[string, number[]]> = [
    ["Dịch chuyển", [WAYPOINT_LABEL_ID, NODKRAI_LABEL_ID, STATUE_LABEL_ID]],
    ["Bí cảnh", [DOMAIN_LABEL_ID]],
  ];

  return (
    <div className="p-2">
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Tìm điểm (Thanh Tâm, Slime, rương…)"
        className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
      />
      <div className="mt-1.5 flex flex-wrap gap-1">
        {presets.map(([name, ids]) => (
          <button key={name} onClick={() => toggleLabels(ids)} className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] hover:bg-slate-50">
            {name}
          </button>
        ))}
        <button onClick={() => setVisible(new Set())} className="rounded border border-rose-200 px-1.5 py-0.5 text-[10px] text-rose-700 hover:bg-rose-50">
          Bỏ tất cả
        </button>
      </div>

      <div className="mt-2 space-y-1">
        {file.groups.map((g) => {
          const kids = g.children.filter((id) => !q || file.labels[String(id)]?.n.toLowerCase().includes(q) || g.name.toLowerCase().includes(q));
          if (kids.length === 0) return null;
          const onCount = kids.filter((id) => visible.has(id)).length;
          const expanded = q ? true : open.has(g.id);
          return (
            <div key={g.id} className="rounded border border-slate-200">
              <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1">
                <input
                  type="checkbox"
                  checked={onCount === kids.length}
                  ref={(el) => {
                    if (el) el.indeterminate = onCount > 0 && onCount < kids.length;
                  }}
                  onChange={() => toggleLabels(kids, onCount !== kids.length)}
                  className="h-3.5 w-3.5"
                />
                <button
                  onClick={() =>
                    setOpen((prev) => {
                      const n = new Set(prev);
                      if (n.has(g.id)) n.delete(g.id);
                      else n.add(g.id);
                      return n;
                    })
                  }
                  className="flex flex-1 items-center justify-between text-left text-xs font-semibold text-slate-800"
                >
                  <span>{g.name}</span>
                  <span className="text-[10px] font-normal text-slate-500">
                    {onCount}/{kids.length} {expanded ? "▾" : "▸"}
                  </span>
                </button>
              </div>
              {expanded && (
                <div className="divide-y divide-slate-100">
                  {kids.map((id) => {
                    const l = file.labels[String(id)];
                    const arr = bin.byLabel.get(id);
                    const total = arr?.n ?? l.c;
                    let collected = 0;
                    if (arr) for (let i = 0; i < arr.n; i++) if (done[arr.ids[i]]) collected++;
                    return (
                      <label key={id} className="flex cursor-pointer items-center gap-1.5 px-2 py-1 text-xs hover:bg-slate-50">
                        <input type="checkbox" checked={visible.has(id)} onChange={() => toggleLabels([id])} className="h-3.5 w-3.5 shrink-0" />
                        <Icon id={id} size={20} />
                        <span className="min-w-0 flex-1 truncate" title={l.n}>
                          {l.n}
                        </span>
                        <span className="shrink-0 text-[10px] text-slate-500">
                          {collected ? `${collected}/` : ""}
                          {total}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Tuyến ----------

function RoutesPanel({
  trips,
  setTrips,
  labels,
  progress,
  settings,
  setSettings,
  start,
  setStart,
  startMode,
  setStartMode,
  regionAnchors,
  targets,
  visible,
  areaOf,
  onTrip,
  onExtend,
  onRemove,
  onFit,
  onFocus,
  onSelect,
  setCollected,
  onReset,
}: {
  trips: TripRec[];
  setTrips: React.Dispatch<React.SetStateAction<TripRec[]>>;
  labels: Record<string, LabelInfo>;
  progress: Record<number, number>;
  settings: Settings;
  setSettings: React.Dispatch<React.SetStateAction<Settings>>;
  start: XY | null;
  setStart: (s: XY | null) => void;
  startMode: boolean;
  setStartMode: (v: boolean) => void;
  regionAnchors: Anchor[];
  targets: Target[];
  visible: Set<number>;
  areaOf: (x: number, y: number) => string;
  onTrip: (labelIds: number[], bestPerLabel: boolean, kindLabel: string, continueFrom?: XY | null) => void;
  onExtend: (rec: TripRec) => void;
  onRemove: (id: string) => void;
  onFit: (t: TripRec) => void;
  onFocus: (x: number, y: number) => void;
  onSelect: (s: Selected) => void;
  setCollected: (ids: number[], collected: boolean) => Promise<void>;
  onReset: () => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [adv, setAdv] = useState(false);
  const now = Date.now();
  const union = (kind: Target["kind"]) => Array.from(new Set(targets.filter((t) => t.kind === kind).flatMap((t) => t.labelIds)));
  const num = (v: string, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

  return (
    <div className="space-y-2 p-2 text-xs">
      <section className="rounded border border-slate-200 p-2">
        <h4 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700">Dựng tuyến</h4>
        <div className="grid grid-cols-2 gap-1">
          <button onClick={() => onTrip(union("specialty"), false, "Đặc sản")} className="rounded bg-sky-600 px-2 py-1.5 font-medium text-white hover:bg-sky-700">
            Đặc sản
          </button>
          <button onClick={() => onTrip(union("boss"), true, "Boss")} className="rounded bg-sky-600 px-2 py-1.5 font-medium text-white hover:bg-sky-700">
            Boss
          </button>
          <button onClick={() => onTrip(union("enemy"), false, "Quái")} className="rounded bg-sky-600 px-2 py-1.5 font-medium text-white hover:bg-sky-700">
            Quái
          </button>
          <button
            onClick={() => onTrip(Array.from(visible).filter((id) => !WAYPOINT_LABEL_IDS.includes(id) && id !== DOMAIN_LABEL_ID), false, "Đang hiện")}
            className="rounded border border-slate-300 px-2 py-1.5 font-medium hover:bg-slate-50"
          >
            Đang hiện
          </button>
        </div>

        <label className="mt-1.5 block">
          <span className="text-slate-500">Tạo tuyến trong</span>
          <select
            value={settings.scope === "all" ? "all" : "view"}
            onChange={(e) => setSettings((s) => ({ ...s, scope: e.target.value }))}
            className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1.5"
          >
            <option value="view">Vùng đang xem</option>
            <option value="all">Toàn bản đồ</option>
          </select>
        </label>

        <label className="mt-1.5 flex items-center gap-1.5">
          <input type="checkbox" checked={settings.useTeleport} onChange={(e) => setSettings((s) => ({ ...s, useTeleport: e.target.checked }))} />
          Dùng dịch chuyển
          {settings.useTeleport && (
            <span className="ml-auto flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={settings.domainsAsWaypoints}
                onChange={(e) => setSettings((s) => ({ ...s, domainsAsWaypoints: e.target.checked }))}
              />
              tính bí cảnh
            </span>
          )}
        </label>

        <div className="mt-1.5 flex items-center justify-between rounded bg-slate-50 px-2 py-1">
          <span className="text-slate-600">
            Bắt đầu:{" "}
            {start ? (
              <b className="font-mono text-slate-900">
                {start.x},{start.y}
              </b>
            ) : (
              <i>tự chọn</i>
            )}
          </span>
          <span className="flex gap-1">
            <button onClick={() => setStartMode(!startMode)} className={`rounded border px-1.5 py-0.5 ${startMode ? "border-rose-600 bg-rose-600 text-white" : "border-slate-300 bg-white"}`}>
              {startMode ? "Đang chọn…" : "Chọn"}
            </button>
            {start && (
              <button onClick={() => setStart(null)} className="rounded border border-slate-300 bg-white px-1.5 py-0.5">
                ×
              </button>
            )}
          </span>
        </div>

        <button onClick={() => setAdv((v) => !v)} className="mt-1.5 text-[10px] text-slate-500 hover:text-slate-800">
          {adv ? "▾ Ẩn nâng cao" : "▸ Nâng cao (tốc độ, nét đứt)"}
        </button>
        {adv && (
          <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1">
            <label>
              <span className="text-slate-500">Điểm / vùng</span>
              <input type="number" min={5} max={80} value={settings.perRegion} onChange={(e) => setSettings((s) => ({ ...s, perRegion: clamp(num(e.target.value, 30), 5, 80) }))} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1" />
            </label>
            <label>
              <span className="text-slate-500">Tổng điểm tối đa</span>
              <input type="number" min={10} max={600} value={settings.maxPoints} onChange={(e) => setSettings((s) => ({ ...s, maxPoints: clamp(num(e.target.value, 240), 10, 600) }))} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1" />
            </label>
            <label>
              <span className="text-slate-500">Tốc độ</span>
              <input
                type="number"
                step={0.5}
                min={1}
                value={settings.speed}
                onChange={(e) => setSettings((s) => ({ ...s, speed: num(e.target.value, 6) }))}
                className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1"
              />
            </label>
            <label>
              <span className="text-slate-500">Giây/dịch chuyển</span>
              <input
                type="number"
                min={0}
                value={settings.teleportSeconds}
                onChange={(e) => setSettings((s) => ({ ...s, teleportSeconds: Math.max(0, Number(e.target.value) || 0) }))}
                className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1"
              />
            </label>
            <label className="col-span-2 flex items-center gap-1.5">
              <input type="checkbox" checked={settings.showTpLinks} onChange={(e) => setSettings((s) => ({ ...s, showTpLinks: e.target.checked }))} />
              Vẽ nét đứt tới điểm dịch chuyển
            </label>
          </div>
        )}
      </section>

      <section className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-700">Tuyến đã tạo ({trips.length})</h4>
          {trips.length > 0 && <div className="flex items-center gap-2">
            <button onClick={() => setTrips((prev) => prev.map((trip) => ({ ...trip, visible: true })))} className="text-[10px] font-medium text-sky-700 hover:underline">Hiện tất cả</button>
            <button onClick={() => setTrips((prev) => prev.map((trip) => ({ ...trip, visible: false })))} className="text-[10px] font-medium text-slate-500 hover:underline">Ẩn tất cả</button>
            <button onClick={() => { if (confirm("Xóa tất cả tuyến?")) setTrips([]); }} className="text-[10px] text-rose-600 hover:underline">Xóa hết</button>
          </div>}
        </div>
        {trips.length > 0 && <p className="text-[10px] text-slate-500">Bật công tắc cạnh tên để chọn tuyến sẽ hiện trên bản đồ.</p>}
        {trips.length === 0 && (
          <p className="text-slate-500">
            Chưa có tuyến. Tuyến được chia theo vùng nên không chồng lấn nhau; mỗi vùng tối đa {settings.perRegion} điểm.
          </p>
        )}

        {trips.map((t) => {
          const done = t.trip.stops.filter((s) => {
            const l = labels[String(s.labelId)];
            return l ? isCollectedNow(l, progress[s.id], now) : false;
          }).length;
          return (
            <div key={t.id} className="rounded border border-slate-200" style={{ borderLeft: `4px solid ${t.color}` }}>
              <div className="flex items-center gap-1.5 px-2 py-1">
                <input type="checkbox" checked={t.visible} onChange={() => setTrips((p) => p.map((x) => (x.id === t.id ? { ...x, visible: !x.visible } : x)))} />
                <input
                  value={t.name}
                  onChange={(e) => setTrips((p) => p.map((x) => (x.id === t.id ? { ...x, name: e.target.value } : x)))}
                  className="min-w-0 flex-1 bg-transparent text-[11px] font-semibold text-slate-900 focus:outline-none"
                />
                <button onClick={() => onRemove(t.id)} className="px-1 text-slate-400 hover:text-rose-600" title="Xóa">
                  ×
                </button>
              </div>
              <div className="px-2 pb-1.5 text-[11px] text-slate-600">
                <p>
                  <b>
                    {done}/{t.trip.stops.length}
                  </b>{" "}
                  điểm · {t.trip.clusters.length} vùng · ~{formatDuration(t.trip.totalSeconds)} · ⚡{t.trip.teleports}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  <button onClick={() => onFit(t)} className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-slate-50">
                    Xem
                  </button>
                  <button onClick={() => onExtend(t)} className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-slate-50" title="Dựng tuyến nối tiếp từ điểm cuối">
                    Nối tiếp
                  </button>
                  <button
                    onClick={() => setCollected(t.trip.stops.map((s) => s.id), true)}
                    className="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-emerald-800 hover:bg-emerald-100"
                  >
                    Đã thu hết
                  </button>
                  <button onClick={() => setExpanded(expanded === t.id ? null : t.id)} className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-slate-50">
                    {expanded === t.id ? "Ẩn" : "Chi tiết"}
                  </button>
                </div>
              </div>
              {expanded === t.id && (
                <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto border-t border-slate-100">
                  {t.trip.clusters.map((c) => (
                    <div key={c.index} className="px-2 py-1">
                      <p className="text-[11px] font-semibold text-slate-800">
                        Vùng {c.index + 1}: {areaOf(Math.round(c.cx), Math.round(c.cy)) || `${Math.round(c.cx)}, ${Math.round(c.cy)}`}
                        <span className="ml-1 font-normal text-slate-500">
                          {c.result.stops.length} điểm · {formatDuration(c.result.totalSeconds)}
                        </span>
                      </p>
                      <div className="mt-0.5 space-y-0.5">
                        {c.result.stops.map((s, i) => {
                          const l = labels[String(s.labelId)];
                          const col = l ? isCollectedNow(l, progress[s.id], now) : false;
                          return (
                            <div key={`${s.id}-${i}`} className={`flex items-center gap-1.5 ${col ? "opacity-60" : ""}`}>
                              <input type="checkbox" checked={col} onChange={(e) => setCollected([s.id], e.target.checked)} />
                              <button
                                onClick={() => {
                                  onFocus(s.x, s.y);
                                  onSelect({ labelId: s.labelId, pointId: s.id, x: s.x, y: s.y, tripId: t.id });
                                }}
                                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                              >
                                <Icon id={s.labelId} size={16} />
                                <span className="min-w-0 flex-1 truncate text-[11px] text-slate-800">{l?.n}</span>
                                <span className="shrink-0 text-[10px] text-slate-400">{areaOf(s.x, s.y).split(" › ").pop()}</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </section>

      <div className="flex items-center justify-between text-[10px] text-slate-400">
        <span>Đang hiện {visible.size} loại điểm</span>
        <button onClick={onReset} className="text-rose-600 hover:underline">
          Reset tiến độ hồ sơ
        </button>
      </div>
    </div>
  );
}