// scripts/thumbs.mjs — sinh ảnh bìa THU NHỎ (600px) từ ảnh 1200px đã có.
//
// Chạy: node scripts/thumbs.mjs           (sinh/cập nhật thumbnail)
//       node scripts/thumbs.mjs --check   (chỉ kiểm đã đủ chưa, exit 1 nếu thiếu)
//
// VÌ SAO: ảnh bìa đang 109 KB trung bình (tổng 52,2 MB cho 490 file) — gấp
// ~4,5 lần everon cùng loại site. Nhưng thẻ sản phẩm chỉ hiện 600×600
// (`loading="lazy"` đã bật). Tải 1200px cho một ô 600px là lãng phí: đo trên
// 20 ảnh mẫu, thumbnail 600px q68 nhẹ hơn **73%** (53 MB → 14 MB).
//
// CÁCH LÀM: ffmpeg cắt từ chính file 1200px đã có trong docs/ — KHÔNG tải
// lại từ mạng, không phụ thuộc images.mjs. Nhờ vậy chạy được bất cứ lúc nào,
// kể cả khi nguồn không truy cập được.
//
// QUAN TRỌNG: ảnh gốc 1200px vẫn giữ nguyên cho trang chi tiết (lightbox,
// gallery). Chỉ thêm file phụ cạnh nó, không thay thế.

import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = resolve(join(dirname(fileURLToPath(import.meta.url)), ".."));
const DOCS = join(root, "docs");
const SRC = join(root, "src");
const CHECK_ONLY = process.argv.includes("--check");

/* 600px: gấp đôi kích thước hiển thị lớn nhất của thẻ (600×600 → màn retina
   cần 1200, nhưng ảnh bìa là ảnh trang trí, q68 ở 600px vẫn nét trên mobile;
   nếu sau này thấy mờ thì nâng lên 800). */
const THUMB_WIDTH = 600;
const THUMB_QUALITY = 68;

const products = JSON.parse(readFileSync(join(SRC, "data/products.json"), "utf8"));

/* Mỗi SP lấy ảnh role="cover" (hoặc media[0] nếu không có cover). */
const covers = [];
for (const p of products) {
  const media = p.media || [];
  const m = media.find((x) => x.role === "cover") || media[0];
  if (!m || !m.src || !m.src.endsWith(".webp")) continue;
  covers.push(m.src); /* ví dụ assets/img/products/tp-12/cover.webp */
}

const thumbPathOf = (rel) => rel.replace(/\.webp$/, "-600.webp");

if (CHECK_ONLY) {
  const missing = covers.filter((rel) => !existsSync(join(DOCS, thumbPathOf(rel))));
  if (missing.length) {
    console.error("Thiếu " + missing.length + "/" + covers.length + " thumbnail 600px:");
    console.error("  " + missing.slice(0, 8).join("\n  ") + (missing.length > 8 ? "\n  ..." : ""));
    console.error("Chạy: node scripts/thumbs.mjs   (cần ffmpeg)");
    process.exit(1);
  }
  console.log("OK — đủ " + covers.length + " thumbnail 600px.");
  process.exit(0);
}

/* Kiểm ffmpeg có libwebp. */
try {
  execFileSync("ffmpeg", ["-hide_banner", "-encoders"], { stdio: "pipe" });
} catch {
  console.error("LỖI: không tìm thấy ffmpeg. Cần ffmpeg có libwebp.");
  process.exit(1);
}

let made = 0;
let skipped = 0;
let failed = [];
let before = 0;
let after = 0;

for (const rel of covers) {
  const srcPath = join(DOCS, rel);
  const outPath = join(DOCS, thumbPathOf(rel));
  if (!existsSync(srcPath)) {
    failed.push(rel + " (thiếu ảnh gốc)");
    continue;
  }
  /* Idempotent: thumbnail mới hơn ảnh gốc thì bỏ qua. */
  if (existsSync(outPath) && statSync(outPath).mtimeMs >= statSync(srcPath).mtimeMs) {
    skipped++;
    continue;
  }
  try {
    execFileSync("ffmpeg", [
      "-hide_banner", "-loglevel", "error",
      "-i", srcPath,
      /* min(600,iw): không phóng to ảnh nhỏ hơn 600. */
      "-vf", "scale='min(" + THUMB_WIDTH + ",iw)':-1",
      "-quality", String(THUMB_QUALITY),
      "-y", outPath,
    ], { stdio: "pipe" });
    made++;
    before += statSync(srcPath).size;
    after += statSync(outPath).size;
  } catch (e) {
    failed.push(rel + " (" + String(e.message || e).slice(0, 60) + ")");
  }
}

console.log("Đã sinh " + made + " thumbnail, bỏ qua " + skipped + " (đã có), lỗi " + failed.length + ".");
if (made) {
  console.log(
    "  " + made + " ảnh: " + (before / 1024 / 1024).toFixed(1) + " MB → " +
      (after / 1024 / 1024).toFixed(1) + " MB (giảm " +
      (before ? Math.round((1 - after / before) * 100) : 0) + "%)"
  );
}
if (failed.length) {
  console.error("  Lỗi:\n  " + failed.slice(0, 5).join("\n  "));
  process.exit(1);
}
