#!/usr/bin/env node
// Optional one-time migration from the old PostgreSQL version to a JSON backup.
// The website itself never loads this file and never needs DATABASE_URL.
import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { boolean, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Không tìm thấy DATABASE_URL của bản cũ. Nếu đã có JSON từ dashboard cũ, hãy khôi phục trực tiếp trong web mới.");
  process.exit(1);
}

const accounts = pgTable("accounts", {
  id: integer("id"),
  label: text("label"),
  email: text("email"),
  password: text("password"),
  reputation: integer("reputation"),
  reputationName: text("reputation_name"),
  buddy: text("buddy"),
  questStatus: text("quest_status"),
  notes: text("notes"),
  active: boolean("active"),
  createdAt: timestamp("created_at", { withTimezone: true }),
});
const tasks = pgTable("tasks", {
  id: integer("id"),
  accountId: integer("account_id"),
  subjectType: text("subject_type"),
  subject: text("subject"),
  rawLine: text("raw_line"),
  fromLevel: integer("from_level"),
  toLevel: integer("to_level"),
  rarity: integer("rarity"),
  done: boolean("done"),
  createdAt: timestamp("created_at", { withTimezone: true }),
});
const notes = pgTable("notes", {
  id: integer("id"),
  accountId: integer("account_id"),
  content: text("content"),
  createdAt: timestamp("created_at", { withTimezone: true }),
});
const mapProgress = pgTable("map_progress", {
  id: integer("id"),
  accountId: integer("account_id"),
  pointId: integer("point_id"),
  collectedAt: timestamp("collected_at", { withTimezone: true }),
});

const destination = path.resolve(process.argv[2] || "genshin-farm-legacy-backup.json");
const pool = new pg.Pool({ connectionString });
const db = drizzle(pool);
try {
  const [accountRows, taskRows, noteRows] = await Promise.all([
    db.select().from(accounts),
    db.select().from(tasks),
    db.select().from(notes),
  ]);
  let pointRows = [];
  try {
    pointRows = await db.select().from(mapProgress);
  } catch (error) {
    // Older releases did not have the map_progress table.
    if (error?.cause?.code !== "42P01" && error?.code !== "42P01") throw error;
  }
  const backup = {
    format: "genshin-farm-legacy-export",
    version: 1,
    exportedAt: new Date().toISOString(),
    accounts: accountRows,
    tasks: taskRows,
    notes: noteRows,
    mapProgress: pointRows,
  };
  await fs.writeFile(destination, JSON.stringify(backup, null, 2), { encoding: "utf8", mode: 0o600, flag: "wx" });
  console.log(`Đã xuất ${accountRows.length} tài khoản, ${taskRows.length} việc, ${noteRows.length} ghi chú và ${pointRows.length} điểm bản đồ.`);
  console.log(`Tệp: ${destination}`);
  console.log("Tệp chứa mật khẩu dạng văn bản. Chỉ lưu/chuyển ở nơi an toàn.");
} catch (error) {
  console.error(`Không xuất được dữ liệu cũ: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}