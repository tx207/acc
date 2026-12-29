import { buildAccountFarmPlan, buildPlan, evaluateTask, sumNeeds, type TaskLike } from "@/lib/calc";
import { normKey, uiIconUrl } from "@/lib/catalog";
import { parseInput, type ParsedAccount } from "@/lib/parser";

/** User data stays in this browser and is never sent to the server. */
export const LOCAL_DATA_KEY = "genshin-farm-local-v1";
export const LOCAL_CHANGE_EVENT = "genshin-farm-local-change";
const BACKUP_FORMAT = "genshin-farm-local-backup";
const BACKUP_VERSION = 1;
const UI_KEYS = [
  "gf-resin-budget",
  "gf-map-account",
  "gf-map-visible-v3",
  "gf-map-view-v3",
  "gf-map-settings-v3",
  "gf-map-trips-v3",
] as const;

export type LocalAccount = {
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
  createdAt: string;
};

export type LocalTask = TaskLike & {
  accountId: number;
  rawLine: string;
  createdAt: string;
};

export type LocalNote = {
  id: number;
  accountId: number | null;
  content: string;
  createdAt: string;
};

export type LocalData = {
  version: 1;
  accounts: LocalAccount[];
  tasks: LocalTask[];
  notes: LocalNote[];
  /** account id -> point id -> collected timestamp in milliseconds */
  mapProgress: Record<string, Record<string, number>>;
};

export type ImportPreview = {
  accounts: ParsedAccount[];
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

function emptyData(): LocalData {
  return { version: 1, accounts: [], tasks: [], notes: [], mapProgress: {} };
}

function storage(): Storage {
  if (typeof window === "undefined") throw new Error("Bộ nhớ trình duyệt chưa sẵn sàng.");
  try {
    return window.localStorage;
  } catch {
    throw new Error("Trình duyệt đang chặn localStorage. Hãy cho phép lưu dữ liệu trang web.");
  }
}

function publish(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(LOCAL_CHANGE_EVENT));
}

function saveData(data: LocalData): void {
  try {
    storage().setItem(LOCAL_DATA_KEY, JSON.stringify(data));
  } catch (error) {
    if (error instanceof DOMException && (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED")) {
      throw new Error("Bộ nhớ trình duyệt đã đầy. Hãy xuất bản sao lưu và dọn dữ liệu trước khi lưu tiếp.");
    }
    throw error instanceof Error ? error : new Error("Không thể lưu vào localStorage.");
  }
  publish();
}

/** Never replace corrupt data with an empty state: the user can still recover it manually. */
export function readLocalData(): LocalData {
  let raw: string | null;
  try {
    raw = storage().getItem(LOCAL_DATA_KEY);
  } catch {
    throw new Error("Không đọc được localStorage. Kiểm tra quyền lưu dữ liệu trong trình duyệt.");
  }
  if (!raw) return emptyData();
  try {
    const data = JSON.parse(raw) as LocalData;
    if (data.version !== 1 || !Array.isArray(data.accounts) || !Array.isArray(data.tasks) || !Array.isArray(data.notes) || !data.mapProgress || typeof data.mapProgress !== "object") {
      throw new Error("invalid");
    }
    return data;
  } catch {
    throw new Error("Dữ liệu localStorage không hợp lệ. Dữ liệu cũ chưa bị xóa; hãy khôi phục từ bản sao lưu.");
  }
}

function nextId(rows: Array<{ id: number }>): number {
  // Do not recycle deleted account IDs: map progress and routes belong to a profile.
  return Math.max(Date.now(), rows.reduce((max, row) => Math.max(max, row.id), 0) + 1);
}

function accountFor(data: LocalData, id: number): LocalAccount {
  const account = data.accounts.find((item) => item.id === id);
  if (!account) throw new Error("Không tìm thấy tài khoản.");
  return account;
}

function makeAccount(id: number, label: string, meta?: ParsedAccount): LocalAccount {
  return {
    id,
    label,
    email: meta?.email ?? "",
    password: meta?.password ?? "",
    reputation: meta?.reputation ?? 0,
    reputationName: meta?.reputationName ?? "Danh Vọng",
    buddy: meta?.buddy ?? "",
    questStatus: meta?.questStatus ?? "",
    notes: "",
    active: true,
    createdAt: new Date().toISOString(),
  };
}

function applyMetadata(account: LocalAccount, meta: ParsedAccount): void {
  if (meta.email !== undefined) account.email = meta.email;
  if (meta.password !== undefined) account.password = meta.password;
  if (meta.reputation !== undefined) account.reputation = meta.reputation;
  if (meta.reputationName !== undefined) account.reputationName = meta.reputationName;
  if (meta.buddy !== undefined) account.buddy = meta.buddy;
  if (meta.questStatus !== undefined) account.questStatus = meta.questStatus;
}

export function createAccount(label: string): LocalAccount {
  const name = label.trim();
  if (!name) throw new Error("Tên tài khoản không được để trống.");
  const data = readLocalData();
  if (data.accounts.some((account) => account.label.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    throw new Error("Tên tài khoản đã tồn tại.");
  }
  const account = makeAccount(nextId(data.accounts), name);
  data.accounts.push(account);
  saveData(data);
  return account;
}

export function updateAccount(id: number, patch: Record<string, unknown>): void {
  const data = readLocalData();
  const account = accountFor(data, id);
  if (typeof patch.label === "string" && patch.label.trim()) {
    const name = patch.label.trim();
    if (data.accounts.some((other) => other.id !== id && other.label.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      throw new Error("Tên tài khoản đã tồn tại.");
    }
    account.label = name;
  }
  for (const key of ["email", "password", "buddy", "questStatus", "notes"] as const) {
    if (typeof patch[key] === "string") account[key] = patch[key] as string;
  }
  if (typeof patch.reputation === "number" && Number.isFinite(patch.reputation) && patch.reputation >= 0) {
    account.reputation = Math.round(patch.reputation);
  }
  if (typeof patch.active === "boolean") account.active = patch.active;
  if (patch.resetTasks === true) {
    for (const task of data.tasks) if (task.accountId === id) task.done = false;
  }
  saveData(data);
}

export function deleteAccount(id: number): void {
  const data = readLocalData();
  accountFor(data, id);
  data.accounts = data.accounts.filter((account) => account.id !== id);
  data.tasks = data.tasks.filter((task) => task.accountId !== id);
  data.notes = data.notes.map((note) => (note.accountId === id ? { ...note, accountId: null } : note));
  delete data.mapProgress[String(id)];
  saveData(data);
}

export function updateTask(id: number, patch: Record<string, unknown>): void {
  const data = readLocalData();
  const task = data.tasks.find((item) => item.id === id);
  if (!task) throw new Error("Không tìm thấy việc.");
  if (typeof patch.done === "boolean") task.done = patch.done;
  if (typeof patch.subject === "string" && patch.subject.trim()) task.subject = patch.subject.trim();
  for (const field of ["fromLevel", "toLevel", "rarity"] as const) {
    const value = patch[field];
    if (value === undefined) continue;
    if (value === null) {
      task[field] = null;
      continue;
    }
    const max = field === "rarity" ? 5 : task.subjectType === "talent" ? 15 : 90;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > max) {
      throw new Error(`Giá trị ${field === "rarity" ? "độ hiếm" : "cấp"} phải từ 1 đến ${max}.`);
    }
    task[field] = value;
  }
  saveData(data);
}

export function deleteTask(id: number): void {
  const data = readLocalData();
  if (!data.tasks.some((task) => task.id === id)) throw new Error("Không tìm thấy việc.");
  data.tasks = data.tasks.filter((task) => task.id !== id);
  saveData(data);
}

/** Add a free-text quest directly, without passing it through the import parser. */
export function createPlainQuest(accountId: number, title: string): void {
  const subject = title.trim().replace(/\s+/g, " ");
  if (!subject) throw new Error("Tên quest không được để trống.");
  const data = readLocalData();
  accountFor(data, accountId);
  data.tasks.push({
    id: nextId(data.tasks),
    accountId,
    subjectType: "quest",
    subject,
    rawLine: subject,
    fromLevel: null,
    toLevel: null,
    rarity: null,
    done: false,
    createdAt: new Date().toISOString(),
  });
  saveData(data);
}

export function createNote(content: string, accountId: number | null): void {
  const text = content.trim();
  if (!text) throw new Error("Ghi chú không được để trống.");
  const data = readLocalData();
  if (accountId !== null) accountFor(data, accountId);
  data.notes.push({ id: nextId(data.notes), accountId, content: text, createdAt: new Date().toISOString() });
  saveData(data);
}

export function deleteNote(id: number): void {
  const data = readLocalData();
  if (!data.notes.some((note) => note.id === id)) throw new Error("Không tìm thấy ghi chú.");
  data.notes = data.notes.filter((note) => note.id !== id);
  saveData(data);
}

function taskKey(task: Pick<LocalTask, "accountId" | "subjectType" | "subject" | "fromLevel" | "toLevel" | "rarity">): string {
  const display = evaluateTask({ ...task, id: 0, done: false }).display.displayName;
  return `${task.accountId}|${task.subjectType}|${normKey(display)}|${task.fromLevel ?? ""}|${task.toLevel ?? ""}`;
}

export function previewImport(text: string): ImportPreview {
  if (!text.trim()) throw new Error("Nội dung trống.");
  const parsed = parseInput(text);
  return {
    accounts: parsed.accounts,
    skipped: parsed.skipped,
    tasks: parsed.tasks.map((task, index) => {
      const display = evaluateTask({
        id: index,
        subjectType: task.subjectType,
        subject: task.subject,
        fromLevel: task.fromLevel ?? null,
        toLevel: task.toLevel ?? null,
        rarity: task.rarity ?? null,
        done: task.done ?? false,
      }).display;
      return {
        label: task.label,
        subjectType: task.subjectType,
        subject: task.subject,
        fromLevel: task.fromLevel ?? null,
        toLevel: task.toLevel ?? null,
        rarity: display.rarity,
        icon: display.icon,
        matched: display.matched,
        done: task.done ?? false,
      };
    }),
  };
}

export function importTasks(text: string, accountId?: number): {
  accounts: number;
  tasksAdded: number;
  duplicates: number;
  skipped: string[];
  unmatched: string[];
} {
  if (!text.trim()) throw new Error("Nội dung trống.");
  const parsed = parseInput(text);
  const data = readLocalData();
  if (accountId !== undefined) accountFor(data, accountId);
  let nextAccountId = nextId(data.accounts);
  let nextTaskId = nextId(data.tasks);

  if (accountId === undefined) {
    for (const metadata of parsed.accounts) {
      let account = data.accounts.find((item) => item.label.toLocaleLowerCase() === metadata.label.toLocaleLowerCase());
      if (account) applyMetadata(account, metadata);
      else {
        account = makeAccount(nextAccountId++, metadata.label, metadata);
        data.accounts.push(account);
      }
    }
  }

  const seen = new Set(data.tasks.map(taskKey));
  let tasksAdded = 0;
  let duplicates = 0;
  const unmatched: string[] = [];
  for (const parsedTask of parsed.tasks) {
    let account: LocalAccount | undefined;
    if (accountId !== undefined) account = accountFor(data, accountId);
    else {
      const label = parsedTask.label ?? "Chưa gán";
      account = data.accounts.find((item) => item.label.toLocaleLowerCase() === label.toLocaleLowerCase());
      if (!account) {
        account = makeAccount(nextAccountId++, label);
        data.accounts.push(account);
      }
    }
    const task: LocalTask = {
      id: nextTaskId,
      accountId: account.id,
      subjectType: parsedTask.subjectType,
      subject: parsedTask.subject,
      rawLine: parsedTask.rawLine,
      fromLevel: parsedTask.fromLevel ?? null,
      toLevel: parsedTask.toLevel ?? null,
      rarity: parsedTask.rarity ?? null,
      done: parsedTask.done ?? false,
      createdAt: new Date().toISOString(),
    };
    const key = taskKey(task);
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    const display = evaluateTask(task).display;
    task.rarity = display.rarity ?? task.rarity;
    if (!display.matched && ["character", "weapon", "talent"].includes(task.subjectType)) unmatched.push(task.subject);
    data.tasks.push(task);
    tasksAdded++;
    nextTaskId++;
  }
  saveData(data);
  return { accounts: parsed.accounts.length, tasksAdded, duplicates, skipped: parsed.skipped, unmatched };
}

export function getMapProgress(accountId: number): Record<number, number> {
  return { ...(readLocalData().mapProgress[String(accountId)] ?? {}) };
}

export function setMapProgress(accountId: number, pointIds: number[], collected: boolean): Record<number, number> {
  const data = readLocalData();
  if (accountId !== 0) accountFor(data, accountId);
  const key = String(accountId);
  const current = { ...(data.mapProgress[key] ?? {}) };
  const now = Date.now();
  for (const id of new Set(pointIds)) {
    if (!Number.isInteger(id) || id <= 0) continue;
    if (collected) current[String(id)] = now;
    else delete current[String(id)];
  }
  data.mapProgress[key] = current;
  saveData(data);
  return current;
}

export function resetMapProgress(accountId: number): void {
  const data = readLocalData();
  if (accountId !== 0) accountFor(data, accountId);
  delete data.mapProgress[String(accountId)];
  saveData(data);
}

function localDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Calculate the exact same derived dashboard that the previous server returned. */
export function getLocalDashboard(startDate: string, resinBudget: number) {
  const data = readLocalData();
  const start = /^\d{4}-\d{2}-\d{2}$/.test(startDate) && !Number.isNaN(Date.parse(`${startDate}T00:00:00Z`)) ? startDate : localDate();
  const budget = Number.isFinite(resinBudget) && resinBudget > 0 ? Math.min(Math.round(resinBudget), 100000) : 160;
  const activeEvaluations: ReturnType<typeof evaluateTask>[] = [];
  const activeTasks: LocalTask[] = [];
  const accounts = data.accounts.map((account) => {
    const own = data.tasks.filter((task) => task.accountId === account.id);
    const evaluated = own.map(evaluateTask);
    if (account.active) {
      activeEvaluations.push(...evaluated);
      activeTasks.push(...own);
    }
    return {
      ...account,
      tasks: own.map((task, index) => ({ ...task, display: evaluated[index].display })),
      doneCount: own.filter((task) => task.done).length,
      totalCount: own.length,
      need: sumNeeds(evaluated.map((item) => item.need)),
      farmPlan: buildAccountFarmPlan(evaluated, own),
    };
  });
  const active = accounts.filter((account) => account.active);
  return {
    generatedAt: new Date().toISOString(),
    startDate: start,
    resinBudget: budget,
    coreIcons: {
      mora: uiIconUrl("UI_ItemIcon_202"),
      heroWit: uiIconUrl("UI_ItemIcon_104003"),
      crown: uiIconUrl("UI_ItemIcon_104319"),
    },
    accounts,
    notes: data.notes,
    totals: sumNeeds(active.map((account) => account.need)),
    combinedFarmPlan: buildAccountFarmPlan(activeEvaluations, activeTasks),
    plan: buildPlan(active.map((account) => ({ label: account.label, farmPlan: account.farmPlan })), start, budget, 7),
  };
}

export type LocalBackup = {
  format: typeof BACKUP_FORMAT;
  version: 1;
  exportedAt: string;
  data: LocalData;
  ui: Record<string, string>;
};

export function createBackup(): LocalBackup {
  const ui: Record<string, string> = {};
  const ls = storage();
  for (const key of UI_KEYS) {
    const value = ls.getItem(key);
    if (value !== null) ui[key] = value;
  }
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data: readLocalData(), ui };
}

type UnknownRecord = Record<string, unknown>;
const object = (value: unknown): UnknownRecord | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as UnknownRecord) : null;
const text = (value: unknown, fallback = "") => (typeof value === "string" ? value : fallback);
const positiveId = (value: unknown): number | null => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
const dateText = (value: unknown) => {
  const date = typeof value === "string" || typeof value === "number" ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
};
const nullableLevel = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 90) throw new Error("Tệp sao lưu có cấp không hợp lệ.");
  return n;
};

/** Accept a local backup, a legacy dashboard JSON export, or a migration-script export. */
function normalizeBackup(input: unknown): { data: LocalData; ui: Record<string, string> } {
  const root = object(input);
  if (!root) throw new Error("Tệp JSON không đúng định dạng.");
  if (root.format === BACKUP_FORMAT && root.version !== BACKUP_VERSION) throw new Error("Phiên bản bản sao lưu chưa được hỗ trợ.");
  const source = object(root.data) ?? root;
  if (!Array.isArray(source.accounts) || !Array.isArray(source.notes)) {
    throw new Error("Tệp sao lưu phải có danh sách tài khoản và ghi chú.");
  }
  const sourceAccounts = source.accounts;
  const accounts: LocalAccount[] = [];
  const accountIds = new Set<number>();
  const labels = new Set<string>();
  for (const value of sourceAccounts) {
    const row = object(value);
    const id = positiveId(row?.id);
    const label = text(row?.label).trim();
    if (!row || id === null || !label || accountIds.has(id) || labels.has(label.toLocaleLowerCase())) {
      throw new Error("Tệp sao lưu có tài khoản thiếu ID/tên hoặc bị trùng.");
    }
    accountIds.add(id);
    labels.add(label.toLocaleLowerCase());
    accounts.push({
      id,
      label,
      email: text(row.email),
      password: text(row.password),
      reputation: typeof row.reputation === "number" && Number.isFinite(row.reputation) ? row.reputation : 0,
      reputationName: text(row.reputationName, "Danh Vọng"),
      buddy: text(row.buddy),
      questStatus: text(row.questStatus),
      notes: text(row.notes),
      active: typeof row.active === "boolean" ? row.active : true,
      createdAt: dateText(row.createdAt),
    });
  }

  let taskInput: unknown[];
  if (Array.isArray(source.tasks)) taskInput = source.tasks;
  else {
    // Older dashboard exports nest tasks inside each account. Do not silently
    // accept a malformed backup that would discard all existing tasks.
    if (!sourceAccounts.every((value) => Array.isArray(object(value)?.tasks))) {
      throw new Error("Tệp sao lưu thiếu danh sách nhiệm vụ.");
    }
    taskInput = sourceAccounts.flatMap((value) => {
      const row = object(value);
      return Array.isArray(row?.tasks) ? row.tasks.map((task) => ({ ...object(task), accountId: row?.id })) : [];
    });
  }
  const tasks: LocalTask[] = [];
  const taskIds = new Set<number>();
  for (const value of taskInput) {
    const row = object(value);
    const id = positiveId(row?.id);
    const accountId = positiveId(row?.accountId);
    const subject = text(row?.subject).trim();
    if (!row || id === null || accountId === null || !accountIds.has(accountId) || !subject || taskIds.has(id)) {
      throw new Error("Tệp sao lưu có việc thiếu dữ liệu, trùng ID hoặc tham chiếu tài khoản không tồn tại.");
    }
    taskIds.add(id);
    tasks.push({
      id,
      accountId,
      subjectType: text(row.subjectType, "other"),
      subject,
      rawLine: text(row.rawLine, subject),
      fromLevel: nullableLevel(row.fromLevel),
      toLevel: nullableLevel(row.toLevel),
      rarity: nullableLevel(row.rarity),
      done: row.done === true,
      createdAt: dateText(row.createdAt),
    });
  }
  const notes: LocalNote[] = [];
  const noteIds = new Set<number>();
  for (const value of source.notes) {
    const row = object(value);
    const id = positiveId(row?.id);
    const content = text(row?.content);
    const accountId = row?.accountId == null ? null : positiveId(row.accountId);
    if (!row || id === null || !content.trim() || noteIds.has(id) ||
        (row.accountId != null && accountId === null) ||
        (accountId !== null && !accountIds.has(accountId))) {
      throw new Error("Tệp sao lưu có ghi chú không hợp lệ.");
    }
    noteIds.add(id);
    notes.push({ id, accountId, content, createdAt: dateText(row.createdAt) });
  }
  const mapProgress: LocalData["mapProgress"] = {};
  if (Array.isArray(source.mapProgress)) {
    for (const value of source.mapProgress) {
      const row = object(value);
      const accountId = Number(row?.accountId);
      const pointId = positiveId(row?.pointId);
      const stamp = new Date(text(row?.collectedAt)).getTime();
      if (Number.isInteger(accountId) && (accountId === 0 || accountIds.has(accountId)) && pointId && Number.isFinite(stamp)) {
        (mapProgress[String(accountId)] ??= {})[String(pointId)] = stamp;
      }
    }
  } else {
    const progress = object(source.mapProgress);
    if (progress) {
      for (const [accountKey, value] of Object.entries(progress)) {
        const accountId = Number(accountKey);
        const points = object(value);
        if (!points || !Number.isInteger(accountId) || (accountId !== 0 && !accountIds.has(accountId))) continue;
        const result: Record<string, number> = {};
        for (const [pointKey, timestamp] of Object.entries(points)) {
          const pointId = positiveId(pointKey);
          const stamp = typeof timestamp === "number" ? timestamp : new Date(text(timestamp)).getTime();
          if (pointId && Number.isFinite(stamp) && stamp > 0) result[String(pointId)] = stamp;
        }
        mapProgress[String(accountId)] = result;
      }
    }
  }
  const ui: Record<string, string> = {};
  const uiInput = object(root.ui);
  if (uiInput) for (const key of UI_KEYS) if (typeof uiInput[key] === "string") ui[key] = uiInput[key] as string;
  return { data: { version: 1, accounts, tasks, notes, mapProgress }, ui };
}

export function restoreBackup(input: unknown): { accounts: number; tasks: number; notes: number; points: number } {
  // Validate the complete file before touching the current local data.
  const { data, ui } = normalizeBackup(input);
  const ls = storage();
  const oldData = ls.getItem(LOCAL_DATA_KEY);
  const oldUi = new Map(UI_KEYS.map((key) => [key, ls.getItem(key)]));
  try {
    ls.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
    for (const key of UI_KEYS) if (ui[key] !== undefined) ls.setItem(key, ui[key]);
  } catch (error) {
    try {
      if (oldData === null) ls.removeItem(LOCAL_DATA_KEY);
      else ls.setItem(LOCAL_DATA_KEY, oldData);
      for (const [key, value] of oldUi) {
        if (value === null) ls.removeItem(key);
        else ls.setItem(key, value);
      }
    } catch { /* preserve whatever the browser still has */ }
    throw error instanceof Error ? error : new Error("Không thể khôi phục bản sao lưu.");
  }
  publish();
  return {
    accounts: data.accounts.length,
    tasks: data.tasks.length,
    notes: data.notes.length,
    points: Object.values(data.mapProgress).reduce((sum, points) => sum + Object.keys(points).length, 0),
  };
}