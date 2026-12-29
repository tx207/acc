// Thu nhỏ icon nhãn bản đồ về 64x64 PNG (giảm từ ~70MB xuống vài MB) và cập nhật phần mở rộng trong labels.json
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ICON_DIR = "public/map/icons";
const FILES = ["public/map/labels.json", "src/data/map-labels.json"];
const SIZE = 64;

const files = fs.readdirSync(ICON_DIR);
let before = 0;
let after = 0;
let converted = 0;

for (const f of files) {
  const full = path.join(ICON_DIR, f);
  const ext = path.extname(f).toLowerCase();
  const id = path.basename(f, ext);
  const stat = fs.statSync(full);
  before += stat.size;
  // Đã nhỏ & là png thì giữ nguyên
  if (ext === ".png" && stat.size < 12_000) {
    after += stat.size;
    continue;
  }
  try {
    const out = path.join(ICON_DIR, `${id}.png`);
    const buf = await sharp(full, { animated: false })
      .resize(SIZE, SIZE, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png({ compressionLevel: 9, palette: true })
      .toBuffer();
    if (ext !== ".png") fs.unlinkSync(full);
    fs.writeFileSync(out, buf);
    after += buf.length;
    converted++;
  } catch (e) {
    console.error("Lỗi icon", f, e.message);
    after += stat.size;
  }
}

for (const file of FILES) {
  const json = JSON.parse(fs.readFileSync(file, "utf-8"));
  for (const l of Object.values(json.labels)) {
    if (l.e) l.e = "png";
  }
  fs.writeFileSync(file, JSON.stringify(json));
}

console.log(
  `Đã xử lý ${files.length} icon (${converted} chuyển đổi). ${(before / 1048576).toFixed(1)}MB -> ${(after / 1048576).toFixed(1)}MB`,
);