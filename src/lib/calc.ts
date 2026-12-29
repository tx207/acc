import {
  cleanDomainShort,
  cleanEnemyDisplayName,
  DAY_NUM_MAP,
  ELEMENT_VI,
  extractQuestAvatar,
  extractTalentCharacter,
  formatDaysVi,
  getMaterial,
  matchAvatar,
  matchWeapon,
  monsterIconUrl,
  uiIconUrl,
  type CatalogMaterial,
} from "@/lib/catalog";
import {
  DOMAIN_LABEL_ID,
  labelIdsForEnemyMaterial,
  labelIdsForLocalSpecialty,
} from "@/lib/map-links";
import {
  ASC_PHASES,
  EXP_MILESTONES,
  HERO_WIT_EXP,
  LEVEL_CAPS,
  RESIN,
  TALENT_STEPS,
  WEAPON_TOTAL_MATS,
  WEAPON_TOTAL_MORA,
} from "@/lib/genshin-data";

export type Need = {
  mora: number;
  exp: number;
  heroWit: number;
  gems: { Sliver: number; Fragment: number; Chunk: number; Gemstone: number };
  local: number;
  common: { 1: number; 2: number; 3: number };
  ascBoss: number;
  books: { 1: number; 2: number; 3: number };
  weeklyBoss: number;
  crown: number;
  weaponMora: number;
  weaponMats: number;
};

export function emptyNeed(): Need {
  return {
    mora: 0,
    exp: 0,
    heroWit: 0,
    gems: { Sliver: 0, Fragment: 0, Chunk: 0, Gemstone: 0 },
    local: 0,
    common: { 1: 0, 2: 0, 3: 0 },
    ascBoss: 0,
    books: { 1: 0, 2: 0, 3: 0 },
    weeklyBoss: 0,
    crown: 0,
    weaponMora: 0,
    weaponMats: 0,
  };
}

export function sumNeeds(list: Need[]): Need {
  const out = emptyNeed();
  for (const n of list) {
    out.mora += n.mora;
    out.exp += n.exp;
    out.gems.Sliver += n.gems.Sliver;
    out.gems.Fragment += n.gems.Fragment;
    out.gems.Chunk += n.gems.Chunk;
    out.gems.Gemstone += n.gems.Gemstone;
    out.local += n.local;
    out.common[1] += n.common[1];
    out.common[2] += n.common[2];
    out.common[3] += n.common[3];
    out.ascBoss += n.ascBoss;
    out.books[1] += n.books[1];
    out.books[2] += n.books[2];
    out.books[3] += n.books[3];
    out.weeklyBoss += n.weeklyBoss;
    out.crown += n.crown;
    out.weaponMora += n.weaponMora;
    out.weaponMats += n.weaponMats;
  }
  out.heroWit = Math.ceil(out.exp / HERO_WIT_EXP);
  return out;
}

export function ascRequired(level: number): number {
  const idx = LEVEL_CAPS.findIndex((cap) => cap >= level);
  return idx === -1 ? LEVEL_CAPS.length - 1 : idx;
}

function cumulative(level: number): { exp: number; mora: number } {
  const lv = Math.max(1, Math.min(90, level));
  for (let i = 0; i < EXP_MILESTONES.length - 1; i++) {
    const a = EXP_MILESTONES[i];
    const b = EXP_MILESTONES[i + 1];
    if (lv >= a.level && lv <= b.level) {
      const t = (lv - a.level) / (b.level - a.level);
      return {
        exp: a.exp + (b.exp - a.exp) * t,
        mora: a.mora + (b.mora - a.mora) * t,
      };
    }
  }
  return { exp: 0, mora: 0 };
}

export type TaskLike = {
  id: number;
  subjectType: string;
  subject: string;
  fromLevel: number | null;
  toLevel: number | null;
  rarity: number | null;
  done: boolean;
};

export type TaskPreviewChip = {
  kind: "boss" | "weekly" | "book" | "weapon_domain" | "enemy" | "local";
  label: string;
  icon: string;
  daysVi?: string;
};

export type TaskDisplay = {
  displayName: string;
  icon: string;
  rarity: number | null;
  element: string;
  elementVi: string;
  matched: boolean;
  preview: TaskPreviewChip[];
  mora: number;
};

export type FarmSourceRef = {
  name: string;
  icon: string;
  kind: "character" | "weapon" | "talent";
  from?: number | null;
  to?: number | null;
  count?: number;
};

export type FarmMatItem = {
  id: string;
  name: string;
  icon: string;
  rank: number;
  count: number;
};

export type FarmBossEntry = {
  matId: string;
  matName: string;
  matIcon: string;
  bossName: string;
  bossIcon: string;
  count: number;
  runsMin: number;
  runsMax: number;
  resinEst: number;
  forItems: FarmSourceRef[];
  mapLabelIds: number[];
};

export type FarmDomainEntry = {
  key: string;
  seriesName: string;
  domainName: string;
  days: string[];
  daysVi: string;
  primaryIcon: string;
  mats: FarmMatItem[];
  totalCount: number;
  forItems: FarmSourceRef[];
  mapLabelIds: number[];
};

export type FarmEnemyEntry = {
  key: string;
  enemyName: string;
  enemyIcon: string;
  mats: FarmMatItem[];
  totalCount: number;
  forItems: FarmSourceRef[];
  mapLabelIds: number[];
};

export type FarmLocalEntry = {
  matId: string;
  matName: string;
  matIcon: string;
  count: number;
  hint: string;
  forItems: FarmSourceRef[];
  mapLabelIds: number[];
};

export type AccountFarmPlan = {
  worldBosses: FarmBossEntry[];
  weeklyBosses: FarmBossEntry[];
  talentBooks: FarmDomainEntry[];
  weaponDomains: FarmDomainEntry[];
  enemies: FarmEnemyEntry[];
  localSpecialties: FarmLocalEntry[];
  unmatchedTasks: string[];
};

// Nhóm sách talent theo series (cùng domain + cùng chuỗi tên sau dấu `"`)
function seriesKeyOf(mat: CatalogMaterial): { key: string; name: string } {
  // Talent book: 'Hướng Dẫn Của "Phồn Vinh"' -> 'Phồn Vinh'
  const qm = mat.name.match(/"([^"]+)"/);
  if (mat.category === "talent_book" && qm) {
    return { key: `book:${qm[1]}`, name: `Sách "${qm[1]}"` };
  }
  if (mat.category === "weapon_domain") {
    // ID 114001..114004 share group floor((id - 114001)/4)
    const idNum = Number(mat.id);
    if (Number.isFinite(idNum) && idNum >= 114001 && idNum <= 114999) {
      const grp = Math.floor((idNum - 114001) / 4);
      const short = cleanDomainShort(mat.domainName || mat.name);
      return { key: `wep:${grp}`, name: short || mat.name };
    }
    return { key: `wep:${mat.domainName || mat.id}`, name: cleanDomainShort(mat.domainName || mat.name) };
  }
  return { key: `${mat.category}:${mat.id}`, name: mat.name };
}

function gemTierFromRank(rank: number): "Sliver" | "Fragment" | "Chunk" | "Gemstone" {
  if (rank <= 2) return "Sliver";
  if (rank === 3) return "Fragment";
  if (rank === 4) return "Chunk";
  return "Gemstone";
}

function dropTierFromRank(rank: number): 1 | 2 | 3 {
  if (rank <= 1) return 1;
  if (rank === 2) return 2;
  return 3;
}

function bookTierFromRank(rank: number): 1 | 2 | 3 {
  if (rank <= 2) return 1;
  if (rank === 3) return 2;
  return 3;
}

function addMatToNeed(need: Need, mat: CatalogMaterial, count: number) {
  switch (mat.category) {
    case "gem":
      need.gems[gemTierFromRank(mat.rank)] += count;
      break;
    case "local_specialty":
      need.local += count;
      break;
    case "world_boss":
      need.ascBoss += count;
      break;
    case "weekly_boss":
      need.weeklyBoss += count;
      break;
    case "crown":
      need.crown += count;
      break;
    case "enemy_drop":
      need.common[dropTierFromRank(mat.rank)] += count;
      break;
    case "talent_book":
      need.books[bookTierFromRank(mat.rank)] += count;
      break;
    case "weapon_domain":
      need.weaponMats += count;
      break;
    default:
      break;
  }
}

export function evaluateTask(t: TaskLike): {
  need: Need;
  display: TaskDisplay;
  rawMats: Array<{ mat: CatalogMaterial; count: number; src: FarmSourceRef }>;
} {
  const from = t.fromLevel ?? 0;
  const to = t.toLevel ?? 0;
  const need = emptyNeed();
  const rawMats: Array<{ mat: CatalogMaterial; count: number; src: FarmSourceRef }> = [];
  const preview: TaskPreviewChip[] = [];

  if (t.subjectType === "character") {
    const av = matchAvatar(t.subject);
    const avIcon = av ? uiIconUrl(av.icon) : "";
    const dispName = av ? av.name : t.subject;
    const elem = av?.element ?? "";

    if (from > 0 && to > from) {
      const a = cumulative(from);
      const b = cumulative(to);
      need.exp = Math.round(b.exp - a.exp);
      need.mora += Math.round(b.mora - a.mora);

      if (av && av.promote.length > 0) {
        const src: FarmSourceRef = {
          name: av.name,
          icon: avIcon,
          kind: "character",
          from,
          to,
        };
        for (const p of av.promote) {
          if (p.level > from && p.level <= to) {
            need.mora += p.mora;
            for (const [mid, cnt] of Object.entries(p.items)) {
              const mat = getMaterial(mid);
              if (!mat) continue;
              addMatToNeed(need, mat, cnt);
              rawMats.push({ mat, count: cnt, src });
            }
          }
        }
        // Build quick preview chips for this character
        const lastItems = av.promote[av.promote.length - 1]?.items ?? {};
        for (const mid of Object.keys(lastItems)) {
          const mat = getMaterial(mid);
          if (!mat) continue;
          if (mat.category === "world_boss") {
            const mo = mat.monsters[0];
            preview.push({
              kind: "boss",
              label: mo?.name || mat.name,
              icon: mo?.icon ? monsterIconUrl(mo.icon) : uiIconUrl(mat.icon),
            });
          } else if (mat.category === "enemy_drop") {
            const mo = mat.monsters[0];
            preview.push({
              kind: "enemy",
              label: cleanEnemyDisplayName(mat),
              icon: mo?.icon ? monsterIconUrl(mo.icon) : uiIconUrl(mat.icon),
            });
          } else if (mat.category === "local_specialty") {
            preview.push({
              kind: "local",
              label: mat.name,
              icon: uiIconUrl(mat.icon),
            });
          }
        }
      } else {
        // Fallback generic calculation
        const start = ascRequired(from);
        const end = ascRequired(to);
        for (let i = start; i < end; i++) {
          const p = ASC_PHASES[i];
          need.mora += p.mora;
          need.gems[p.gem] += p.gemCount;
          need.local += p.local;
          need.common[p.commonTier] += p.commonCount;
          need.ascBoss += p.boss;
        }
      }
      need.heroWit = Math.ceil(need.exp / HERO_WIT_EXP);
    }

    return {
      need: t.done ? emptyNeed() : need,
      rawMats: t.done ? [] : rawMats,
      display: {
        displayName: dispName,
        icon: avIcon,
        rarity: av?.rank ?? t.rarity,
        element: elem,
        elementVi: ELEMENT_VI[elem] ?? "",
        matched: Boolean(av),
        preview,
        mora: need.mora,
      },
    };
  }

  if (t.subjectType === "weapon") {
    const wp = matchWeapon(t.subject);
    const wpIcon = wp ? uiIconUrl(wp.icon) : "";
    const dispName = wp ? wp.name : t.subject;
    const rarity = wp?.rank ?? t.rarity ?? 4;

    if (from > 0 && to > from) {
      if (wp && wp.promote.length > 0) {
        const src: FarmSourceRef = {
          name: wp.name,
          icon: wpIcon,
          kind: "weapon",
          from,
          to,
        };
        for (const p of wp.promote) {
          if (p.level > from && p.level <= to) {
            need.weaponMora += p.mora;
            need.mora += p.mora;
            for (const [mid, cnt] of Object.entries(p.items)) {
              const mat = getMaterial(mid);
              if (!mat) continue;
              addMatToNeed(need, mat, cnt);
              rawMats.push({ mat, count: cnt, src });
            }
          }
        }
        // Preview chips from highest promote step
        const lastItems = wp.promote[wp.promote.length - 1]?.items ?? {};
        for (const mid of Object.keys(lastItems)) {
          const mat = getMaterial(mid);
          if (!mat) continue;
          if (mat.category === "weapon_domain") {
            preview.push({
              kind: "weapon_domain",
              label: cleanDomainShort(mat.domainName || mat.name),
              icon: uiIconUrl(mat.icon),
              daysVi: formatDaysVi(mat.days),
            });
          } else if (mat.category === "enemy_drop") {
            const mo = mat.monsters[0];
            preview.push({
              kind: "enemy",
              label: cleanEnemyDisplayName(mat),
              icon: mo?.icon ? monsterIconUrl(mo.icon) : uiIconUrl(mat.icon),
            });
          }
        }
      } else {
        const totalMora = WEAPON_TOTAL_MORA[rarity] ?? WEAPON_TOTAL_MORA[4];
        const totalMats = WEAPON_TOTAL_MATS[rarity] ?? WEAPON_TOTAL_MATS[4];
        const start = ascRequired(from);
        const end = ascRequired(to);
        for (let i = start; i < end; i++) {
          const share = ASC_PHASES[i].mora / 420000;
          need.weaponMora += Math.round(totalMora * share);
          need.weaponMats += Math.ceil(totalMats * share);
        }
        need.mora += need.weaponMora;
      }
    }

    return {
      need: t.done ? emptyNeed() : need,
      rawMats: t.done ? [] : rawMats,
      display: {
        displayName: dispName,
        icon: wpIcon,
        rarity,
        element: "",
        elementVi: "",
        matched: Boolean(wp),
        preview,
        mora: need.mora,
      },
    };
  }

  if (t.subjectType === "talent") {
    const charName = extractTalentCharacter(t.subject);
    const av = matchAvatar(charName);
    const avIcon = av ? uiIconUrl(av.icon) : "";
    const slotMatch = t.subject.match(/\s*-\s*(.+)$/);
    const slotLabel = slotMatch ? ` (${slotMatch[1]})` : "";
    const dispName = av ? `Thiên Phú ${av.name}${slotLabel}` : t.subject;

    if (from > 0 && to > from) {
      if (av && Object.keys(av.talentPromote).length > 0) {
        const src: FarmSourceRef = {
          name: av.name,
          icon: avIcon,
          kind: "talent",
          from,
          to,
        };
        for (let lv = from + 1; lv <= to; lv++) {
          const step = av.talentPromote[String(lv)];
          if (!step) continue;
          need.mora += step.mora;
          for (const [mid, cnt] of Object.entries(step.items)) {
            const mat = getMaterial(mid);
            if (!mat) continue;
            addMatToNeed(need, mat, cnt);
            rawMats.push({ mat, count: cnt, src });
          }
        }
        // Preview chips: talent book + enemy + weekly (if to >= 7)
        const refBook = av.talentPromote["6"]?.items ?? av.talentPromote["3"]?.items ?? {};
        for (const mid of Object.keys(refBook)) {
          const mat = getMaterial(mid);
          if (!mat) continue;
          if (mat.category === "talent_book") {
            const qm = mat.name.match(/"([^"]+)"/);
            preview.push({
              kind: "book",
              label: qm ? `Sách "${qm[1]}"` : mat.name,
              icon: uiIconUrl(mat.icon),
              daysVi: formatDaysVi(mat.days),
            });
          } else if (mat.category === "enemy_drop") {
            const mo = mat.monsters[0];
            preview.push({
              kind: "enemy",
              label: cleanEnemyDisplayName(mat),
              icon: mo?.icon ? monsterIconUrl(mo.icon) : uiIconUrl(mat.icon),
            });
          }
        }
        if (to >= 7) {
          const refWeekly = av.talentPromote["7"]?.items ?? {};
          for (const mid of Object.keys(refWeekly)) {
            const mat = getMaterial(mid);
            if (mat && mat.category === "weekly_boss") {
              const mo = mat.monsters[0];
              preview.push({
                kind: "weekly",
                label: mo?.name || mat.name,
                icon: mo?.icon ? monsterIconUrl(mo.icon) : uiIconUrl(mat.icon),
              });
            }
          }
        }
      } else {
        for (const step of TALENT_STEPS) {
          if (step.to > from && step.to <= to) {
            need.mora += step.mora;
            need.books[step.bookTier] += step.bookCount;
            need.common[step.commonTier] += step.commonCount;
            need.weeklyBoss += step.boss;
            need.crown += step.crown;
          }
        }
      }
    }

    return {
      need: t.done ? emptyNeed() : need,
      rawMats: t.done ? [] : rawMats,
      display: {
        displayName: dispName,
        icon: avIcon,
        rarity: av?.rank ?? null,
        element: av?.element ?? "",
        elementVi: av ? (ELEMENT_VI[av.element] ?? "") : "",
        matched: Boolean(av),
        preview,
        mora: need.mora,
      },
    };
  }

  if (t.subjectType === "quest") {
    const av = extractQuestAvatar(t.subject);
    return {
      need: emptyNeed(),
      rawMats: [],
      display: {
        displayName: t.subject,
        icon: av ? uiIconUrl(av.icon) : "",
        rarity: av?.rank ?? null,
        element: av?.element ?? "",
        elementVi: av ? (ELEMENT_VI[av.element] ?? "") : "",
        matched: true,
        preview: [],
        mora: 0,
      },
    };
  }

  return {
    need: emptyNeed(),
    rawMats: [],
    display: {
      displayName: t.subject,
      icon: "",
      rarity: null,
      element: "",
      elementVi: "",
      matched: t.subjectType === "reputation",
      preview: [],
      mora: 0,
    },
  };
}

export function buildAccountFarmPlan(
  evaluated: ReturnType<typeof evaluateTask>[],
  rawTasks: TaskLike[],
): AccountFarmPlan {
  const worldBossMap = new Map<string, FarmBossEntry>();
  const weeklyBossMap = new Map<string, FarmBossEntry>();
  const talentBookMap = new Map<string, FarmDomainEntry & { _matMap: Map<string, FarmMatItem>; _srcSet: Set<string> }>();
  const weaponDomainMap = new Map<string, FarmDomainEntry & { _matMap: Map<string, FarmMatItem>; _srcSet: Set<string> }>();
  const enemyMap = new Map<string, FarmEnemyEntry & { _matMap: Map<string, FarmMatItem>; _srcSet: Set<string> }>();
  const localMap = new Map<string, FarmLocalEntry & { _srcSet: Set<string> }>();
  const unmatchedTasks: string[] = [];

  for (let i = 0; i < evaluated.length; i++) {
    const ev = evaluated[i];
    const t = rawTasks[i];
    if (!t.done && !ev.display.matched && ["character", "weapon", "talent"].includes(t.subjectType)) {
      unmatchedTasks.push(t.subject);
    }

    for (const { mat, count, src } of ev.rawMats) {
      if (count <= 0) continue;

      if (mat.category === "world_boss") {
        const mo = mat.monsters[0];
        let entry = worldBossMap.get(mat.id);
        if (!entry) {
          entry = {
            matId: mat.id,
            matName: mat.name,
            matIcon: uiIconUrl(mat.icon),
            bossName: mo?.name || mat.sourceText || mat.name,
            bossIcon: mo?.icon ? monsterIconUrl(mo.icon) : uiIconUrl(mat.icon),
            count: 0,
            runsMin: 0,
            runsMax: 0,
            resinEst: 0,
            forItems: [],
            mapLabelIds: labelIdsForEnemyMaterial(mat),
          };
          worldBossMap.set(mat.id, entry);
        }
        entry.count += count;
        const prevSrc = entry.forItems.find((s) => s.name === src.name && s.kind === src.kind);
        if (prevSrc) prevSrc.count = (prevSrc.count ?? 0) + count;
        else entry.forItems.push({ ...src, count });
      } else if (mat.category === "weekly_boss") {
        const mo = mat.monsters[0];
        let entry = weeklyBossMap.get(mat.id);
        if (!entry) {
          entry = {
            matId: mat.id,
            matName: mat.name,
            matIcon: uiIconUrl(mat.icon),
            bossName: mo?.name || mat.sourceText || mat.name,
            bossIcon: mo?.icon ? monsterIconUrl(mo.icon) : uiIconUrl(mat.icon),
            count: 0,
            runsMin: 0,
            runsMax: 0,
            resinEst: 0,
            forItems: [],
            mapLabelIds: [],
          };
          weeklyBossMap.set(mat.id, entry);
        }
        entry.count += count;
        const prevSrc = entry.forItems.find((s) => s.name === src.name && s.kind === src.kind);
        if (prevSrc) prevSrc.count = (prevSrc.count ?? 0) + count;
        else entry.forItems.push({ ...src, count });
      } else if (mat.category === "talent_book" || mat.category === "weapon_domain") {
        const targetMap = mat.category === "talent_book" ? talentBookMap : weaponDomainMap;
        const { key, name } = seriesKeyOf(mat);
        let entry = targetMap.get(key);
        if (!entry) {
          entry = {
            key,
            seriesName: name,
            domainName: cleanDomainShort(mat.domainName || name),
            days: mat.days,
            daysVi: formatDaysVi(mat.days),
            primaryIcon: uiIconUrl(mat.icon),
            mats: [],
            totalCount: 0,
            forItems: [],
            mapLabelIds: [DOMAIN_LABEL_ID],
            _matMap: new Map(),
            _srcSet: new Set(),
          };
          targetMap.set(key, entry);
        }
        entry.totalCount += count;
        const existingMat = entry._matMap.get(mat.id);
        if (existingMat) existingMat.count += count;
        else {
          entry._matMap.set(mat.id, {
            id: mat.id,
            name: mat.name,
            icon: uiIconUrl(mat.icon),
            rank: mat.rank,
            count,
          });
        }
        if (mat.rank >= 3) entry.primaryIcon = uiIconUrl(mat.icon);
        const sKey = `${src.kind}:${src.name}`;
        if (!entry._srcSet.has(sKey)) {
          entry._srcSet.add(sKey);
          entry.forItems.push({ ...src });
        }
      } else if (mat.category === "enemy_drop") {
        const label = cleanEnemyDisplayName(mat);
        const mo = mat.monsters[0];
        let entry = enemyMap.get(label);
        if (!entry) {
          entry = {
            key: label,
            enemyName: label,
            enemyIcon: mo?.icon ? monsterIconUrl(mo.icon) : uiIconUrl(mat.icon),
            mats: [],
            totalCount: 0,
            forItems: [],
            mapLabelIds: [],
            _matMap: new Map(),
            _srcSet: new Set(),
          };
          enemyMap.set(label, entry);
        }
        for (const lid of labelIdsForEnemyMaterial(mat)) {
          if (!entry.mapLabelIds.includes(lid)) entry.mapLabelIds.push(lid);
        }
        entry.totalCount += count;
        const existingMat = entry._matMap.get(mat.id);
        if (existingMat) existingMat.count += count;
        else {
          entry._matMap.set(mat.id, {
            id: mat.id,
            name: mat.name,
            icon: uiIconUrl(mat.icon),
            rank: mat.rank,
            count,
          });
        }
        const sKey = src.name;
        if (!entry._srcSet.has(sKey)) {
          entry._srcSet.add(sKey);
          entry.forItems.push({ ...src });
        }
      } else if (mat.category === "local_specialty") {
        let entry = localMap.get(mat.id);
        if (!entry) {
          entry = {
            matId: mat.id,
            matName: mat.name,
            matIcon: uiIconUrl(mat.icon),
            count: 0,
            hint: mat.gather[0] ?? "",
            forItems: [],
            mapLabelIds: labelIdsForLocalSpecialty(mat),
            _srcSet: new Set(),
          };
          localMap.set(mat.id, entry);
        }
        entry.count += count;
        const sKey = `${src.kind}:${src.name}`;
        if (!entry._srcSet.has(sKey)) {
          entry._srcSet.add(sKey);
          entry.forItems.push({ ...src });
        }
      }
    }
  }

  const worldBosses = Array.from(worldBossMap.values())
    .map((b) => ({
      ...b,
      runsMin: Math.ceil(b.count / 3),
      runsMax: Math.ceil(b.count / 2),
      resinEst: Math.ceil(b.count / 2.5) * RESIN.ascensionBossRun,
    }))
    .sort((a, b) => b.count - a.count);

  const weeklyBosses = Array.from(weeklyBossMap.values())
    .map((b) => ({
      ...b,
      runsMin: Math.ceil(b.count / 2),
      runsMax: b.count,
      resinEst: b.count * RESIN.weeklyFirstCost,
    }))
    .sort((a, b) => b.count - a.count);

  const finalizeDomains = (map: typeof talentBookMap): FarmDomainEntry[] =>
    Array.from(map.values())
      .map(({ _matMap, _srcSet: _s, ...rest }) => {
        void _s;
        return {
          ...rest,
          mats: Array.from(_matMap.values()).sort((a, b) => a.rank - b.rank),
        };
      })
      .sort((a, b) => b.totalCount - a.totalCount);

  const enemies: FarmEnemyEntry[] = Array.from(enemyMap.values())
    .map(({ _matMap, _srcSet: _s, ...rest }) => {
      void _s;
      return {
        ...rest,
        mats: Array.from(_matMap.values()).sort((a, b) => a.rank - b.rank),
      };
    })
    .sort((a, b) => b.forItems.length - a.forItems.length || b.totalCount - a.totalCount);

  const localSpecialties: FarmLocalEntry[] = Array.from(localMap.values())
    .map(({ _srcSet: _s, ...rest }) => {
      void _s;
      return rest;
    })
    .sort((a, b) => b.count - a.count);

  return {
    worldBosses,
    weeklyBosses,
    talentBooks: finalizeDomains(talentBookMap),
    weaponDomains: finalizeDomains(weaponDomainMap),
    enemies,
    localSpecialties,
    unmatchedTasks,
  };
}

// ----- Lịch farm theo ngày thực tế của từng bí cảnh -----

export type PlanJob = {
  key: string;
  account: string;
  title: string;
  icon: string;
  kind: "domain" | "boss" | "weekly" | "gather";
  costs: number[];
  days?: number[];
  done: number;
};

export type PlanEntry = {
  account: string;
  title: string;
  icon: string;
  kind: PlanJob["kind"];
  runs: number;
  resin: number;
};

export type PlanDay = {
  date: string;
  weekday: number;
  weekdayLabel: string;
  domains: string[];
  resinBudget: number;
  resinUsed: number;
  entries: PlanEntry[];
};

const WEEKDAY_LABEL = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

function dayNumsFromNames(days: string[]): number[] {
  const nums = days.map((d) => DAY_NUM_MAP[d]).filter((n) => n !== undefined);
  return nums.length > 0 ? nums : [0, 1, 2, 3, 4, 5, 6];
}

function jobsFromFarmPlan(label: string, fp: AccountFarmPlan): PlanJob[] {
  const jobs: PlanJob[] = [];

  for (const bk of fp.talentBooks) {
    const runs = Math.max(1, Math.ceil(bk.totalCount / 4));
    jobs.push({
      key: `${label}-bk-${bk.key}`,
      account: label,
      title: `${bk.seriesName} (${bk.domainName})`,
      icon: bk.primaryIcon,
      kind: "domain",
      costs: Array(runs).fill(RESIN.domainRun),
      days: dayNumsFromNames(bk.days),
      done: 0,
    });
  }

  for (const wd of fp.weaponDomains) {
    const runs = Math.max(1, Math.ceil(wd.totalCount / 4));
    jobs.push({
      key: `${label}-wd-${wd.key}`,
      account: label,
      title: `Vũ khí: ${wd.seriesName}`,
      icon: wd.primaryIcon,
      kind: "domain",
      costs: Array(runs).fill(RESIN.domainRun),
      days: dayNumsFromNames(wd.days),
      done: 0,
    });
  }

  for (const b of fp.worldBosses) {
    const runs = Math.ceil(b.count / 2.5);
    jobs.push({
      key: `${label}-wb-${b.matId}`,
      account: label,
      title: `Boss: ${b.bossName} (x${b.count})`,
      icon: b.bossIcon,
      kind: "boss",
      costs: Array(runs).fill(RESIN.ascensionBossRun),
      done: 0,
    });
  }

  for (const w of fp.weeklyBosses) {
    const costs = Array.from({ length: w.count }, () => RESIN.weeklyFirstCost);
    jobs.push({
      key: `${label}-wk-${w.matId}`,
      account: label,
      title: `Boss tuần: ${w.bossName} (x${w.count})`,
      icon: w.bossIcon,
      kind: "weekly",
      costs,
      done: 0,
    });
  }

  for (const e of fp.enemies.slice(0, 6)) {
    jobs.push({
      key: `${label}-en-${e.key}`,
      account: label,
      title: `Quái: ${e.enemyName}`,
      icon: e.enemyIcon,
      kind: "gather",
      costs: [],
      done: 0,
    });
  }

  for (const loc of fp.localSpecialties.slice(0, 4)) {
    jobs.push({
      key: `${label}-loc-${loc.matId}`,
      account: label,
      title: `Nhặt ${loc.matName} (x${loc.count})`,
      icon: loc.matIcon,
      kind: "gather",
      costs: [],
      done: 0,
    });
  }

  return jobs;
}

export function buildPlan(
  accountsInput: Array<{ label: string; farmPlan: AccountFarmPlan }>,
  startDate: string,
  resinBudget: number,
  days = 7,
): { days: PlanDay[]; unscheduled: PlanEntry[]; totalResin: number } {
  const jobs = accountsInput.flatMap((a) => jobsFromFarmPlan(a.label, a.farmPlan));
  const [y, m, d] = startDate.split("-").map(Number);
  const plan: PlanDay[] = [];

  for (let offset = 0; offset < days; offset++) {
    const dt = new Date(Date.UTC(y, m - 1, d + offset));
    const weekday = dt.getUTCDay();
    const date = dt.toISOString().slice(0, 10);

    // Liệt kê các domain đang mở trong ngày này (chỉ lấy những domain user thực sự cần!)
    const openDomains = Array.from(
      new Set(
        jobs
          .filter((j) => j.kind === "domain" && j.done < j.costs.length && (!j.days || j.days.includes(weekday)))
          .map((j) => j.title.replace(/^Vũ khí:\s*/, "").split(" (")[0]),
      ),
    );

    let budget = resinBudget;
    const entries: PlanEntry[] = [];

    // Ưu tiên domain đúng ngày trước, sau đó boss thế giới / boss tuần, cuối cùng thu thập 0 resin
    const orderedJobs = [...jobs].sort((a, b) => {
      const rank = (j: PlanJob) => (j.kind === "domain" ? 0 : j.kind === "weekly" ? 1 : j.kind === "boss" ? 2 : 3);
      return rank(a) - rank(b);
    });

    for (const job of orderedJobs) {
      if (job.kind === "gather") {
        if (offset === 0 && job.done === 0) {
          entries.push({ account: job.account, title: job.title, icon: job.icon, kind: "gather", runs: 0, resin: 0 });
          job.done = 1;
        }
        continue;
      }

      const remaining = job.costs.length - job.done;
      if (remaining <= 0) continue;
      if (job.days && !job.days.includes(weekday)) continue;

      let runs = 0;
      let resin = 0;
      while (job.done < job.costs.length && budget >= job.costs[job.done]) {
        budget -= job.costs[job.done];
        resin += job.costs[job.done];
        job.done++;
        runs++;
      }
      if (runs > 0) {
        entries.push({ account: job.account, title: job.title, icon: job.icon, kind: job.kind, runs, resin });
      }
    }

    plan.push({
      date,
      weekday,
      weekdayLabel: WEEKDAY_LABEL[weekday],
      domains: weekday === 0 ? ["Tất cả bí cảnh mở (Chủ nhật)"] : openDomains,
      resinBudget,
      resinUsed: resinBudget - budget,
      entries,
    });
  }

  const unscheduled: PlanEntry[] = jobs
    .filter((j) => j.done < j.costs.length && j.kind !== "gather")
    .map((j) => ({
      account: j.account,
      title: j.title,
      icon: j.icon,
      kind: j.kind,
      runs: j.costs.length - j.done,
      resin: j.costs.slice(j.done).reduce((s, c) => s + c, 0),
    }));

  const totalResin = jobs.reduce((s, j) => s + j.costs.reduce((a, c) => a + c, 0), 0);
  return { days: plan, unscheduled, totalResin };
}