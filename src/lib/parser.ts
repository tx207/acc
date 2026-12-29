import { matchAvatar, matchWeapon, stripAccents } from "@/lib/catalog";

export type SubjectType = "character" | "weapon" | "talent" | "reputation" | "quest" | "other";

export type ParsedAccount = {
  label: string;
  email?: string;
  password?: string;
  reputation?: number;
  reputationName?: string;
  buddy?: string;
  questStatus?: string;
};

export type ParsedTask = {
  label: string | null;
  subjectType: SubjectType;
  subject: string;
  rawLine: string;
  fromLevel?: number;
  toLevel?: number;
  rarity?: number;
  done?: boolean;
};

export type ParseResult = {
  accounts: ParsedAccount[];
  tasks: ParsedTask[];
  skipped: string[];
};

const RE_QUEST_HEADER = /^(?:quest|acc(?:ount)?|tk|tài\s*khoản)\s*#?\s*(\d+)\s*[:\-]\s*(.+)$/i;
const RE_CREDENTIAL = /^([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\s+(\S+)$/;
const RE_CREDENTIAL_LABELED = /^(?:email|tk|acc)\s*[:\-]?\s*([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\s*(?:[|/\-\s]+(?:mk|pass(?:word)?)\s*[:\-]?\s*|[|/\-]\s*|\s+)(\S+)$/i;
const RE_REP_AMOUNT = /(\d[\d.,]*)\s*(?:danh\s*vọng|danh\s*vong|dv)\b/i;
const RE_STATUS = /(đã\s*nhận|chưa\s*nhận|đang\s*làm|đã\s*xong|hoàn\s*thành|chưa\s*làm|chờ\s*nhận|da\s*nhan|chua\s*nhan|dang\s*lam|da\s*xong)/i;
const RE_BUDDY = /@([^|]+?)(?:\s+(?:đã\s*nhận|chưa\s*nhận|đang\s*làm|đã\s*xong|hoàn\s*thành|chưa\s*làm|chờ\s*nhận|da\s*nhan|chua\s*nhan)\b.*)?$/i;
const RE_DONE_TAIL = /\s*(?:\((?:done|xong|đã xong)\)|-\s*(?:done|xong|đã xong))$/i;

// Kiểm tra không dấu để tránh sai khác NFC/NFD và kiểu đặt dấu tiếng Việt
function unaccent(s: string): string {
  return stripAccents(s.normalize("NFC").toLowerCase());
}

function cleanLine(line: string): string {
  return line
    .normalize("NFC")
    .replace(/\u200b/g, "")
    .replace(/\s+/g, " ")
    .replace(/[→➜⇒⟶]|=>/g, "->")
    .replace(/[–—]/g, "-")
    .trim()
    .replace(/\.+$/, "")
    .trim();
}

function parseStatusAndDone(line: string): { text: string; done: boolean } {
  const m = line.match(RE_DONE_TAIL);
  if (m) return { text: line.slice(0, m.index).trim(), done: true };
  return { text: line, done: false };
}

function normalizeStatus(raw: string): string {
  const u = unaccent(raw).replace(/\s+/g, " ");
  if (u.includes("da nhan")) return "Đã nhận";
  if (u.includes("chua nhan")) return "Chưa nhận";
  if (u.includes("dang lam")) return "Đang làm";
  if (u.includes("da xong") || u.includes("hoan thanh")) return "Đã xong";
  if (u.includes("chua lam")) return "Chưa làm";
  if (u.includes("cho nhan")) return "Chờ nhận";
  return raw.trim();
}

function parseHeaderMeta(body: string, acc: ParsedAccount): boolean {
  const cred = body.match(RE_CREDENTIAL) ?? body.match(RE_CREDENTIAL_LABELED);
  if (cred) {
    acc.email = cred[1].trim();
    acc.password = cred[2].trim();
    return true;
  }

  const u = unaccent(body);
  const repMatch = u.match(/(\d[\d.,]*)\s*(?:danh\s*vong|dv)\b/);
  const hasBuddy = body.includes("@");
  const statusMatch = body.match(RE_STATUS);

  if (repMatch || (hasBuddy && statusMatch)) {
    if (repMatch) {
      acc.reputation = Number(repMatch[1].replace(/[.,]/g, ""));
      acc.reputationName = "Danh Vọng";
    }
    const buddy = body.match(RE_BUDDY);
    if (buddy) acc.buddy = buddy[1].replace(/^[\s\-]+|[\s\-]+$/g, "").trim();
    if (statusMatch) acc.questStatus = normalizeStatus(statusMatch[1]);
    return true;
  }

  return false;
}

function parseReputationTask(body: string): { subject: string; fromLevel: number; toLevel: number } | null {
  const u = unaccent(body);
  // Nâng Danh Vọng Mondstadt Level 5 -> Level 8 / Danh vọng Liyue Lv5 -> 8
  const m = u.match(/^(?:nang\s+(?:cap\s+)?)?(?:danh\s*vong|dv)\s+(.+?)\s+(?:level|lv\.?|cap)?\s*(\d+)\s*(?:->|len|to)\s*(?:level|lv\.?|cap)?\s*(\d+)$/i);
  if (!m) return null;
  // Recover original accented region name using same regex on body
  const orig = body.match(/^(?:nâng\s+(?:cấp\s+)?)?(?:danh\s*vọng|dv)\s+(.+?)\s+(?:level|lv\.?|cấp)?\s*\d+\s*(?:->|lên|to)\s*(?:level|lv\.?|cấp)?\s*\d+$/i);
  const region = (orig ? orig[1] : m[1]).trim();
  return {
    subject: `Danh Vọng ${region}`,
    fromLevel: Number(m[2]),
    toLevel: Number(m[3]),
  };
}

function parseTalentTask(body: string): {
  subject: string;
  charName: string;
  from: [number, number, number];
  to: [number, number, number];
} | null {
  // Hỗ trợ:
  // "Nâng Thiên Phú Raiden từ 2-2-2 lên 6-6-6"
  // "Thiên phú Xiao 1/1/1 -> 9/9/9"
  // "TP Furina 1-1-1 -> 1-9-10"
  const orig = body.match(
    /^(?:nâng\s+(?:cấp\s+)?)?(?:thi[eê]n\s*ph[uú]|skill|talent|tp)\s+(.+?)\s+(?:t[uừ]\s+)?(\d+)\s*[-/]\s*(\d+)\s*[-/]\s*(\d+)\s*(?:->|l[eê]n|to|=>)\s*(\d+)\s*[-/]\s*(\d+)\s*[-/]\s*(\d+)$/i,
  );
  if (!orig) return null;
  const rawName = orig[1].trim();
  const av = matchAvatar(rawName);
  const charName = av ? av.name : rawName;
  return {
    subject: `Thiên Phú ${charName}`,
    charName,
    from: [Number(orig[2]), Number(orig[3]), Number(orig[4])],
    to: [Number(orig[5]), Number(orig[6]), Number(orig[7])],
  };
}

function parseQuestTask(body: string): string | null {
  // "Làm Nhiệm Vụ Truyền Thuyết ZhongLi Màn 1", "NVTT Childe", "Làm NV Thế Giới ..."
  const m = body.match(
    /^(?:l[aà]m\s+)?(?:nhi[eệ]m\s*v[uụ]|nvtt|nv)\s+(.+)$/i,
  );
  if (!m) return null;
  const isNvtt = /^nvtt\b/i.test(body.replace(/^l[aà]m\s+/i, ""));
  let text = m[1].trim();
  if (isNvtt && !/truyền thuyết/i.test(text)) text = `Truyền Thuyết ${text}`;
  // Capitalize first letter nicely
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function parseLevelTask(body: string): {
  subjectType: "character" | "weapon";
  subject: string;
  fromLevel: number;
  toLevel: number;
  rarity: number;
} | null {
  // Hỗ trợ:
  // "Nâng Xiao Level 80 -> 90"
  // "Nâng cấp vũ khí Cánh Thiên Không lv 80 -> 90"
  // "Xiao 80 -> 90"
  // "Nâng Furina Lv.40 -> Lv.90"
  const m = body.match(
    /^(?:n[aâ]ng\s+(?:c[aấ]p\s+)?)?(?:(nh[aâ]n\s*v[aậ]t|nv|v[uũ]\s*kh[ií]|vk)\s+)?(.+?)\s+(?:level|lv\.?|c[aấ]p)\s*(\d+)\s*(?:->|l[eê]n|to)\s*(?:level|lv\.?|c[aấ]p)?\s*(\d+)$/i,
  ) ?? body.match(
    /^(?:n[aâ]ng\s+(?:c[aấ]p\s+)?)?(?:(nh[aâ]n\s*v[aậ]t|nv|v[uũ]\s*kh[ií]|vk)\s+)?(.+?)\s+(\d+)\s*->\s*(\d+)$/i,
  );
  if (!m) return null;

  const hint = m[1] ? unaccent(m[1]) : "";
  const rawName = m[2].trim();
  const fromLevel = Number(m[3]);
  const toLevel = Number(m[4]);
  if (!Number.isFinite(fromLevel) || !Number.isFinite(toLevel) || fromLevel < 1 || toLevel > 90) {
    return null;
  }

  const av = hint.includes("vu khi") || hint === "vk" ? null : matchAvatar(rawName);
  const wp = hint.includes("nhan vat") || hint === "nv" ? null : matchWeapon(rawName);

  // Ưu tiên khớp chính xác trong catalog
  if (av && !wp) {
    return { subjectType: "character", subject: av.name, fromLevel, toLevel, rarity: av.rank };
  }
  if (wp && !av) {
    return { subjectType: "weapon", subject: wp.name, fromLevel, toLevel, rarity: wp.rank };
  }
  if (av && wp) {
    return { subjectType: "character", subject: av.name, fromLevel, toLevel, rarity: av.rank };
  }

  // Fallback nếu không tìm thấy trong catalog: dựa vào prefix hoặc mặc định weapon
  if (hint.includes("nhan vat") || hint === "nv") {
    return { subjectType: "character", subject: rawName, fromLevel, toLevel, rarity: 5 };
  }
  return { subjectType: "weapon", subject: rawName, fromLevel, toLevel, rarity: 4 };
}

export function parseInput(text: string): ParseResult {
  const accounts = new Map<string, ParsedAccount>();
  const tasks: ParsedTask[] = [];
  const skipped: string[] = [];
  let currentLabel: string | null = null;

  const ensureAccount = (label: string): ParsedAccount => {
    let acc = accounts.get(label);
    if (!acc) {
      acc = { label };
      accounts.set(label, acc);
    }
    return acc;
  };

  for (const rawInput of text.split(/\r?\n/)) {
    const cleaned = cleanLine(rawInput);
    if (!cleaned) continue;

    // Bỏ qua dòng phân cách kiểu "---" hoặc "==="
    if (/^[-=*_]{3,}$/.test(cleaned)) continue;

    // 1) Dòng tiêu đề tài khoản: "Quest N: ..."
    const header = cleaned.match(RE_QUEST_HEADER);
    let body = cleaned;
    if (header) {
      currentLabel = `Quest ${header[1]}`;
      body = header[2].trim();
      const acc = ensureAccount(currentLabel);
      if (parseHeaderMeta(body, acc)) continue;
      // Nếu không phải metadata (email/pass hoặc danh vọng), thử parse như việc
    } else if (currentLabel) {
      // Thử bắt email/password đứng riêng dòng dưới tài khoản hiện tại
      const credOnly = cleaned.match(RE_CREDENTIAL) ?? cleaned.match(RE_CREDENTIAL_LABELED);
      if (credOnly) {
        const acc = ensureAccount(currentLabel);
        acc.email = credOnly[1].trim();
        acc.password = credOnly[2].trim();
        continue;
      }
      // Hoặc dòng Danh Vọng đứng riêng
      if (RE_REP_AMOUNT.test(cleaned) && !/^(?:nâng|làm)/i.test(cleaned)) {
        const acc = ensureAccount(currentLabel);
        if (parseHeaderMeta(cleaned, acc)) continue;
      }
    }

    const { text: bodyClean, done } = parseStatusAndDone(body);
    const label = currentLabel;
    const base = { label, rawLine: bodyClean, done };

    // 2) Nâng Danh Vọng <vùng> Level a -> b
    const rep = parseReputationTask(bodyClean);
    if (rep) {
      tasks.push({ ...base, subjectType: "reputation", ...rep });
      continue;
    }

    // 3) Nâng Thiên Phú <tên> từ a-b-c lên d-e-f (tách 3 talent)
    const talent = parseTalentTask(bodyClean);
    if (talent) {
      const slotNames = ["Thường", "Kỹ năng", "Đại chiêu"];
      for (let i = 0; i < 3; i++) {
        // Chỉ tạo hoặc giữ cả 3; nếu from == to vẫn bỏ qua để không rác list
        if (talent.to[i] <= talent.from[i]) continue;
        tasks.push({
          ...base,
          subjectType: "talent",
          subject: `Thiên Phú ${talent.charName} - ${slotNames[i]}`,
          fromLevel: talent.from[i],
          toLevel: talent.to[i],
          rawLine: `${bodyClean} [${slotNames[i]}]`,
        });
      }
      continue;
    }

    // 4) Làm Nhiệm Vụ ...
    const quest = parseQuestTask(bodyClean);
    if (quest) {
      tasks.push({ ...base, subjectType: "quest", subject: quest });
      continue;
    }

    // 5) Nâng <nhân vật / vũ khí> Level a -> b
    const level = parseLevelTask(bodyClean);
    if (level) {
      tasks.push({ ...base, ...level });
      continue;
    }

    // 6) Không khớp mẫu nào: vẫn lưu là việc khác để không sót thông tin
    if (header) {
      skipped.push(cleaned);
      continue;
    }
    tasks.push({ ...base, subjectType: "other", subject: bodyClean });
  }

  return { accounts: Array.from(accounts.values()), tasks, skipped };
}