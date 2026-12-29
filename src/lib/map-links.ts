import mapLabels from "@/data/map-labels.json";
import { normKey, type CatalogMaterial } from "@/lib/catalog";

// Liên kết dữ liệu farm (nguyên liệu / quái / boss) với nhãn trên Bản Đồ Tương Tác.

type MapLabel = { id: number; n: string; p: number; c: number; it: number; r: number; e: string };

const LABELS = Object.values((mapLabels as unknown as { labels: Record<string, MapLabel> }).labels);

/** Nhãn "Bí Cảnh" (lối vào mọi bí cảnh) */
export const DOMAIN_LABEL_ID = 154;
export const GROUP_TELEPORT = 1;
export const GROUP_SPECIALTY = 10;
export const GROUP_ENEMY = 50;
/** Nhãn dịch chuyển dùng để tính đường đi (Tượng, Điểm dịch chuyển, Nod-Krai) */
export const WAYPOINT_LABEL_IDS = [2, 3, 693];

const enemyLabels = LABELS.filter((l) => l.p === GROUP_ENEMY)
  .map((l) => ({ id: l.id, norm: normKey(l.n) }))
  .filter((l) => l.norm.length >= 3);

// Tên khác nhau giữa dữ liệu vật phẩm và nhãn bản đồ
const ENEMY_ALIASES: Array<[string, number[]]> = [
  ["quy co snezhnaya", [210]],
  ["thieu nu kinh", [210]],
  ["nobushi", [209]],
  ["kairagi", [209]],
  ["nhom cuong dao", [209]],
  ["tuan tra di tich", [215]],
  ["tien phong di tich", [215]],
  ["lanh may di tich", [215]],
  ["linh may di tich", [215]],
  ["ky si hac xa", [344]],
  ["tau luc chien", [738]],
];

function cleanPhrase(text: string): string {
  return text
    .replace(/^(?:thưởng\s+)?khiêu chiến\s+/i, "")
    .replace(/^rơi\s+(?:ra\s+)?(?:từ\s+)?/i, "")
    .replace(/\s*(?:cấp|lv\.?)\s*\d+.*$/i, "")
    .replace(/\s*rơi(?:\s+ra|\s+một ít)?\s*$/i, "")
    .replace(/\s*\(.*?\)\s*/g, " ")
    .trim();
}

/** Danh sách nhãn "Kẻ Địch" khớp với một cụm tên quái/boss */
export function labelIdsForEnemyPhrase(phrase: string): number[] {
  const n = normKey(cleanPhrase(phrase));
  if (!n || n.length < 3) return [];
  const out = new Set<number>();
  for (const l of enemyLabels) {
    if (
      n === l.norm ||
      n.startsWith(`${l.norm} `) ||
      l.norm.startsWith(`${n} `) ||
      (l.norm.length >= 5 && (n.includes(` ${l.norm} `) || n.endsWith(` ${l.norm}`)))
    ) {
      out.add(l.id);
    }
  }
  for (const [alias, ids] of ENEMY_ALIASES) {
    if (n.includes(alias)) ids.forEach((id) => out.add(id));
  }
  return Array.from(out);
}

/** Nhãn bản đồ của quái/boss rơi ra nguyên liệu `mat` */
export function labelIdsForEnemyMaterial(mat: CatalogMaterial): number[] {
  const phrases = [
    ...mat.monsters.map((m) => m.name),
    ...(mat.sourceText || "").split(/[;,]/).map((s) => s.trim()),
  ].filter(Boolean);
  const out = new Set<number>();
  for (const ph of phrases) labelIdsForEnemyPhrase(ph).forEach((id) => out.add(id));
  return Array.from(out);
}

/** Nhãn đặc sản khu vực: khớp item_id chính thức, dự phòng theo tên */
export function labelIdsForLocalSpecialty(mat: CatalogMaterial): number[] {
  const itemId = Number(mat.id);
  const byItem = LABELS.filter((l) => l.it === itemId && l.it > 0).map((l) => l.id);
  if (byItem.length) return byItem;
  const nm = normKey(mat.name);
  return LABELS.filter((l) => normKey(l.n) === nm).map((l) => l.id);
}