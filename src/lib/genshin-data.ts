// Dữ liệu game Genshin Impact dùng để tính tài nguyên.
// Số liệu nâng cấp nhân vật (5★) áp dụng chung cho mọi nhân vật; tên nguyên tố / vật phẩm
// vùng được để dạng tổng quát (Sliver/Fragment/Chunk/Gemstone, Đặc sản vùng, Boss...).
// Có thể chỉnh lại nếu bản game thay đổi.

// Mốc giới hạn cấp theo số lần nâng cấp đã hoàn thành (0..6)
export const LEVEL_CAPS = [20, 40, 50, 60, 70, 80, 90] as const;

export type AscPhase = {
  to: number; // cấp tối đa sau khi nâng
  gem: "Sliver" | "Fragment" | "Chunk" | "Gemstone";
  gemCount: number;
  local: number; // đặc sản vùng
  commonTier: 1 | 2 | 3; // tier vật phẩm rơi thường
  commonCount: number;
  boss: number; // boss thế giới
  mora: number;
};

export const ASC_PHASES: AscPhase[] = [
  { to: 40, gem: "Sliver", gemCount: 1, local: 3, commonTier: 1, commonCount: 3, boss: 0, mora: 20000 },
  { to: 50, gem: "Fragment", gemCount: 3, local: 10, commonTier: 1, commonCount: 15, boss: 2, mora: 40000 },
  { to: 60, gem: "Fragment", gemCount: 6, local: 20, commonTier: 2, commonCount: 12, boss: 4, mora: 60000 },
  { to: 70, gem: "Chunk", gemCount: 3, local: 30, commonTier: 2, commonCount: 18, boss: 8, mora: 80000 },
  { to: 80, gem: "Chunk", gemCount: 6, local: 45, commonTier: 3, commonCount: 12, boss: 12, mora: 100000 },
  { to: 90, gem: "Gemstone", gemCount: 6, local: 60, commonTier: 3, commonCount: 24, boss: 20, mora: 120000 },
];

// Bảng EXP tích lũy nhân vật theo mốc cấp (từ wiki), nội suy tuyến tính giữa các mốc
export const EXP_MILESTONES: Array<{ level: number; exp: number; mora: number }> = [
  { level: 1, exp: 0, mora: 0 },
  { level: 20, exp: 120175, mora: 24200 },
  { level: 40, exp: 698500, mora: 140000 },
  { level: 50, exp: 1277600, mora: 256000 },
  { level: 60, exp: 2131725, mora: 427000 },
  { level: 70, exp: 3327650, mora: 666200 },
  { level: 80, exp: 4939525, mora: 988600 },
  { level: 90, exp: 8362650, mora: 1673400 },
];

export const HERO_WIT_EXP = 20000;

// Talent: chi phí cho mỗi bước nâng (đến cấp `to`), cho 1 talent
export type TalentStep = {
  to: number;
  mora: number;
  bookTier: 1 | 2 | 3; // 1 = Teachings, 2 = Guide, 3 = Philosophies
  bookCount: number;
  commonTier: 1 | 2 | 3;
  commonCount: number;
  boss: number; // boss hàng tuần
  crown: number; // Crown of Insight
};

export const TALENT_STEPS: TalentStep[] = [
  { to: 2, mora: 12500, bookTier: 1, bookCount: 3, commonTier: 1, commonCount: 6, boss: 0, crown: 0 },
  { to: 3, mora: 17500, bookTier: 2, bookCount: 2, commonTier: 2, commonCount: 3, boss: 0, crown: 0 },
  { to: 4, mora: 25000, bookTier: 2, bookCount: 4, commonTier: 2, commonCount: 4, boss: 0, crown: 0 },
  { to: 5, mora: 30000, bookTier: 2, bookCount: 6, commonTier: 2, commonCount: 6, boss: 0, crown: 0 },
  { to: 6, mora: 37500, bookTier: 2, bookCount: 9, commonTier: 2, commonCount: 9, boss: 0, crown: 0 },
  { to: 7, mora: 120000, bookTier: 3, bookCount: 4, commonTier: 3, commonCount: 4, boss: 1, crown: 0 },
  { to: 8, mora: 260000, bookTier: 3, bookCount: 6, commonTier: 3, commonCount: 6, boss: 1, crown: 0 },
  { to: 9, mora: 450000, bookTier: 3, bookCount: 12, commonTier: 3, commonCount: 9, boss: 2, crown: 0 },
  { to: 10, mora: 700000, bookTier: 3, bookCount: 16, commonTier: 3, commonCount: 12, boss: 2, crown: 1 },
];

// Vũ khí: tổng Mora nâng 1→90 theo độ hiếm, phân bổ theo tỉ lệ Mora của nhân vật
export const WEAPON_TOTAL_MORA: Record<number, number> = {
  1: 20000,
  2: 35000,
  3: 105000,
  4: 150000,
  5: 225000,
};
// Vật liệu thăng cấp vũ khí (không tính EXP ore), tổng 20→90
export const WEAPON_TOTAL_MATS: Record<number, number> = {
  4: 128,
  5: 195,
};

// Hằng số resin / farm (ước tính, có thể chỉnh)
export const RESIN = {
  domainRun: 20, // 1 lượt domain
  booksPerDomainRun: 3, // ước tính sách/lượt domain
  ascensionBossRun: 40, // 1 lượt boss thế giới (ascension)
  ascensionBossPerRun: 2, // ước tính vật phẩm boss/lượt
  weeklyFirstCost: 30, // boss hàng tuần: 3 lượt đầu/tuần
  weeklyLaterCost: 60, // các lượt sau
  weeklyFreeClaims: 3,
};

// Lịch domain theo thứ (0 = CN ... 6 = T7) theo tier sách
export const BOOK_DAYS: Record<1 | 2 | 3, number[]> = {
  1: [1, 4], // Teachings: T2, T5
  2: [2, 5], // Guide: T3, T6
  3: [3, 6], // Philosophies: T4, T7
};

export const CHARACTER_NAMES = [
  "Amber", "Barbara", "Beidou", "Bennett", "Chongyun", "Collei", "Cyno", "Dehya", "Diluc",
  "Diona", "Dori", "Eula", "Faruzan", "Fischl", "Ganyu", "Gorou", "Hu Tao", "Jean", "Kaeya",
  "Kamisato Ayaka", "Ayaka", "Kaveh", "Kazuha", "Keqing", "Klee", "Kujou Sara", "Kuki", "Layla",
  "Lisa", "Lynette", "Lyney", "Mika", "Mona", "Nahida", "Navia", "Nilou", "Ningguang", "Noelle",
  "Qiqi", "Raiden", "Razor", "Rosaria", "Rosa", "Sangonomiya Kokomi", "Kokomi", "Sayu", "Shenhe",
  "Shikanoin Heizou", "Heizou", "Sucrose", "Tartaglia", "Childe", "Thoma", "Tighnari", "Venti",
  "Wanderer", "Xiangling", "Xianyun", "Xiao", "Xingqiu", "Xinyan", "Yae Miko", "Yanfei", "Yaoyao",
  "Yelan", "Yoimiya", "Yun Jin", "Yunjin", "Zhongli", "Alhaitham", "Arlecchino", "Arlec",
  "Charlotte", "Clorinde", "Chevreuse", "Citlali", "Emilie", "Freminet", "Furina", "Gaming",
  "Iansan", "Ifa", "Lan Yan", "Mavuika", "Mualani", "Neuvillette", "Sigewinne", "Skirk",
  "Wriothesley", "Xilonen", "Ororon", "Traveler", "Aether", "Lumine", "Itto", "Ayato", "Yumemizuki",
  "Kirara", "Kinich", "Varesa", "Illuga", "Dahlia", "Mizuki", "Lauma", "Columbina", "Chiori",
  "Valeriy", "Escoffier", "Ineffa", "Flins", "Sethos", "Lynette", "Xianyun", "Kachina",
];

export const CHARACTER_SET = new Set(CHARACTER_NAMES.map((n) => n.toLowerCase()));