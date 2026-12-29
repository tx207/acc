import rawCatalog from "@/data/genshin-catalog.json";
import { assetUrl } from "@/lib/assets";

export type CatalogMonsterRef = {
  id: string;
  name: string;
  icon: string;
};

export type CatalogPromoteStep = {
  level: number;
  mora: number;
  items: Record<string, number>;
};

export type CatalogAvatar = {
  id: string;
  name: string;
  route: string;
  rank: number;
  element: string;
  weaponType: string;
  region: string;
  icon: string;
  promote: CatalogPromoteStep[];
  talentPromote: Record<string, { mora: number; items: Record<string, number> }>;
};

export type CatalogWeapon = {
  id: string;
  name: string;
  route: string;
  rank: number;
  type: string;
  icon: string;
  promote: CatalogPromoteStep[];
};

export type MaterialCategory =
  | "world_boss"
  | "weekly_boss"
  | "talent_book"
  | "weapon_domain"
  | "enemy_drop"
  | "local_specialty"
  | "gem"
  | "crown"
  | "other";

export type CatalogMaterial = {
  id: string;
  name: string;
  rank: number;
  icon: string;
  category: MaterialCategory;
  domainName: string;
  days: string[];
  sourceText: string;
  monsters: CatalogMonsterRef[];
  gather: string[];
};

type CatalogShape = {
  generatedAt: string;
  avatars: Record<string, CatalogAvatar>;
  weapons: Record<string, CatalogWeapon>;
  materials: Record<string, CatalogMaterial>;
};

export const CATALOG = rawCatalog as unknown as CatalogShape;

export function uiIconUrl(icon: string | undefined | null): string {
  if (!icon) return "";
  // Ảnh nhân vật/vũ khí đã có sẵn dạng WebP trong thư mục riêng
  if (icon.startsWith("UI_AvatarIcon_")) return assetUrl(`/game-icons/characters/${icon}.webp`);
  if (icon.startsWith("UI_EquipIcon_")) return assetUrl(`/game-icons/weapons/${icon}.webp`);
  return assetUrl(`/game-icons/ui/${icon}.png`);
}

export function monsterIconUrl(icon: string | undefined | null): string {
  if (!icon) return "";
  return assetUrl(`/game-icons/monster/${icon}.png`);
}

export const DAY_VI: Record<string, string> = {
  monday: "T2",
  tuesday: "T3",
  wednesday: "T4",
  thursday: "T5",
  friday: "T6",
  saturday: "T7",
  sunday: "CN",
};

export const DAY_NUM_MAP: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

export const ELEMENT_VI: Record<string, string> = {
  Fire: "Hỏa",
  Water: "Thủy",
  Grass: "Thảo",
  Electric: "Lôi",
  Ice: "Băng",
  Wind: "Phong",
  Rock: "Nham",
};

export const ELEMENT_COLOR: Record<string, string> = {
  Fire: "text-orange-700 bg-orange-50 border-orange-200",
  Water: "text-sky-700 bg-sky-50 border-sky-200",
  Grass: "text-emerald-700 bg-emerald-50 border-emerald-200",
  Electric: "text-purple-700 bg-purple-50 border-purple-200",
  Ice: "text-cyan-700 bg-cyan-50 border-cyan-200",
  Wind: "text-teal-700 bg-teal-50 border-teal-200",
  Rock: "text-amber-700 bg-amber-50 border-amber-200",
};

export function formatDaysVi(days: string[]): string {
  if (!days || days.length === 0) return "";
  const nonSun = days.filter((d) => d !== "sunday").map((d) => DAY_VI[d] ?? d);
  const hasSun = days.includes("sunday");
  if (nonSun.length === 0 && hasSun) return "CN";
  return `${nonSun.join("/")}${hasSun ? " & CN" : ""}`;
}

export function stripAccents(s: string): string {
  return s
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function normKey(s: string): string {
  return stripAccents(s.toLowerCase())
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normAccented(s: string): string {
  return s.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
}

// Biệt danh nhân vật thường dùng khi ghi chú tiếng Việt
const AVATAR_ALIASES: Record<string, string> = {
  rosa: "rosaria",
  arlec: "arlecchino",
  arle: "arlecchino",
  raiden: "raiden shogun",
  ei: "raiden shogun",
  shogun: "raiden shogun",
  shougun: "raiden shogun",
  ayaka: "kamisato ayaka",
  ayato: "kamisato ayato",
  childe: "tartaglia",
  kazuha: "kaedehara kazuha",
  kokomi: "sangonomiya kokomi",
  heizou: "shikanoin heizou",
  sara: "kujou sara",
  kuki: "kuki shinobu",
  shinobu: "kuki shinobu",
  yae: "yae miko",
  hutao: "hu tao",
  neuvi: "neuvillette",
  neuv: "neuvillette",
  wrio: "wriothesley",
  scara: "ke lang thang",
  scaramouche: "ke lang thang",
  wanderer: "ke lang thang",
  alhaitam: "alhaitham",
  yunjin: "yun jin",
  itto: "arataki itto",
  xiao: "xiao",
  zhong: "zhongli",
  bennet: "bennett",
  xq: "xingqiu",
  xl: "xiangling",
  thuythan: "furina",
  thaothan: "nahida",
  phongthan: "venti",
  hoathan: "mavuika",
  loithan: "raiden shogun",
  nhamthan: "zhongli",
};

const WEAPON_ALIASES: Record<string, string> = {
  widsith: "chuong nhac lang thang",
  wgs: "duong cung cua soi",
  homa: "truong ho ma",
  mistsplitter: "anh sang dem suong mu",
  aqua: "nhuoc thuy",
  "sac frag": "manh chuong te le",
  "sac sword": "kiem te le",
  "fav sword": "tay phong kiem",
  "fav lance": "thuong tay phong",
  "fav bow": "cung tay phong",
  "skyward harp": "canh thien khong",
  "skyward blade": "thien khong kiem",
  "blackcliff longsword": "hac nham truong kiem",
  "blackcliff slasher": "hac nham tram dao",
  "blackcliff pole": "thuong hac nham",
  "lithic spear": "thuong thien nham",
  "prototype archaic": "mau co hoa",
  "prototype starglitter": "mau tinh liem",
  halberd: "thuan kich",
  "tome of the eternal flow": "nghi thuc dong chay vinh hang",
  "manh chuong te le": "manh chuong te le",
};

// Build lookup indices once on module load
const avatarExactAccented = new Map<string, CatalogAvatar>();
const avatarByNorm = new Map<string, CatalogAvatar>();
const avatarList: CatalogAvatar[] = Object.values(CATALOG.avatars);

for (const av of avatarList) {
  avatarExactAccented.set(normAccented(av.name), av);
  avatarExactAccented.set(normAccented(av.route), av);
  const nn = normKey(av.name);
  const rn = normKey(av.route);
  if (nn && !avatarByNorm.has(nn)) avatarByNorm.set(nn, av);
  if (rn && !avatarByNorm.has(rn)) avatarByNorm.set(rn, av);
}

const weaponExactAccented = new Map<string, CatalogWeapon>();
const weaponByNorm = new Map<string, CatalogWeapon>();
const weaponList: CatalogWeapon[] = Object.values(CATALOG.weapons);

for (const w of weaponList) {
  weaponExactAccented.set(normAccented(w.name), w);
  weaponExactAccented.set(normAccented(w.route), w);
  const nn = normKey(w.name);
  const rn = normKey(w.route);
  if (nn && !weaponByNorm.has(nn)) weaponByNorm.set(nn, w);
  if (rn && !weaponByNorm.has(rn)) weaponByNorm.set(rn, w);
}

export function matchAvatar(name: string): CatalogAvatar | null {
  if (!name) return null;
  const cleaned = name.replace(/\s+/g, " ").trim();
  const acc = normAccented(cleaned);
  if (avatarExactAccented.has(acc)) return avatarExactAccented.get(acc)!;

  const nk = normKey(cleaned);
  if (!nk) return null;
  const alias = AVATAR_ALIASES[nk] ?? AVATAR_ALIASES[nk.replace(/\s+/g, "")];
  if (alias && avatarByNorm.has(normKey(alias))) return avatarByNorm.get(normKey(alias))!;
  if (avatarByNorm.has(nk)) return avatarByNorm.get(nk)!;

  // Token/last-name match (e.g., "Ayaka" -> "Kamisato Ayaka", avoiding Traveler/Manekin collisions)
  if (nk.length >= 4) {
    const hits = avatarList.filter((av) => {
      const an = normKey(av.name);
      const tokens = an.split(" ");
      return tokens.includes(nk);
    });
    if (hits.length === 1) return hits[0];
  }
  return null;
}

export function matchWeapon(name: string): CatalogWeapon | null {
  if (!name) return null;
  const cleaned = name.replace(/\s+/g, " ").trim();
  const acc = normAccented(cleaned);
  if (weaponExactAccented.has(acc)) return weaponExactAccented.get(acc)!;

  const nk = normKey(cleaned);
  if (!nk) return null;
  const alias = WEAPON_ALIASES[nk];
  if (alias && weaponByNorm.has(normKey(alias))) return weaponByNorm.get(normKey(alias))!;
  if (weaponByNorm.has(nk)) return weaponByNorm.get(nk)!;

  // Handle minor single-word typo or tone difference only when length is close
  if (nk.length >= 6) {
    const hits = weaponList.filter((w) => normKey(w.name) === nk || normKey(w.route) === nk);
    if (hits.length === 1) return hits[0];
  }
  return null;
}

export function getMaterial(id: string): CatalogMaterial | null {
  return CATALOG.materials[id] ?? null;
}

// Helper for "Thiên Phú Raiden - Thường" -> "Raiden"
export function extractTalentCharacter(subject: string): string {
  const m = subject.match(/^Thi.{1,3}n\s+Ph.{1,3}\s+(.+?)(?:\s*-\s*(?:Thường|Kỹ năng|Đại chiêu|Nộ|Skill|Normal|Burst).*)?$/i);
  return m ? m[1].trim() : subject;
}

// Helper for "Truyền Thuyết ZhongLi Màn 1" -> Zhongli portrait!
export function extractQuestAvatar(subject: string): CatalogAvatar | null {
  const m = subject.match(/(?:Truyền Thuyết|Đồng Hành|Huyền Thoại)\s+(.+?)(?:\s+(?:Màn|Hồi|Chương|Act)\s*\d+.*)?$/i);
  if (m) {
    const av = matchAvatar(m[1].trim());
    if (av) return av;
  }
  // Try scanning known tokens inside subject
  for (const word of subject.split(/\s+/)) {
    const w = word.replace(/[.,:()]/g, "");
    if (w.length >= 4) {
      const av = matchAvatar(w);
      if (av) return av;
    }
  }
  return null;
}

// Display-friendly enemy label (groups long individual Fatui/Nobushi variants into clean names)
export function cleanEnemyDisplayName(mat: CatalogMaterial): string {
  const s = (mat.sourceText || "").toLowerCase();
  if (s.includes("nhóm cường đạo")) return "Nobushi / Kairagi";
  if (s.includes("robot dây cót")) return "Robot Dây Cót";
  if (s.includes("quân tiên phong") && s.includes("người xử lý nợ")) return "Fatui (Phù hiệu)";
  if (s.includes("thủ vệ di tích") && s.includes("thợ săn di tích")) return "Thủ Vệ / Thợ Săn Di Tích";
  if (s.includes("lính máy di tích")) return "Tuần Tra / Lính Máy Di Tích";
  if (s.includes("bóng ma")) return "Bóng Ma (Specter)";
  if (s.includes("hoa lừa dối")) return "Hoa Lừa Dối";
  if (s.includes("đạo bảo đoàn")) return "Đạo Bảo Đoàn";
  if (s.includes("hilichurl xạ thủ")) return "Hilichurl Xạ Thủ";
  if (s.includes("phù thủy hilichurl")) return "Phù Thủy Hilichurl";
  if (s.includes("hilichurl rơi")) return "Hilichurl";
  if (s.includes("slime")) return "Slime";
  if (s.includes("pháp sư vực sâu")) return "Pháp Sư Vực Sâu";
  if (s.includes("rồng đất") && s.includes("biển sâu")) return "Rồng Đất / Rồng Biển Sâu";
  if (s.includes("rồng đất cổ")) return "Rồng Đất Cổ Nham";
  if (s.includes("thuật sĩ cicin")) return "Fatui - Thuật Sĩ Cicin";
  if (s.includes("người xử lý nợ")) return "Fatui - Người Xử Lý Nợ";
  if (s.includes("thiếu nữ kính") || s.includes("quý cô snezhnaya")) return "Fatui - Thiếu Nữ Kính";
  if (s.includes("kỵ sĩ hắc xà") || s.includes("hắc xà") || s.includes("lính cầm giáo")) return "Kỵ Sĩ Hắc Xà";
  if (s.includes("nguyên thể khe nứt")) return "Nguyên Thể Khe Nứt";
  if (s.includes("nấm quỷ")) return "Nấm Quỷ";
  if (s.includes("sói ma vật")) return "Sói Ma Vật";
  if (s.includes("dị chủng biển sâu")) return "Dị Chủng Biển Sâu";
  if (mat.monsters.length > 0) return mat.monsters[0].name;
  return mat.sourceText || mat.name;
}

export function cleanDomainShort(domainName: string): string {
  return domainName
    .replace(/^Bí Cảnh Tinh Thông:\s*/i, "")
    .replace(/^Bí Cảnh Luyện Võ:\s*/i, "")
    .trim();
}