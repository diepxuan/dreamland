// scripts/thumbs.mjs — sinh ảnh THU NHỎ từ ảnh gốc 1200px đã có.
//
// Chạy: node scripts/thumbs.mjs           (sinh/cập nhật)
//       node scripts/thumbs.mjs --check   (chỉ kiểm đã đủ chưa, exit 1 nếu thiếu)
//
// Ba kích thước, mỗi cái cho một chỗ dùng khác nhau (đo bằng Chromium thật):
//
//   -600.webp  600px q68  Thẻ sản phẩm (ô 600×600)               → nhẹ hơn ~70%
//   -800.webp  800px q72  Ảnh CHÍNH trang chi tiết (hiện ~640px)  → nhẹ hơn ~50%
//   -88.webp    88px q75  Thumb gallery (hiện 54-68px, 2x retina) → nhẹ hơn ~99%
//
// VÌ SAO CẦN: ảnh gốc 1200px trung bình 109 KB (tổng 52,2 MB). Nhưng:
//   - thẻ sản phẩm chỉ hiện 600×600
//   - ảnh chính trang chi tiết chỉ hiện ~640px (mobile 586px)
//   - thumb gallery chỉ hiện 54-68px ← LÃNG PHÍ NẶNG NHẤT: 9 ảnh × ~150 KB
//     = 1,3 MB chỉ để hiện 9 ô 60×60.
//
// Ảnh gốc 1200px VẪN GIỮ cho lightbox (xem ảnh lớn cần nét).
//
// CÁCH LÀM: ffmpeg cắt từ chính file đã có trong docs/ — KHÔNG tải lại mạng,
// chạy được bất cứ lúc nào kể cả khi nguồn không truy cập được.

import { readFileSync, existsSync, statSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = resolve(join(dirname(fileURLToPath(import.meta.url)), ".."));
const DOCS = join(root, "docs");
const SRC = join(root, "src");
const CHECK_ONLY = process.argv.includes("--check");

/* [hậu tố, rộng tối đa, chất lượng, mô tả] */
const SIZES = [
  ["-600", 600, 68, "thẻ sản phẩm"],
  ["-800", 800, 72, "ảnh chính trang chi tiết"],
  ["-88", 88, 75, "thumb gallery"],
];

const products = JSON.parse(readFileSync(join(SRC, "data/products.json"), "utf8"));

/* Mọi ảnh webp của mọi SP — trang chi tiết có gallery nhiều ảnh, mỗi ảnh đều
   cần bản -800 (ảnh chính) và -88 (thumb). */
const allImages = [];
for (const p of products) {
  for (const m of p.media || []) {
    if (m.src && m.src.endsWith(".webp") && !allImages.includes(m.src)) allImages.push(m.src);
  }
}

/* Cover riêng: chỉ cover mới cần bản -600 (thẻ sản phẩm). */
const covers = [];
for (const p of products) {
  const media = p.media || [];
  const m = media.find((x) => x.role === "cover") || media[0];
  if (!m || !m.src || !m.src.endsWith(".webp")) continue;
  if (!covers.includes(m.src)) covers.push(m.src);
}

/* Việc cần làm: mỗi ảnh → các biến thể theo SIZES (-600 chỉ cho cover). */
const jobs = [];
for (const rel of allImages) {
  for (const [suffix, width, quality] of SIZES) {
    if (suffix === "-600" && !covers.includes(rel)) continue;
    jobs.push({ rel, suffix, width, quality });
  }
}

const variantPath = (rel, suffix) => rel.replace(/\.webp$/, suffix + ".webp");

if (CHECK_ONLY) {
  const missing = jobs.filter((j) => !existsSync(join(DOCS, variantPath(j.rel, j.suffix))));
  if (missing.length) {
    console.error("Thiếu " + missing.length + "/" + jobs.length + " biến thể ảnh:");
    for (const m of missing.slice(0, 8)) console.error("  " + variantPath(m.rel, m.suffix));
    if (missing.length > 8) console.error("  ...");
    console.error("Chạy: node scripts/thumbs.mjs   (cần ffmpeg)");
    process.exit(1);
  }
  console.log("OK — đủ " + jobs.length + " biến thể ảnh (" + allImages.length + " ảnh gốc).");
  process.exit(0);
}

try {
  execFileSync("ffmpeg", ["-hide_banner", "-encoders"], { stdio: "pipe" });
} catch {
  console.error("LỖI: không tìm thấy ffmpeg. Cần ffmpeg có libwebp.");
  process.exit(1);
}

const stats = new Map(SIZES.map(([s]) => [s, { made: 0, skip: 0, before: 0, after: 0 }]));
const failed = [];

for (const job of jobs) {
  const srcPath = join(DOCS, job.rel);
  const outPath = join(DOCS, variantPath(job.rel, job.suffix));
  const st = stats.get(job.suffix);
  if (!existsSync(srcPath)) {
    failed.push(job.rel + " (thiếu ảnh gốc)");
    continue;
  }
  /* Idempotent: biến thể mới hơn ảnh gốc thì bỏ qua. */
  if (existsSync(outPath) && statSync(outPath).mtimeMs >= statSync(srcPath).mtimeMs) {
    st.skip++;
    continue;
  }
  try {
    execFileSync(
      "ffmpeg",
      [
        "-hide_banner", "-loglevel", "error",
        "-i", srcPath,
        /* min(width,iw): không phóng to ảnh nhỏ hơn. */
        "-vf", "scale='min(" + job.width + ",iw)':-1",
        "-quality", String(job.quality),
        "-y", outPath,
      ],
      { stdio: "pipe" }
    );
    st.made++;
    st.before += statSync(srcPath).size;
    st.after += statSync(outPath).size;
  } catch (e) {
    failed.push(job.rel + job.suffix + " (" + String(e.message || e).slice(0, 50) + ")");
  }
}

for (const [suffix, width, , label] of SIZES) {
  const st = stats.get(suffix);
  if (!st.made && !st.skip) continue;
  const saved =
    st.made > 0
      ? " — " + (st.before / 1024 / 1024).toFixed(1) + " MB → " + (st.after / 1024 / 1024).toFixed(1) +
        " MB (giảm " + (st.before ? Math.round((1 - st.after / st.before) * 100) : 0) + "%)"
      : "";
  console.log(
    (suffix + " (" + width + "px, " + label + ")").padEnd(46) +
      st.made + " mới, " + st.skip + " bỏ qua" + saved
  );
}
if (failed.length) {
  console.error("Lỗi " + failed.length + ":\n  " + failed.slice(0, 5).join("\n  "));
  process.exit(1);
}
