#!/usr/bin/env node
// End-to-end smoke test of a previously built static site. Requires Playwright Chromium.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const port = 41785;
const origin = `http://127.0.0.1:${port}`;
const key = "genshin-farm-local-v1";
const env = { ...process.env };
delete env.DATABASE_URL;
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", "out"], {
  env,
  stdio: "ignore",
});
let browser;
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "gf-static-e2e-"));
const fails = [];
const requests = [];

async function waitForServer() {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(`${origin}/map/meta.json`)).ok) return;
    } catch { /* starting */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Static test server did not start.");
}

try {
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  const page = await context.newPage();
  page.on("pageerror", (error) => fails.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") fails.push(`console: ${message.text()}`);
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/")) requests.push(`${request.method()} ${url.pathname}`);
  });
  // The static site must not rely on remote assets or network services.
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === "http:" && url.hostname === "127.0.0.1" && url.port === String(port)) return route.continue();
    if (url.protocol === "data:" || url.protocol === "blob:") return route.continue();
    return route.abort();
  });

  const readStore = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), key);
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await page.getByText("Lưu trên máy").waitFor();
  await page.getByRole("button", { name: "Nhập liệu", exact: true }).click();
  const input = [
    "Quest 42: 123 Danh Vọng - @Test Đã nhận",
    "Nâng Xiao Level 80 -> 90.",
    "Nâng Thiên Phú Raiden từ 2-2-2 lên 6-6-6.",
    "Quest 42: example@example.com example-pass",
  ].join("\n");
  await page.locator("textarea").first().fill(input);
  await page.getByRole("button", { name: "Xem trước nhận diện" }).click();
  await page.getByText("Thiên Phú Raiden Shogun - Thường").waitFor();
  await page.getByRole("button", { name: "Lưu trên thiết bị" }).click();
  await page.getByRole("heading", { name: "Quest 42", exact: true }).waitFor();
  let data = await readStore();
  assert.equal(data.accounts.length, 1);
  assert.equal(data.tasks.length, 4);
  assert.equal(data.accounts[0].email, "example@example.com");
  const accountId = data.accounts[0].id;

  // Importing the same text again must not duplicate tasks.
  await page.getByRole("button", { name: "Nhập liệu", exact: true }).click();
  await page.locator("textarea").first().fill(input);
  await page.getByRole("button", { name: "Lưu trên thiết bị" }).click();
  assert.equal((await readStore()).tasks.length, 4);
  await page.getByRole("button", { name: "Tài khoản & Cần farm", exact: true }).click();

  // Toggle a task and save a note, then ensure both survive a reload.
  const taskRows = page.locator("div.divide-y.divide-slate-100.rounded.border.border-slate-200 > div");
  await taskRows.first().locator('input[type="checkbox"]').check();
  await page.waitForTimeout(100);
  data = await readStore();
  assert.equal(data.tasks[0].done, true);
  await page.getByRole("button", { name: "Ghi chú", exact: true }).click();
  await page.locator("textarea").fill("Ghi chú lưu cục bộ");
  await page.getByRole("button", { name: "Lưu ghi chú" }).click();
  await page.getByText("Ghi chú lưu cục bộ").waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Quest 42", exact: true }).waitFor();
  data = await readStore();
  assert.equal(data.notes.length, 1);
  assert.equal(data.tasks[0].done, true);
  await taskRows.first().locator('input[type="checkbox"]').uncheck();
  await page.waitForTimeout(100);

  // Build a route and mark a map point as collected for this account.
  await page.getByRole("button", { name: "Bản đồ", exact: true }).click();
  await page.locator("aside select").first().waitFor();
  await page.waitForFunction(() => !document.querySelector("aside")?.innerText.includes("Đang nạp bản đồ"));
  await page.locator("aside select").first().selectOption(String(accountId));
  await page.locator("aside button", { hasText: "Tuyến (" }).click();
  await page.locator("aside select").nth(2).selectOption("all");
  await page.getByRole("button", { name: "Đặc sản", exact: true }).click();
  await page.getByRole("button", { name: "Chi tiết", exact: true }).first().waitFor();
  await page.getByRole("button", { name: "Chi tiết", exact: true }).first().click();
  const routeDetails = page.locator("aside div.max-h-72").first();
  await routeDetails.locator('input[type="checkbox"]').first().check();
  await page.waitForTimeout(300);
  data = await readStore();
  assert.equal(Object.keys(data.mapProgress[String(accountId)]).length, 1);
  assert.ok(await page.evaluate(() => Boolean(localStorage.getItem("gf-map-trips-v3"))));
  const renderedTiles = await page.locator('img[src*="/map/tiles/"]').count();
  assert.ok(renderedTiles > 0, "map should load static tiles");

  // Export, then try a bad backup: the original data must remain untouched.
  await page.getByRole("button", { name: "Cài đặt & App", exact: true }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Xuất bản sao lưu JSON" }).click();
  const download = await downloadPromise;
  const backupPath = path.join(tmp, "backup.json");
  await download.saveAs(backupPath);
  const backup = JSON.parse(await fs.readFile(backupPath, "utf8"));
  assert.equal(backup.format, "genshin-farm-local-backup");
  assert.equal(backup.data.accounts.length, 1);
  assert.equal(Object.keys(backup.data.mapProgress[String(accountId)]).length, 1);
  assert.ok(backup.ui["gf-map-trips-v3"]);
  const beforeInvalid = JSON.stringify(await readStore());
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator('input[aria-label="Chọn tệp sao lưu JSON"]').setInputFiles({ name: "invalid.json", mimeType: "application/json", buffer: Buffer.from('{"accounts":"bad"}') });
  await page.getByRole("status").getByText(/Không khôi phục được/).waitFor();
  assert.equal(JSON.stringify(await readStore()), beforeInvalid);

  // Delete the account, then restore the downloaded backup.
  await page.getByRole("button", { name: "Tài khoản & Cần farm", exact: true }).click();
  await page.getByRole("button", { name: "Sửa acc" }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Xóa acc", exact: true }).click();
  await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).accounts.length === 0, key);
  await page.getByRole("button", { name: "Cài đặt & App", exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  const restoredPageLoad = page.waitForEvent("load");
  await page.locator('input[aria-label="Chọn tệp sao lưu JSON"]').setInputFiles(backupPath);
  await restoredPageLoad;
  await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).accounts.length === 1, key);
  data = await readStore();
  assert.equal(data.tasks.length, 4);
  assert.equal(data.notes.length, 1);
  assert.equal(Object.keys(data.mapProgress[String(accountId)]).length, 1);
  await page.getByRole("button", { name: "Bản đồ", exact: true }).click();
  await page.locator("aside button", { hasText: "Tuyến (1)" }).waitFor();

  // Legacy dashboard exports (tasks nested under accounts) also import correctly.
  const legacy = {
    accounts: [{ ...backup.data.accounts[0], tasks: backup.data.tasks }],
    notes: backup.data.notes,
  };
  await page.getByRole("button", { name: "Cài đặt & App", exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  const legacyPageLoad = page.waitForEvent("load");
  await page.locator('input[aria-label="Chọn tệp sao lưu JSON"]').setInputFiles({
    name: "legacy-dashboard.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(legacy)),
  });
  await legacyPageLoad;
  data = await readStore();
  assert.equal(data.accounts.length, 1);
  assert.equal(data.tasks.length, 4);
  assert.equal(data.notes.length, 1);

  // The optional PostgreSQL migration export also retains collected map points.
  const legacyExport = {
    format: "genshin-farm-legacy-export",
    version: 1,
    accounts: backup.data.accounts,
    tasks: backup.data.tasks,
    notes: backup.data.notes,
    mapProgress: [{ accountId, pointId: 98765, collectedAt: new Date().toISOString() }],
  };
  await page.getByRole("button", { name: "Cài đặt & App", exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  const migrationLoad = page.waitForEvent("load");
  await page.locator('input[aria-label="Chọn tệp sao lưu JSON"]').setInputFiles({
    name: "legacy-export.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(legacyExport)),
  });
  await migrationLoad;
  data = await readStore();
  assert.ok(data.mapProgress[String(accountId)]["98765"]);

  assert.deepEqual(requests, [], `Unexpected runtime API requests: ${requests.join(", ")}`);
  assert.deepEqual(fails, [], `Browser errors: ${fails.join("; ")}`);
  console.log(`OK: static app without DATABASE_URL; import, CRUD, reload, ${renderedTiles} local tiles, map progress, route persistence, backup/restore, legacy dashboard import.`);
  await context.close();
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
  await fs.rm(tmp, { recursive: true, force: true });
}