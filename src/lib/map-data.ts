// Kiểu dữ liệu & tiện ích dùng phía client cho Bản đồ Teyvat.

import { assetUrl } from "@/lib/assets";

export type MapMeta = {
  mapId: number;
  mapVersion: string;
  /** pixel = toạ độ game + origin (ở zoom 0) */
  origin: [number, number];
  totalSize: [number, number];
  padding: [number, number];
  originalSize: [number, number];
  minZoom: number;
  maxZoom: number;
};

export type LabelInfo = {
  id: number;
  /** tên */
  n: string;
  /** nhóm cha */
  p: number;
  /** số điểm */
  c: number;
  /** item_id chính thức */
  it: number;
  /** giờ hồi (0 = không có) */
  r: number;
  /** phần mở rộng icon */
  e: string;
};

export type LabelGroup = { id: number; name: string; children: number[] };
export type LabelsFile = { groups: LabelGroup[]; labels: Record<string, LabelInfo> };
export type PointsFile = { v: number; labels: Record<string, number[][]> };
export type Anchor = {
  id: number;
  name: string;
  d: number;
  p: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

export const DOMAIN_LABEL_ID = 154;
export const STATUE_LABEL_ID = 2;
export const WAYPOINT_LABEL_ID = 3;
export const NODKRAI_LABEL_ID = 693;
/** Nhãn dùng làm điểm dịch chuyển khi tính đường */
export const WAYPOINT_LABEL_IDS = [STATUE_LABEL_ID, WAYPOINT_LABEL_ID, NODKRAI_LABEL_ID];
export const TELEPORT_GROUP_ID = 1;

export const ROUTE_COLORS = [
  "#ef4444",
  "#2563eb",
  "#16a34a",
  "#d97706",
  "#9333ea",
  "#0891b2",
  "#db2777",
  "#65a30d",
];

export const labelIconUrl = (id: number) => assetUrl(`/map/icons/${id}.png`);

/** Số giờ tài nguyên hồi lại (0 = chỉ thu một lần, không hồi) */
export function refreshHours(label: LabelInfo): number {
  if (label.r > 0) return label.r;
  switch (label.p) {
    case 11: // khoáng vật
      return 72;
    case 10: // đặc sản
    case 173: // gỗ
    case 60: // túi / nguyên liệu
    case 273: // động vật
    case 50: // kẻ địch
      return 48;
    default:
      return 0;
  }
}

/** Điểm đang ở trạng thái "đã thu" (chưa hồi lại)? */
export function isCollectedNow(label: LabelInfo, collectedAt: number | undefined, now: number): boolean {
  if (!collectedAt) return false;
  const h = refreshHours(label);
  if (h <= 0) return true;
  return now - collectedAt < h * 3600_000;
}

export function respawnInText(label: LabelInfo, collectedAt: number, now: number): string {
  const h = refreshHours(label);
  if (h <= 0) return "không hồi lại";
  const left = collectedAt + h * 3600_000 - now;
  if (left <= 0) return "đã hồi";
  const hours = Math.ceil(left / 3600_000);
  return hours >= 24 ? `hồi sau ~${Math.floor(hours / 24)} ngày ${hours % 24} giờ` : `hồi sau ~${hours} giờ`;
}

/** Tạo hàm tra tên khu vực nhỏ nhất chứa một toạ độ */
export function makeAreaLookup(anchors: Anchor[]): (x: number, y: number) => string {
  const byId = new Map(anchors.map((a) => [a.id, a]));
  const sorted = anchors
    .filter((a) => a.x2 > a.x1 && a.y2 > a.y1)
    .map((a) => ({ a, area: (a.x2 - a.x1) * (a.y2 - a.y1) }))
    .sort((p, q) => p.area - q.area);
  return (x, y) => {
    for (const { a } of sorted) {
      if (x >= a.x1 && x <= a.x2 && y >= a.y1 && y <= a.y2) {
        const parent = a.p ? byId.get(a.p) : undefined;
        return parent && parent.name !== a.name ? `${parent.name} › ${a.name}` : a.name;
      }
    }
    return "";
  };
}

// ===== Dữ liệu điểm dạng nhị phân + lưới không gian =====

/** Điểm bản đồ đã giải mã: id, x, y */
export type PointArr = { ids: Int32Array; xs: Int32Array; ys: Int32Array; n: number };

export type PointsBin = {
  /** labelId -> mảng điểm */
  byLabel: Map<number, PointArr>;
  /** bounding box theo từng nhãn (để bỏ qua nhanh nhãn nằm ngoài khung nhìn) */
  bbox: Map<number, { x1: number; y1: number; x2: number; y2: number }>;
  total: number;
};

/**
 * Nạp points.bin (Int32) — nhanh hơn nhiều so với JSON.parse.
 * Rơi về points.json nếu file nhị phân chưa được tạo.
 */
export async function loadPoints(): Promise<PointsBin> {
  try {
    const res = await fetch(assetUrl("/map/points.bin"), { cache: "force-cache" });
    if (res.ok) {
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 16) return decodeBin(new Int32Array(buf));
    }
  } catch {
    /* rơi về JSON */
  }
  const res = await fetch(assetUrl("/map/points.json"), { cache: "force-cache" });
  const json = (await res.json()) as PointsFile;
  const byLabel = new Map<number, PointArr>();
  let total = 0;
  for (const [k, list] of Object.entries(json.labels)) {
    const n = list.length;
    const ids = new Int32Array(n);
    const xs = new Int32Array(n);
    const ys = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      ids[i] = list[i][0];
      xs[i] = list[i][1];
      ys[i] = list[i][2];
    }
    byLabel.set(Number(k), { ids, xs, ys, n });
    total += n;
  }
  return { byLabel, bbox: buildBBox(byLabel), total };
}

function decodeBin(buf: Int32Array): PointsBin {
  const labelCount = buf[0];
  const byLabel = new Map<number, PointArr>();
  let total = 0;
  let p = 1;
  const heads: Array<{ id: number; n: number }> = [];
  for (let i = 0; i < labelCount; i++) {
    heads.push({ id: buf[p++], n: buf[p++] });
  }
  for (const h of heads) {
    const ids = new Int32Array(h.n);
    const xs = new Int32Array(h.n);
    const ys = new Int32Array(h.n);
    for (let i = 0; i < h.n; i++) {
      ids[i] = buf[p];
      xs[i] = buf[p + 1];
      ys[i] = buf[p + 2];
      p += 3;
    }
    byLabel.set(h.id, { ids, xs, ys, n: h.n });
    total += h.n;
  }
  return { byLabel, bbox: buildBBox(byLabel), total };
}

function buildBBox(byLabel: Map<number, PointArr>) {
  const bbox = new Map<number, { x1: number; y1: number; x2: number; y2: number }>();
  for (const [id, arr] of byLabel) {
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    for (let i = 0; i < arr.n; i++) {
      const x = arr.xs[i];
      const y = arr.ys[i];
      if (x < x1) x1 = x;
      if (x > x2) x2 = x;
      if (y < y1) y1 = y;
      if (y > y2) y2 = y;
    }
    bbox.set(id, { x1, y1, x2, y2 });
  }
  return bbox;
}

export type PointHit = { labelId: number; index: number; id: number; x: number; y: number };

/** Ô lưới (đơn vị toạ độ game) dùng để gom điểm khi zoom xa */
export const GRID_CELL = 1024;

export function cellKey(x: number, y: number, cell = GRID_CELL): number {
  return (Math.floor(x / cell) + 4096) * 8192 + (Math.floor(y / cell) + 4096);
}