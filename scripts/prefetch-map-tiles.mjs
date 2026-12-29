// Tải tile vào public/map/tiles để đóng gói website tĩnh và dùng offline.
// node scripts/prefetch-map-tiles.mjs -4 0    # các mức zoom của toàn bản đồ
// Chạy lại sau khi cập nhật map/meta.json; tệp đã có được giữ nguyên.
import fs from "node:fs";
import path from "node:path";

const meta = JSON.parse(fs.readFileSync("public/map/meta.json", "utf-8"));
const minZ = Number(process.argv[2] ?? -4);
const maxZ = Number(process.argv[3] ?? -2);
const [px, py] = meta.padding;
const [cw, ch] = meta.originalSize;
// Tệp tĩnh: hoạt động cả khi xuất website không có server Next.js.
const root = path.join("public", "map", "tiles", meta.mapVersion);

const jobs = [];
for (let z = minZ; z <= maxZ; z++) {
  const span = 256 * 2 ** -z; // số pixel gốc mà 1 tile phủ
  const x0 = Math.floor(px / span);
  const x1 = Math.floor((px + cw) / span);
  const y0 = Math.floor(py / span);
  const y1 = Math.floor((py + ch) / span);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push({ z, x, y });
}

console.log(`Cần xử lý ${jobs.length} tile (zoom ${minZ}..${maxZ})`);
let done = 0;
let fetched = 0;
let failed = 0;
let bytes = 0;

async function one({ z, x, y }) {
  const file = path.join(root, String(z), `${x}_${y}.webp`);
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return;
  const url = `${meta.tileBase}${meta.mapId}/${meta.mapVersion}/${x}_${y}_${z < 0 ? "N" : "P"}${Math.abs(z)}.webp`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (GenshinFarmManager/3.0)" } });
      if (!res.ok) throw new Error(String(res.status));
      const buf = Buffer.from(await res.arrayBuffer());
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, buf);
      fetched++;
      bytes += buf.length;
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  failed++;
}

const queue = [...jobs];
async function worker() {
  while (queue.length) {
    await one(queue.shift());
    done++;
    if (done % 200 === 0) console.log(`  ${done}/${jobs.length}`);
  }
}
await Promise.all(Array.from({ length: 12 }, worker));
console.log(`Xong: tải mới ${fetched} tile (${(bytes / 1048576).toFixed(1)}MB), lỗi ${failed}.`);