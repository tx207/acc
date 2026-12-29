// Đóng gói toạ độ điểm bản đồ thành file nhị phân để nạp nhanh hơn JSON.
//   public/map/points.bin
// Bố cục Int32:
//   [0]              = số nhãn
//   2 số / nhãn      = labelId, số điểm
//   sau đó           = các bộ ba (pointId, x, y) nối tiếp theo thứ tự nhãn
import fs from "node:fs";

const src = JSON.parse(fs.readFileSync("public/map/points.json", "utf-8")).labels;
const entries = Object.entries(src).filter(([, v]) => Array.isArray(v) && v.length > 0);

const counts = entries.map(([, v]) => v.length);
const totalPoints = counts.reduce((a, b) => a + b, 0);
const header = 1 + entries.length * 2;
const buf = new Int32Array(header + totalPoints * 3);

let h = 0;
buf[h++] = entries.length;
for (const [id, c] of zip(entries, counts)) {
  buf[h++] = Number(id);
  buf[h++] = c;
}
let d = h;
for (const [, list] of entries) {
  for (const p of list) {
    buf[d++] = p[0];
    buf[d++] = p[1];
    buf[d++] = p[2];
  }
}

function* zip(a, b) {
  for (let i = 0; i < a.length; i++) yield [a[i][0], b[i]];
}

fs.writeFileSync("public/map/points.bin", Buffer.from(buf.buffer));
const kb = (buf.byteLength / 1024).toFixed(0);
console.log(`points.bin: ${entries.length} nhãn · ${totalPoints} điểm · ${kb}KB (JSON ${(fs.statSync("public/map/points.json").size / 1024).toFixed(0)}KB)`);