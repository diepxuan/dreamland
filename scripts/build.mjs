// scripts/build.mjs — sinh file dẫn xuất từ data/products.json.
//
// Chạy: node scripts/build.mjs      (ghi đè file dẫn xuất)
//       node scripts/build.mjs --check  (chỉ kiểm tra đã đồng bộ chưa, exit 1 nếu lệch)
//
// Sinh ra:
//   data/catalog.json          — bản NHẸ cho trang chủ + danh mục (không mô tả,
//                                không biến thể, không gallery) ~20 KB gzip
//   data/product/<id>.json     — 1 file/SP, trang chi tiết chỉ tải đúng SP đó
//   sitemap.xml                — 10 trang tĩnh + 1 URL/danh mục + 1 URL/sản phẩm
//
// Vì sao tách: trước đây mọi trang đều tải trọn data/products.json
// (3,1 MB raw / ~80 KB gzip, biến thể chiếm 61% payload) dù trang chủ chỉ
// cần thẻ tóm tắt và trang chi tiết chỉ cần 1 SP. Tách xong: trang chủ +
// danh mục tải ~21 KB thay vì ~80 KB; trang chi tiết tải ~21 KB + ~2 KB.
//
// Kiểm tra đồng bộ: check.mjs gọi `--check`, và workflow gọi build trước
// khi mở PR, nên catalog.json không thể lệch products.json.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, rmSync, cpSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(join(dirname(fileURLToPath(import.meta.url)), ".."));
/* Mô hình src/ (nguồn) ↔ docs/ (output — GitHub Pages phục vụ).
   Nguồn (sửa tay):  src/data, src/assets, src/*.html
   Output (sinh tự động): docs/data, docs/assets, docs/{danh-muc,san-pham}/<id>/index.html
   Ảnh crawl sống trong docs/assets/img/products/ (images.mjs ghi) — KHÔNG
   có bản trong src/, tránh 2 bản 46 MB như everon từng bị. */
const SRC = join(root, "src");
const DOCS = join(root, "docs");
const CHECK_ONLY = process.argv.includes("--check");

const SITE_URL = "https://dreamlandvn.com";
const CATALOG_PATH = join(DOCS, "data/catalog.json");
const PRODUCT_DIR = join(DOCS, "data/product");
const SITEMAP_PATH = join(DOCS, "sitemap.xml");

const products = JSON.parse(readFileSync(join(SRC, "data/products.json"), "utf8"));
const categories = JSON.parse(readFileSync(join(SRC, "data/categories.json"), "utf8")).categories;

/* ---------- 1. catalog.json (bản nhẹ) ---------- */
/* Giữ đúng những trường giao diện dùng để vẽ thẻ sản phẩm + lọc + sắp xếp:
   id/slug/sku/name (định danh + tìm kiếm + hiển thị), price/compare_at_price
   (hiển thị giá + sắp xếp), status (nhãn Hết hàng), category_ids (lọc danh
   mục, sản phẩm liên quan), cover (ảnh thẻ). Bỏ description (chiếm 5%),
   variants (chiếm 61%), media ngoài ảnh bìa, attributes, collection_ids...
   Trang chi tiết lấy phần đầy đủ từ data/product/<id>.json. */
function coverOf(p) {
  const media = p.media || [];
  const m = media.find((x) => x.role === "cover") || media[0];
  if (!m) return null;
  // Chỉ giữ trường giao diện đọc: src (ảnh tự lưu), source_url (dự phòng),
  // alt. Bỏ sha256/bytes/width/height/updated_at — chỉ dùng lúc build ảnh.
  return { src: m.src || "", source_url: m.source_url || "", alt: m.alt || "" };
}

const catalog = products.map((p) => ({
  id: p.id,
  slug: p.slug,
  sku: p.sku,
  name: p.name,
  price: p.price,
  compare_at_price: p.compare_at_price,
  status: p.status,
  category_ids: p.category_ids || [],
  variant_count: (p.variants || []).length,
  cover: coverOf(p)
}));

const catalogText = JSON.stringify(catalog) + "\n";

/* ---------- 2. data/product/<id>.json (1 file/SP) ---------- */
function productText(p) {
  return JSON.stringify(p) + "\n";
}

/* ---------- 3. sitemap.xml ---------- */
/* lastmod lấy từ sync-state (thời điểm cào) — KHÔNG dùng ngày build, vì
   ngày build đổi mỗi lần chạy sẽ làm Google tưởng trang nào cũng mới. */
const syncState = JSON.parse(readFileSync(join(SRC, "data/sync-state.json"), "utf8"));
const siteLastmod = String(syncState.last_run_at || "").slice(0, 10) || "2026-11-28";

const STATIC_PAGES = [
  ["index.html", "1.0"],
  ["danh-muc.html", "0.9"],
  ["danh-muc/", "0.9"],
  ["he-thong-cua-hang.html", "0.7"],
  ["huong-dan-mua-hang.html", "0.6"],
  ["cau-hoi-thuong-gap.html", "0.6"],
  ["chinh-sach-van-chuyen.html", "0.5"],
  ["chinh-sach-doi-tra.html", "0.5"],
  ["chinh-sach-bao-hanh.html", "0.5"],
  ["chinh-sach-bao-mat.html", "0.4"],
  ["dieu-khoan-dich-vu.html", "0.4"]
];

const escXml = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const urls = [];
for (const [file, prio] of STATIC_PAGES) {
  const loc = file === "index.html" ? SITE_URL + "/" : SITE_URL + "/" + file;
  urls.push({ loc, prio, changefreq: file === "index.html" ? "daily" : "monthly" });
}
for (const c of categories) {
  urls.push({ loc: SITE_URL + "/danh-muc/" + encodeURIComponent(c.id) + "/", prio: "0.7", changefreq: "weekly" });
}
for (const p of products) {
  urls.push({ loc: SITE_URL + "/san-pham/" + encodeURIComponent(p.id) + "/", prio: "0.6", changefreq: "weekly" });
}

const sitemapText =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls
    .map(
      (u) =>
        "  <url>\n" +
        "    <loc>" + escXml(u.loc) + "</loc>\n" +
        "    <lastmod>" + siteLastmod + "</lastmod>\n" +
        "    <changefreq>" + u.changefreq + "</changefreq>\n" +
        "    <priority>" + u.prio + "</priority>\n" +
        "  </url>"
    )
    .join("\n") +
  "\n</urlset>\n";

/* ---------- ghi / kiểm tra ---------- */
const outputs = new Map();
outputs.set(CATALOG_PATH, catalogText);
outputs.set(SITEMAP_PATH, sitemapText);
for (const p of products) outputs.set(join(PRODUCT_DIR, p.id + ".json"), productText(p));

if (CHECK_ONLY) {
  const stale = [];
  for (const [path, text] of outputs) {
    const cur = existsSync(path) ? readFileSync(path, "utf8") : null;
    if (cur !== text) stale.push(path.replace(root + "/", ""));
  }
  /* File thừa: SP đã bị gỡ khỏi catalog nhưng file còn sót. */
  if (existsSync(PRODUCT_DIR)) {
    const want = new Set(products.map((p) => p.id + ".json"));
    for (const f of readdirSync(PRODUCT_DIR)) {
      if (!want.has(f)) stale.push("data/product/" + f + " (thừa)");
    }
  }
  if (stale.length) {
    console.error("File dẫn xuất LỆCH so với data/products.json (" + stale.length + " mục):");
    console.error("  " + stale.slice(0, 10).join("\n  ") + (stale.length > 10 ? "\n  ..." : ""));
    console.error("Chạy: node scripts/build.mjs");
    process.exit(1);
  }
  console.log("OK — file dẫn xuất đồng bộ (" + outputs.size + " file).");
  process.exit(0);
}

/* ---------- copy nguồn (src/) -> output (docs/) ----------
   Ảnh crawl (docs/assets/img/products/) là OUTPUT SỐNG — chỉ images.mjs ghi.
   Build KHÔNG được xoá nó, nếu không lần sync sau phải tải lại 1.246 ảnh.
   Nên: giữ ảnh sản phẩm ra chỗ tạm, dựng lại docs/, rồi trả về. */
const PRESERVE = join(DOCS, "assets/img/products");
const PRESERVE_TMP = join(root, ".preserve-img");
if (existsSync(PRESERVE)) {
  if (existsSync(PRESERVE_TMP)) rmSync(PRESERVE_TMP, { recursive: true, force: true });
  mkdirSync(PRESERVE_TMP, { recursive: true });
  cpSync(PRESERVE, join(PRESERVE_TMP, "products"), { recursive: true });
}

/* Dựng lại docs/ từ src/. Giữ CNAME + .nojekyll ở root (Pages đọc ở root). */
if (existsSync(DOCS)) {
  for (const f of readdirSync(DOCS)) {
    if (f === "assets") continue;            /* xử lý riêng bên dưới */
    rmSync(join(DOCS, f), { recursive: true, force: true });
  }
}
mkdirSync(DOCS, { recursive: true });

/* assets: css/js/logo (nguồn, sửa tay) + giữ ảnh crawl */
cpSync(join(SRC, "assets"), join(DOCS, "assets"), { recursive: true });
if (existsSync(PRESERVE_TMP)) {
  cpSync(join(PRESERVE_TMP, "products"), PRESERVE, { recursive: true });
  rmSync(PRESERVE_TMP, { recursive: true, force: true });
}
/* data: JSON cho client fetch (products.json KHÔNG copy — client dùng
   catalog.json + product/<id>.json) */
mkdirSync(join(DOCS, "data"), { recursive: true });
for (const f of ["site.json", "categories.json"]) {
  cpSync(join(SRC, "data", f), join(DOCS, "data", f));
}
/* favicon + 12 trang HTML (dùng chung, prerender ghi đè phần chi tiết) */
for (const f of readdirSync(SRC)) {
  if (f.endsWith(".html") || f === "favicon.svg") cpSync(join(SRC, f), join(DOCS, f));
}
/* CNAME: Pages đọc trong thư mục phục vụ (docs/), CNAME gốc ở root repo. */
if (existsSync(join(root, "CNAME"))) cpSync(join(root, "CNAME"), join(DOCS, "CNAME"));
/* .nojekyll: Pages KHÔNG chạy Jekyll (tránh xử lý 645 thư mục). */
writeFileSync(join(DOCS, ".nojekyll"), "");
/* robots.txt: sinh vào docs/ (Pages phục vụ từ /docs nên phải nằm ở đây). */
writeFileSync(
  join(DOCS, "robots.txt"),
  "# dreamlandvn.com — cho phép mọi bot, trừ phần không phải nội dung.\n" +
    "#\n" +
    "# KHÔNG chặn /assets/: toàn bộ sản phẩm, bảng giá và JSON-LD được app.js\n" +
    "# dựng sau khi tải trang, và Googlebot chỉ render JS từ file ĐƯỢC PHÉP\n" +
    "# crawl. Chặn /assets/ = Googlebot thấy trang rỗng + mất toàn bộ ảnh\n" +
    "# sản phẩm trong Google Images.\n" +
    "User-agent: *\n" +
    "Allow: /\n" +
    "\n" +
    "# Chỉ chặn file JSON từng sản phẩm (dữ liệu thô, không phải trang).\n" +
    "Disallow: /data/product/\n" +
    "\n" +
    "Sitemap: https://dreamlandvn.com/sitemap.xml\n"
);

writeFileSync(CATALOG_PATH, catalogText);
writeFileSync(SITEMAP_PATH, sitemapText);
mkdirSync(PRODUCT_DIR, { recursive: true });
const want = new Set(products.map((p) => p.id + ".json"));
let pruned = 0;
for (const f of readdirSync(PRODUCT_DIR)) {
  if (f.endsWith(".json") && !want.has(f)) {
    rmSync(join(PRODUCT_DIR, f));
    pruned++;
  }
}
for (const p of products) writeFileSync(join(PRODUCT_DIR, p.id + ".json"), productText(p));

const kb = (s) => (Buffer.byteLength(s) / 1024).toFixed(0) + " KB";
console.log("Đã sinh:");
console.log("  data/catalog.json       " + kb(catalogText) + " (" + catalog.length + " SP, nhẹ)");
console.log("  data/product/*.json     " + products.length + " file" + (pruned ? ", dọn " + pruned + " file thừa" : ""));
console.log("  sitemap.xml             " + urls.length + " URL (" + kb(sitemapText) + ")");
