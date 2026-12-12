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
import { createHash } from "node:crypto";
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

/* ---------- kích thước ảnh: join từ image-manifest ----------
   `products.json` có media[].width/height = null (scrape-full không đo).
   `image-manifest.json` CÓ kích thước thật (images.mjs chạy `ffprobe`).
   Không join thì client không biết ảnh nào chữ nhật → phải dùng
   `object-fit: cover` cho tất cả → cắt 26–39% với 13,2% ảnh.
   Key của manifest là `local_path`, khớp `media[].src`. */
const imageManifest = JSON.parse(
  readFileSync(join(SRC, "data/image-manifest.json"), "utf8")
).images;

/* Trả {w,h} cho 1 media, ưu tiên số đo trong manifest. */
function mediaSize(m) {
  const hit = m && m.src ? imageManifest[m.src] : null;
  const w = Number(m && m.width) || Number(hit && hit.width) || 0;
  const h = Number(m && m.height) || Number(hit && hit.height) || 0;
  return { w, h };
}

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
  /* GIỮ width/height/ratio: 13,2% ảnh là chữ nhật (96 ngang + 68 dọc), cần
     biết tỉ lệ để hiển thị đúng và để sau này chọn layout thông minh (ảnh
     ngang rộng → thẻ 2 cột).
     Trước đây cố ý bỏ vì "chỉ dùng lúc build ảnh" — ĐÚNG cho lúc đó, nhưng
     khi ảnh chữ nhật lộ vấn đề thì thiếu thông tin này ở client.
     +40 B/thẻ × 490 thẻ = ~20 KB thô (rất rẻ so với việc không biết tỉ lệ).
     Bỏ sha256/bytes/updated_at — thật sự chỉ dùng lúc build. */
  const { w, h } = mediaSize(m);
  return {
    src: m.src || "",
    source_url: m.source_url || "",
    alt: m.alt || "",
    w: w,
    h: h,
    /* ratio làm tròn 2 số — dùng trực tiếp trong CSS aspect-ratio. */
    ratio: w && h ? Math.round((w / h) * 100) / 100 : 1,
    /* true nếu lệch khỏi vuông >5% — client dùng để quyết định hiển thị. */
    wide: w && h ? w / h > 1.05 : false,
    tall: w && h ? h / w > 1.05 : false
  };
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
  /* danh-muc/ là trang thật (prerender). KHÔNG còn danh-muc.html /
     san-pham.html — 2 file khuôn đã chuyển vào src/templates/ và không
     publish, nên URL cũ ?cat=/?sku= trả 404 (đúng ý đồ). */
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
/* Priority/changefreq phân tầng theo ĐỘ QUAN TRỌNG THẬT của trang:
   - 0.9  danh mục GỐC (6 nhóm: Bộ sưu tập, Chăn, Đệm, Ruột chăn, Ruột gối,
          Phụ kiện) — trang đích chính của điều hướng + có nhiều SP nhất.
   - 0.8  danh mục còn lại (122 nhánh con).
   - 0.6  sản phẩm — trang đích của tìm kiếm dài (long-tail), nhưng số lượng
          lớn nên ưu tiên thấp hơn danh mục để Google dồn crawl vào nhóm.
   Danh mục đổi khi có SP mới -> weekly; SP chỉ đổi khi sync (4 lần/năm) ->
   monthly (trước đây để weekly, không đúng nhịp thay đổi thật). */
const rootCatIds = new Set(categories.filter((c) => !c.parent_id).map((c) => c.id));
for (const c of categories) {
  const isRoot = rootCatIds.has(c.id);
  urls.push({
    loc: SITE_URL + "/danh-muc/" + encodeURIComponent(c.id) + "/",
    prio: isRoot ? "0.9" : "0.8",
    changefreq: "weekly",
  });
}
for (const p of products) {
  urls.push({
    loc: SITE_URL + "/san-pham/" + encodeURIComponent(p.id) + "/",
    prio: "0.6",
    changefreq: "monthly",
  });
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
/* ---------- cache-bust theo content hash ----------
   GitHub Pages + Cloudflare trả `Cache-Control: max-age=14400` (4 giờ). Không
   có version trong URL thì deploy xong khách vẫn chạy JS/CSS cũ tới 4 giờ —
   everon đã gặp đúng sự cố này (§9.2 TECHNICAL.md của họ).
   Trước đây dreamland dùng `?v=6` VIẾT TAY → phải bump đồng loạt 11 file, dễ
   lệch (đã từng lệch: 8 trang chính sách kẹt ?v=5). Nay tính hash từ NỘI DUNG
   file → tự động, không thể lệch.
   Hash 10 ký tự đầu của sha1, đủ để đổi khi nội dung đổi. */
function contentHash(rel) {
  const buf = readFileSync(join(SRC, rel));
  return createHash("sha1").update(buf).digest("hex").slice(0, 10);
}
const VER = {
  "assets/css/style.css": contentHash("assets/css/style.css"),
  "assets/js/app.js": contentHash("assets/js/app.js"),
  "assets/js/shell.js": contentHash("assets/js/shell.js"),
  "assets/js/router.js": contentHash("assets/js/router.js"),
  /* SVG logo: ít đổi, nhưng vẫn hash cho nhất quán (rẻ). */
  "assets/img/logo-diep-xuan.svg": contentHash("assets/img/logo-diep-xuan.svg"),
};

/* ---------- template include (header/footer dùng chung) ----------
   12 file HTML chỉ còn 2 marker `<!-- @include header|footer|footer404 -->`.
   Nội dung thật nằm ở src/templates/layout.mjs — sửa 1 chỗ, 12 trang (và
   645 trang prerender sau đó) đổi theo.
   Trước đây header 1.603 B + footer 1.501 B copy-paste 12 lần; mỗi lần thêm
   <base href="/"> hay đổi link footer phải chạy sed vòng lặp, dễ sót. */
const layout = await import(
  "file://" + join(SRC, "templates", "layout.mjs").replace(/\\/g, "/")
);
/* Skip link + id cho <main> — accessibility.
   Người dùng bàn phím / trình đọc màn hình phải Tab qua ~20 link menu ở mỗi
   trang trước khi tới nội dung. Skip link cho phép nhảy thẳng vào #main.
   Làm Ở ĐÂY (1 chỗ) thay vì sửa 12 file HTML — cùng lý do với @include.
   `<main>` chưa có id nên phải thêm cả id, nếu không href="#main" không tới.
   Tham khảo diepxuan.com: `<a class="dx-skip-link" href="#main">`. */
const SKIP_LINK = '<a class="skip-link" href="#main">Bỏ qua điều hướng</a>';
function applyIncludes(html) {
  let out = html
    .replace(/<!--\s*@include header\s*-->/g, layout.HEADER)
    .replace(/<!--\s*@include footer404\s*-->/g, layout.FOOTER_404)
    .replace(/<!--\s*@include footer\s*-->/g, layout.FOOTER);
  /* Skip link là phần tử ĐẦU TIÊN trong <body> (screen reader đọc đầu tiên). */
  out = out.replace(/(<body[^>]*>)/, "$1" + SKIP_LINK);
  /* <main> cần id để skip link nhảy tới. Chỉ thêm khi chưa có id. */
  out = out.replace(/<main(?![^>]*\bid=)([^>]*)>/, '<main id="main"$1>');
  return out;
}

/* Gắn ?v=<hash> vào mọi tham chiếu asset trong 1 file HTML.
   Chỉ đụng 4 đường dẫn trong VER — không đụng ảnh sản phẩm (hàng nghìn file,
   đổi tên thư mục khi sync; ảnh có ETag riêng và không đổi nội dung). */
function versionAssets(html) {
  let out = html;
  for (const [rel, hash] of Object.entries(VER)) {
    /* Dùng split/join thay regex: đường dẫn có `.` và `/`, escape regex thủ
       công dễ sai. Cách này cũng idempotent vì luôn thay cả `?v=...` cũ. */
    for (const attr of ["src", "href"]) {
      const from = attr + '="' + rel;
      let idx = out.indexOf(from);
      while (idx !== -1) {
        const end = out.indexOf('"', idx + from.length);
        if (end === -1) break;
        const after = out.slice(idx + from.length, end);
        if (after === "" || after.startsWith("?v=")) {
          out = out.slice(0, idx) + from + "?v=" + hash + out.slice(end);
          idx = out.indexOf(from, idx + from.length + hash.length + 6);
        } else {
          idx = out.indexOf(from, idx + from.length);
        }
      }
    }
  }
  return out;
}

/* favicon + 10 trang HTML — HTML đi qua versionAssets() để gắn ?v=.
   `src/templates/page-detail.html` và `page-category.html` KHÔNG được publish:
   chúng chỉ là khuôn cho prerender sinh 645 trang thật. Trước đây 2 file này
   nằm ở src/ và được chép ra docs/ → tồn tại 2 URL khuôn rỗng phải noindex.
   Nay xoá hẳn: URL cũ `san-pham.html?sku=` / `danh-muc.html?cat=` trả 404
   (anh chốt: link cũ không cần giữ, canonical + sitemap đã trỏ URL mới). */
for (const f of readdirSync(SRC)) {
  if (f.endsWith(".html")) {
    writeFileSync(join(DOCS, f), versionAssets(applyIncludes(readFileSync(join(SRC, f), "utf8"))));
  } else if (f === "favicon.svg") {
    cpSync(join(SRC, f), join(DOCS, f));
  }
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
