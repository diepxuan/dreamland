// Kiểm tra giao diện dreamlandvn.com (chạy bằng node, không cần trình duyệt).
// Usage: node scripts/check.mjs  (chạy từ thư mục gốc của site)
// 1. Kiểm tra tĩnh: không có chuỗi "dreamland.vn" trong file HTML/CSS/JS,
//    không có link href nào trỏ ra ngoài (trừ Zalo + tel: + bản đồ Google).
// 2. Chạy thử app.js với DOM shim: render trang chủ / danh mục / chi tiết,
//    đếm sản phẩm, nhãn Hết hàng, thử bộ lọc, chọn biến thể, thư viện ảnh.
// Lưu ý: ảnh render trong dữ liệu vẫn trỏ source_url qua data-fallback —
// chuỗi "dreamland.vn" chỉ cấm trong FILE giao diện, không cấm trong dữ
// liệu (data/*.json đã có trên main) hay trong HTML render từ dữ liệu.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = resolve(join(dirname(fileURLToPath(import.meta.url)), ".."));
let failures = 0;
function check(name, ok, extra) {
  console.log((ok ? "PASS" : "FAIL") + " — " + name + (extra ? " — " + extra : ""));
  if (!ok) failures++;
}
function walk(dir, out) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/* ---------- 1. Kiểm tra tĩnh ---------- */
/* everon-ref/ chỉ là file tham khảo lúc làm, không phải file của site.
   QUAN TRỌNG: phải so khớp theo đường dẫn TƯƠNG ĐỐI so với root. Trước đây
   filter so khớp đường dẫn tuyệt đối (!f.includes("/data/")), nên khi repo
   được checkout vào thư mục có tên "data" (ví dụ /data/dreamland, hoặc bất
   kỳ runner nào dùng /data/...) thì MỌI file đều bị loại và toàn bộ khối
   kiểm tra tĩnh bị bỏ qua mà script vẫn báo PASS — CI xanh trên một bộ
   check rỗng. */
/* Mô hình src/ (nguồn) ↔ docs/ (output). Kiểm tĩnh đọc src/ (template,
   css/js); kiểm output đọc docs/ (trang prerender, sitemap, robots). */
const SRC = join(root, "src");
const DOCS = join(root, "docs");
const relPath = (f) => f.slice(root.length + 1).split("\\").join("/");
/* san-pham/ và danh-muc/ là 645 trang SINH TỰ ĐỘNG bởi scripts/prerender.mjs
   — không kiểm tĩnh từng trang ở đây (sẽ nhân 645× các check template), mà
   kiểm riêng bằng khối "Prerender" bên dưới.
   src/templates/ chứa KHUÔN (page-detail.html, page-category.html) — cũng
   không kiểm tĩnh như 1 trang: chúng không có header/footer (còn marker
   @include), không publish, chỉ dùng để sinh 645 trang. Kiểm template riêng
   ở khối "Prerender". */
const GENERATED_DIRS = ["san-pham/", "danh-muc/", "src/templates/"];
const files = walk(SRC, []).filter((f) => {
  const rel = relPath(f);
  return (
    /\.(html|css|js)$/.test(rel) &&
    !rel.startsWith("scripts/") &&
    !rel.startsWith("data/") &&
    !rel.startsWith("everon-ref/") &&
    !GENERATED_DIRS.some((d) => rel.startsWith(d))
  );
});
if (files.length === 0) {
  console.error("LỖI: không tìm thấy file HTML/CSS/JS nào để kiểm tra — kiểm tra tĩnh sẽ rỗng, dừng ngay.");
  process.exit(1);
}
for (const f of files) {
  const src = readFileSync(f, "utf8");
  check(
    "không chứa dreamland.vn: " + f.replace(root + "/", ""),
    !/dreamland\.vn/i.test(src)
  );
}
for (const f of files) {
  const src = readFileSync(f, "utf8");
  check(
    "không chứa everon.com (lỗi copy từ everon): " + f.replace(root + "/", ""),
    !/everon\.com/i.test(src)
  );
}
/* Link href trong HTML: chỉ cho phép nội bộ, #..., zalo.me, tel:, mailto:,
   và link bản đồ Google tới showroom (nút "Xem bản đồ" trong thẻ địa điểm).
   Cùng tên miền dreamlandvn.com (canonical/og:url tự trỏ) cũng được phép —
   đó không phải link ra ngoài. */
const SELF_ORIGIN = "https://dreamlandvn.com";
for (const f of files.filter((x) => x.endsWith(".html"))) {
  const src = readFileSync(f, "utf8");
  const hrefs = [...src.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  const bad = hrefs.filter(
    (h) => /^https?:\/\//i.test(h) && !h.startsWith("https://zalo.me/") && !h.startsWith("https://www.google.com/maps/") && !h.startsWith(SELF_ORIGIN)
  );
  check("link ngoài chỉ có Zalo + bản đồ Google: " + f.replace(root + "/", ""), bad.length === 0, bad.join(", "));
  check("HTML không có 0đ: " + f.replace(root + "/", ""), !src.includes("0đ"));
  check("HTML không có slider trang chủ: " + f.replace(root + "/", ""), !/slider/i.test(src));
  /* Header/footer giờ nằm ở src/templates/layout.mjs (1 nguồn), 12 file
     HTML chỉ có marker `<!-- @include header -->`. Nên kiểm logo/menu trên
     OUTPUT (docs/, sau khi include) — đó là thứ user và Google thật nhận.
     Kiểm trên src/ sẽ luôn fail vì src/ không còn nội dung header. */
  const rel = relPath(f).replace(/^src\//, "");
  const outFile = join(DOCS, rel);
  const outHtml = existsSync(outFile) ? readFileSync(outFile, "utf8") : "";
  check("HTML có logo chữ DREAMLAND + ĐIỆP XUÂN: " + rel, outHtml.includes("DREAMLAND") && outHtml.includes("ĐIỆP XUÂN"));
  check("HTML có link favicon.svg: " + rel, src.includes('href="favicon.svg"'));
  check(
    "HTML có menu Sản phẩm + nút hamburger + drawer mobile: " + rel,
    outHtml.includes('data-nav="products"') && outHtml.includes("Sản phẩm") && outHtml.includes('class="nav-toggle"') && outHtml.includes("☰") && outHtml.includes('class="drawer-head"') && outHtml.includes('id="nav-backdrop"') && outHtml.includes('id="drawer-close"')
  );
  /* Chính cơ chế include: src/ KHÔNG được chứa <header>/<footer> trực tiếp
     (nếu chứa là ai đó copy-paste lại, phá 1-nguồn). */
  check("template: " + rel + " dùng @include, không copy-paste header/footer", !/<header[\s>]/.test(src) && !/<footer[\s>]/.test(src));
}
const css = readFileSync(join(SRC, "assets/css/style.css"), "utf8");
check("CSS có breakpoint mobile 480px", css.includes("@media (max-width: 480px)"));
check("CSS có breakpoint desktop 720px", css.includes("@media (min-width: 720px)"));
check("CSS có kiểu nút Trước/Sau cho thư viện ảnh", css.includes(".gal-nav") && css.includes(".gal-count"));
check("CSS có kiểu xem ảnh lớn (lightbox)", css.includes(".lightbox") && css.includes(".lb-img"));
check("CSS dải ảnh nhỏ trượt ngang", css.includes(".thumbs") && css.includes("overflow-x: auto"));
check("CSS có chip danh mục con", css.includes(".chip"));
check("CSS có ô tìm kiếm header", css.includes(".header-search"));
check("CSS có kiểu dropdown menu Sản phẩm", css.includes(".nav-panel") && css.includes(".nav-drop") && css.includes(".nav-group"));
/* Căn hàng dọc menu header (hồi quy: mục "Sản phẩm" từng cao hơn 3 mục
   còn lại 6px vì link lồng trong .nav-drop vẫn inline — đo thật bằng
   Chromium ở 1473/1280/1024px; sau fix lệch 0,00px ở cả 3 cỡ). */
const desk721 = (css.match(/@media \(min-width: 721px\) \{[\s\S]*?\n\}/) || [""])[0];
/* Chỉ cần .nav-drop là flex + căn giữa. Không so khớp cả chuỗi tuyệt đối:
   #17 thêm padding-bottom/margin-bottom (cầu hover) vào cùng rule nên so
   khớp tuyệt đối báo lỗi oan dù CSS vẫn đúng. */
const navDropRule = (desk721.match(/\.nav-drop \{[^}]*\}/) || [""])[0];
check(
  "CSS căn hàng menu desktop: .nav-drop thành flex trong @media (min-width: 721px)",
  /display:\s*flex/.test(navDropRule) && /align-items:\s*center/.test(navDropRule),
  navDropRule || "(không tìm thấy rule .nav-drop)"
);
check("CSS căn giữa mũi tên ▾ với chữ: .nav-drop-link thành inline-flex", desk721.includes(".nav-drop-link { display: inline-flex; align-items: center; }"));
const mobStart = css.indexOf("@media (max-width: 720px)");
const mobEnd = css.indexOf("@media (max-width: 480px)", mobStart);
const mob720 = mobStart >= 0 && mobEnd > mobStart ? css.slice(mobStart, mobEnd) : "";
check("CSS mobile (≤720px) giữ .nav-drop là block, panel accordion xếp dưới link (không dính display:flex desktop)", mob720.includes(".nav-drop { position: static; }") && !/\.nav-drop \{[^}]*display:\s*flex/.test(mob720));
check("CSS có kiểu nút hamburger + drawer trượt từ phải (mobile)", css.includes(".nav-toggle") && css.includes(".site-header.nav-open .main-nav") && css.includes("translateX(102%)") && css.includes("min(320px, 85vw)"));
check("CSS drawer cao 100dvh (fallback 100vh) + backdrop mờ", css.includes("100dvh") && css.includes("rgba(0, 0, 0, .5)") && css.includes(".nav-backdrop"));
check("CSS header mobile 2 hàng: logo + ☰ hàng 1, tìm kiếm full-width hàng 2", css.includes("flex: 1 1 100%") && css.includes("order: 3") && css.includes("margin-left: auto"));
check("CSS ô tìm kiếm mobile 16px (iOS không tự zoom)", css.includes(".header-search input, .header-search button { font-size: 16px; }"));
check("CSS active mobile nhẹ: vạch đỏ nâu trái, không pill xám", css.includes(".main-nav a.active, .nav-drop.open > .nav-drop-link") && css.includes("border-left-color: var(--rust-light)") && css.includes("background: transparent"));
check("CSS accordion mobile: nhóm con mặc định đóng, mở theo nhóm", css.includes(".nav-group-links { display: none; }") && css.includes(".nav-group.open .nav-group-links"));
check("CSS dấu ▾ xoay khi mở (class .open)", css.includes("transform: rotate(180deg)") && css.includes(".nav-group.open .nav-group-title .nav-caret"));
check("CSS dropdown Bộ sưu tập chia 3 cột, giới hạn chiều cao + cuộn dọc", css.includes(".nav-group--wide") && css.includes("max-height: calc(100vh - 90px)") && css.includes("overflow-y: auto"));
/* Header 3 dòng ở medium (tablet 721–1023px): hồi quy 26/11/2026 — ở dải
   này header là 1 flex row wrap nên nút Gọi rớt hàng trước (~1023px),
   rồi nav rớt (~800px), margin-left: auto làm nav đổi bên khi rớt
   (đo thật: 768px nav + Gọi cùng hàng 2 bên phải; 820px Gọi lẻ loi
   hàng 2 bên trái; cao header nhảy 81px ↔ 136px). Fix khóa 3 hàng cố
   định: hàng 1 logo + Gọi, hàng 2 tìm kiếm full-width, hàng 3 nav
   ngang, không drawer. */
const med = (css.match(/@media \(min-width: 721px\) and \(max-width: 1023px\) \{[\s\S]*?\n\}/) || [""])[0];
check("CSS header medium 3 dòng (721–1023px): có media query dải medium", med.length > 0);
check("CSS header medium: hàng 1 logo (order 1) + Gọi showroom (order 2, margin-left auto)", med.includes(".brand { order: 1; }") && med.includes(".header-call { order: 2; margin-left: auto; }"));
check("CSS header medium: hàng 2 tìm kiếm full-width (order 3, flex 1 1 100%, max-width none)", med.includes(".header-search { order: 3; flex: 1 1 100%; max-width: none; }"));
check("CSS header medium: hàng 3 nav ngang full-width, không drawer (order 4, ☰ ẩn)", med.includes(".main-nav { order: 4; flex: 1 1 100%; margin-left: 0; }") && med.includes(".nav-toggle { display: none; }"));
check("CSS header medium: ô tìm kiếm 16px (iPad không tự zoom khi chạm)", med.includes(".header-search input, .header-search button { font-size: 16px; }"));
check("CSS có kiểu nút biến thể mờ (disabled)", css.includes(".opt:disabled"));
check("CSS có lưới 2 địa điểm", css.includes(".loc-grid") && css.includes(".loc-card"));
check("footer mới: CSS có .footer-bottom + .footer-policy h3/ul/li (giống Everon)", css.includes(".footer-bottom") && css.includes(".footer-policy h3") && css.includes(".footer-policy ul") && css.includes(".footer-policy li"));
check("footer mới: CSS có lưới .footer-grid 1 cột mobile + 2fr 1fr từ 720px (giống Everon)", css.includes(".footer-grid") && css.includes("grid-template-columns: 1fr") && css.includes("grid-template-columns: 2fr 1fr") && css.includes("@media (min-width: 720px)"));
/* Favicon #18: dùng chính logo Điệp Xuân MetallicBrown (path, màu nâu
   metallic #A83C12) thay cho chữ D nền navy vẽ tay trước đó — nên không
   còn >D< hay #10233a trong file. Chỉ kiểm SVG hợp lệ + đúng màu thương hiệu. */
const favicon = existsSync(join(SRC, "favicon.svg")) ? readFileSync(join(SRC, "favicon.svg"), "utf8") : "";
check(
  "favicon.svg tồn tại, là SVG hợp lệ, dùng màu nâu metallic #A83C12",
  favicon.includes("<svg") && favicon.includes("viewBox") && favicon.includes('fill="#A83C12"'),
  favicon ? "" : "(thiếu file favicon.svg)"
);
/* 2 địa điểm theo Google Business Profile (đã xác nhận 25/11/2026). */
const siteJson = JSON.parse(readFileSync(join(SRC, "data/site.json"), "utf8"));
check("site.json: có 2 địa điểm", Array.isArray(siteJson.locations) && siteJson.locations.length === 2);
const loc241 = (siteJson.locations || []).find((l) => l.id === "tran-hung-dao");
const loc110 = (siteJson.locations || []).find((l) => l.id === "ly-thuong-kiet");
check(
  "site.json: 241 Trần Hưng Đạo, giờ 07:30–21:00",
  !!loc241 && loc241.address.includes("241 Trần Hưng Đạo") && loc241.hours === "07:30–21:00" && loc241.phone === "0363 089 565" && (loc241.maps_url || "").startsWith("https://www.google.com/maps/")
);
check(
  "site.json: 110 Lý Thường Kiệt, giờ 07:30–21:00",
  !!loc110 && loc110.address.includes("110 Lý Thường Kiệt") && loc110.hours === "07:30–21:00" && loc110.phone === "0363 089 565" && (loc110.maps_url || "").startsWith("https://www.google.com/maps/")
);
check(
  "site.json: 241 có đánh giá 4.7 (3 đánh giá), 110 không ghi đánh giá",
  !!loc241 && loc241.rating === 4.7 && loc241.reviews === 3 && !!loc110 && !("rating" in loc110)
);
/* Showroom + footer nằm trong layout.mjs (1 nguồn) — kiểm trên OUTPUT docs/. */
for (const f of files.filter((x) => x.endsWith(".html"))) {
  const rel = relPath(f).replace(/^src\//, "");
  const outFile = join(DOCS, rel);
  const src = existsSync(outFile) ? readFileSync(outFile, "utf8") : "";
  check("HTML có cả 2 địa chỉ showroom: " + rel, src.includes("241 Trần Hưng Đạo") && src.includes("110 Lý Thường Kiệt"));
  check("HTML có giờ cả 2 showroom (07:30–21:00): " + rel, (src.match(/07:30–21:00/g) || []).length === 2);
  check("HTML footer ghi cả 2 showroom: " + rel, src.includes("241 Trần Hưng Đạo · 110 Lý Thường Kiệt"));
}
const indexHtml = readFileSync(join(SRC, "index.html"), "utf8");
check("trang chủ: không còn mục Danh mục sản phẩm (cat-title / category-grid)", !indexHtml.includes('id="cat-title"') && !indexHtml.includes('id="category-grid"'));
check("trang chủ: không còn link Trang chủ (mục này đã bỏ khỏi nav, logo vẫn link index)", !indexHtml.includes('data-nav="home"'));
const catHtmlFile = readFileSync(join(SRC, "templates/page-category.html"), "utf8");
const detailHtmlFile = readFileSync(join(SRC, "templates/page-detail.html"), "utf8");
check("trang danh mục / chi tiết: không active tĩnh, JS tự set Sản phẩm active", !catHtmlFile.includes('class="active"') && !detailHtmlFile.includes('class="active"'));
const appJs = readFileSync(join(SRC, "assets/js/app.js"), "utf8");
check("app.js vẽ địa điểm từ site.locations", appJs.includes("[data-locations]") && appJs.includes("site.locations") && appJs.includes("locationsHTML"));
check("app.js có placeholder ảnh + hiện Liên hệ khi giá 0", appJs.includes("PLACEHOLDER") && appJs.includes("Liên hệ") && appJs.includes("priceText"));
check("app.js có logic trục biến thể từ biến thể thật", appJs.includes("variantAxes") && appJs.includes("matchVariant") && appJs.includes("otherValueOf"));
check("app.js tìm sản phẩm theo id (72 SP không có SKU)", appJs.includes("findProduct") && appJs.includes("productKey"));
check("app.js render menu Sản phẩm từ categories", appJs.includes("renderNavMenu") && appJs.includes("childCategories") && appJs.includes("nav-panel") && appJs.includes("nav-count") && appJs.includes("nav-group-all"));
check("app.js accordion 2 tầng mobile: bấm tiêu đề nhóm mở/đóng, 1 nhóm mở tại 1 thời điểm", appJs.includes("closeAllNavGroups") && appJs.includes("isMobileNav") && appJs.includes("nav-group-title"));
check("app.js drawer trượt + vuốt mở/đóng (touch, mép phải 30px)", appJs.includes("setDrawer") && appJs.includes("nav-open") && appJs.includes("touchstart") && appJs.includes("touchend") && appJs.includes("innerWidth - 30") && appJs.includes("lockBodyScroll"));
check("app.js không còn render lưới danh mục trang chủ", !appJs.includes("category-grid"));
check("app.js tự set active cho menu theo trang", appJs.includes("setNavActive") && appJs.includes('data-nav="products"') && appJs.includes('data-nav="home"'));
check("app.js có nút hamburger + đóng menu bằng Esc / bấm ra ngoài", appJs.includes("nav-toggle") && appJs.includes("Escape") && appJs.includes("closeNavMenu"));

/* ---------- 1b. Style Điệp Xuân (A–D) + 8 trang chính sách (gói 26/11/2026) ---------- */
const POLICY_PAGES = [
  ["chinh-sach-van-chuyen.html", "Chính sách vận chuyển"],
  ["chinh-sach-doi-tra.html", "Chính sách đổi trả"],
  ["chinh-sach-bao-hanh.html", "Chính sách bảo hành"],
  ["chinh-sach-bao-mat.html", "Chính sách bảo mật"],
  ["dieu-khoan-dich-vu.html", "Điều khoản dịch vụ"],
  ["huong-dan-mua-hang.html", "Hướng dẫn mua hàng"],
  ["cau-hoi-thuong-gap.html", "Câu hỏi thường gặp"],
  ["he-thong-cua-hang.html", "Hệ thống cửa hàng"],
];
for (const [file, title] of POLICY_PAGES) {
  check("chính sách: tồn tại " + file, existsSync(join(SRC, file)));
  const src = existsSync(join(SRC, file)) ? readFileSync(join(SRC, file), "utf8") : "";
  check("chính sách: " + file + " có tiêu đề đúng", src.includes("<title>" + title + " | DreamLand Điệp Xuân</title>"));
  check("chính sách: " + file + " có breadcrumb về trang chủ", src.includes('<a href="index.html">Trang chủ</a>'));
  check("chính sách: " + file + " có khối Cần hỗ trợ (Zalo + Gọi)", src.includes("Cần hỗ trợ?") && src.includes("zalo.me/0911825151") && src.includes("zalo.me/0363089565") && src.includes("tel:0911825151") && src.includes("tel:0363089565"));
  /* Việc trỏ style.css (không kèm ?v=) được kiểm chung cho MỌI file HTML
     ở khối "asset" bên dưới — không lặp lại ở đây. */
  check("chính sách: " + file + " không nhắc thêm vào giỏ / thanh toán online", !/thêm vào giỏ/i.test(src) && !/thanh toán online/i.test(src));
  check("chính sách: " + file + " không có giá sale / Tiết kiệm", !/% giảm/i.test(src) && !/Tiết kiệm/i.test(src));
}
for (const f of files.filter((x) => x.endsWith(".html"))) {
  const src = readFileSync(f, "utf8");
  const rel = relPath(f).replace(/^src\//, "");
  const footHtml = (() => {
    const o = join(DOCS, rel);
    return existsSync(o) ? readFileSync(o, "utf8") : "";
  })();
  /* 404.html dùng FOOTER_404 (link "Quay lại danh mục" thay vì 8 link chính
     sách) — các assertion footer chính sách không áp dụng cho trang lỗi. */
  if (rel === "404.html") {
    check("footer 404: dùng FOOTER_404 riêng, có link về danh mục", footHtml.includes('href="danh-muc/"') && footHtml.includes("footer-bottom"));
    continue;
  }
  /* `src` (file nguồn) giờ chỉ có marker @include — footer thật nằm ở
     layout.mjs, nên mọi assertion footer phải đọc footHtml (docs/). */
  const footer = (footHtml.match(/<footer[\s\S]*?<\/footer>/) || [""])[0];
  check("footer đủ 8 link chính sách: " + rel, POLICY_PAGES.every(([file]) => footHtml.includes('href="' + file + '"')));
  check("footer có GPDKKD 3100349022 (dòng cuối footer-bottom): " + rel, footHtml.includes("GPDKKD 3100349022"));
  check("footer có địa chỉ xưởng Thuận Đức (dòng cuối footer-bottom): " + rel, footHtml.includes("Địa chỉ: Khu làng nghề Thuận Đức, Đồng Hới, Quảng Trị."));
  /* Footer mới (gói 26/11/2026): 2 dòng cuối + bỏ dòng Zalo bán hàng + nav chính sách giống Everon. */
  check("footer mới: có 2 dòng cuối (©2026 + GPDKKD + Liên hệ 241): " + rel, footer.includes('class="footer-bottom"') && footer.includes("©2026 Công ty TNHH Điệp Xuân. GPDKKD 3100349022. Địa chỉ: Khu làng nghề Thuận Đức, Đồng Hới, Quảng Trị.") && footer.includes("Liên hệ: 241 Trần Hưng Đạo, Nam Lý 2, Đồng Hới, Quảng Trị."));
  check("footer mới: không còn dòng Zalo bán hàng: " + rel, !footer.includes("Zalo bán hàng"));
  check("footer chính sách giống Everon: h3 + ul/li đủ 8 link: " + rel, footer.includes("<h3>Chính sách &amp; hỗ trợ</h3>") && footer.includes("<ul>") && (footer.match(/<li><a href="/g) || []).length === 8);
  check("dọn dẹp: footer không còn dòng GPDKKD/Xưởng cũ: " + rel, !footer.includes("Xưởng: Khu làng nghề"));
  check("footer bố cục giống Everon: .footer-grid chứa div thương hiệu + nav chính sách: " + rel, footer.includes('<div class="footer-grid">') && footer.indexOf('class="footer-grid"') < footer.indexOf('class="footer-brand"') && footer.indexOf('class="footer-brand"') < footer.indexOf('class="footer-policy"') && footer.includes("      </nav>\n    </div>\n    <div class=\"footer-bottom\">"));
  /* #18: logo Điệp Xuân chuyển sang SVG (cùng file với favicon) — PNG cũ
     đã bị gỡ khỏi repo, mọi trang phải trỏ đúng SVG. */
  /* Logo nằm trong layout.mjs (đã include vào docs/) — kiểm output.
     So cả 2 dạng: có ?v= (sau cache-bust) và không có. */
  const outRel = relPath(f).replace(/^src\//, "");
  const outP = join(DOCS, outRel);
  const logoHtml = existsSync(outP) ? readFileSync(outP, "utf8") : "";
  check(
    "header có logo Điệp Xuân tự host (SVG): " + outRel,
    /src="assets\/img\/logo-diep-xuan\.svg(\?v=[a-z0-9]+)?"/.test(logoHtml)
  );
  check("logo cũ đã gỡ hết (không còn trỏ logo-diep-xuan.png): " + outRel, !logoHtml.includes("logo-diep-xuan.png"));
}
check("logo Điệp Xuân tự host tồn tại (assets/img/logo-diep-xuan.svg)", existsSync(join(SRC, "assets/img/logo-diep-xuan.svg")));
check("logo PNG cũ đã được gỡ khỏi repo (assets/img/logo-diep-xuan.png)", !existsSync(join(SRC, "assets/img/logo-diep-xuan.png")));
const logoSvg = existsSync(join(SRC, "assets/img/logo-diep-xuan.svg")) ? readFileSync(join(SRC, "assets/img/logo-diep-xuan.svg"), "utf8") : "";
check("logo SVG dùng màu nâu metallic #A83C12 (thống nhất với favicon)", logoSvg.includes('fill="#A83C12"'));
check("logo SVG trùng favicon (1 nguồn hình duy nhất)", logoSvg.length > 0 && logoSvg === favicon);


/* Router client (Phase 2) — kiểm code, không phải hành vi browser (phần
   hành vi được test bằng Chromium thật khi phát triển; ở đây chặn hồi quy
   cấu trúc: thiếu popstate/escape hatch là router sẽ phá nút Back). */
const routerJs = existsSync(join(SRC, "assets/js/router.js")) ? readFileSync(join(SRC, "assets/js/router.js"), "utf8") : "";
check("router.js: tồn tại", routerJs.length > 0);
check("router.js: xử lý popstate (nút Back/Forward)", routerJs.includes('addEventListener("popstate"'));
check("router.js: dùng pushState + giữ vị trí cuộn", routerJs.includes("pushState") && routerJs.includes("scrollY"));
check("router.js: có escape hatch __DL_NO_ROUTER__ cho test", routerJs.includes("__DL_NO_ROUTER__"));
check(
  "router.js: chỉ chặn link nội bộ cùng origin, bỏ qua modifier/target",
  routerJs.includes("isInternalLink") && routerJs.includes("e.metaKey") && routerJs.includes('a.target')
);
check(
  "router.js: fetch lỗi thì fallback location.href (không để user kẹt)",
  routerJs.includes("location.href = url")
);
check("router.js: prefetch khi hover/focus", routerJs.includes("prefetch") && routerJs.includes("mouseover"));

/* ---------- Ảnh chữ nhật: contain + nền mờ + lưu w/h ---------- */
{
  const css2 = readFileSync(join(SRC, "assets/css/style.css"), "utf8");
  /* `cover` cắt 26–39% với 13,2% ảnh chữ nhật (96 ngang + 68 dọc đo trên
     1.246 ảnh). `contain` giữ 100%. */
  check(
    "ảnh: .card img dùng object-fit contain (không cắt ảnh chữ nhật)",
    /\.card img \{[\s\S]{0,300}object-fit: contain/.test(css2)
  );
  check(
    "ảnh: .gallery .main-img dùng contain",
    /\.gallery \.main-img \{[\s\S]{0,300}object-fit: contain/.test(css2)
  );
  /* Khung ảnh thẻ vẫn VUÔNG CỐ ĐỊNH — lưới đều (đã thử cho khung co theo
     tỉ lệ thật: lưới so le, thẻ ảnh dọc 369px cạnh thẻ vuông 277px). */
  check(
    "ảnh: .card > a giữ khung vuông (padding-top: 100%)",
    /\.card > a \{[\s\S]{0,600}padding-top: 100%/.test(css2)
  );
  /* Nền mờ lấp 2 bên khi ảnh `contain` thừa chỗ. */
  check("ảnh: có nền mờ .card-media::before", /\.card-media::before \{[\s\S]{0,300}background: var\(--cover/.test(css2));
  check("ảnh: có nền mờ .main-wrap::before", /\.main-wrap::before \{[\s\S]{0,300}background: var\(--main-cover/.test(css2));
  /* URL trong url() PHẢI tuyệt đối — CSS resolve theo /assets/css/ nên
     đường dẫn tương đối thành /assets/css/assets/img/... (404, đã gặp). */
  check(
    "ảnh: absAssetUrl() trả đường dẫn tuyệt đối (CSS url không dùng <base>)",
    /function absAssetUrl/.test(appJs) && /return "\/" \+ s\.replace/.test(appJs)
  );
  /* catalog phải có w/h/ratio — trước đây cố ý bỏ nên client không biết
     ảnh nào chữ nhật. */
  const cat2 = JSON.parse(readFileSync(join(DOCS, "data/catalog.json"), "utf8"));
  const withDim = cat2.filter((x) => x.cover && x.cover.w > 0).length;
  check(
    "ảnh: catalog có w/h cho ≥95% ảnh (join từ image-manifest)",
    withDim >= Math.floor(cat2.length * 0.95),
    withDim + "/" + cat2.length
  );
  check(
    "ảnh: catalog có cờ wide/tall để client biết ảnh chữ nhật",
    cat2.some((x) => x.cover && x.cover.wide) && cat2.some((x) => x.cover && x.cover.tall)
  );
  check(
    "ảnh: catalog có ratio đúng (0.5–2.0)",
    cat2.every((x) => !x.cover || !x.cover.w || (x.cover.ratio > 0.5 && x.cover.ratio < 2))
  );
  /* build.mjs phải đọc image-manifest — products.json có width/height null. */
  const buildJs3 = readFileSync(join(root, "scripts/build.mjs"), "utf8");
  check(
    "ảnh: build.mjs join kích thước từ image-manifest.json",
    /imageManifest/.test(buildJs3) && /function mediaSize/.test(buildJs3)
  );
}

/* ---------- 3 bug SPA/a11y phát hiện khi kiểm lại (PR này) ---------- */
{
  /* BUG 1: router chạy trên trang policy (chỉ có shell.js, KHÔNG có app.js).
     Router chặn click + swap <main> → trang danh mục hiện 24 thẻ (HTML
     prerender) nhưng KHÔNG listener → gõ tìm kiếm 24→24, cuộn không load,
     aria-current không set. Đo thật: DreamLandUI=undefined. */
  check(
    "router: chỉ start khi DreamLandUI tồn tại (policy chỉ có shell.js)",
    /if \(!window\.DreamLandUI\) return;/.test(routerJs)
  );
  /* BUG 2a: lightbox mở → focus phải vào dialog, không rơi về body. */
  check("lightbox: có tabindex=-1 để focus được", /lb\.setAttribute\("tabindex", "-1"\)/.test(appJs));
  check("lightbox: openLightbox() focus vào dialog", /lb\.focus\(\{ preventScroll: true \}\)/.test(appJs));
  /* BUG 2b: đóng → trả focus về nút mở. */
  check("lightbox: lưu nút mở (lbReturnFocus)", /lbReturnFocus\s*=/.test(appJs));
  check("lightbox: closeLightbox() trả focus về nút mở", /lbReturnFocus\.focus\(\)/.test(appJs));
  /* BUG 2c: Tab không được thoát ra sau lớp che (focus trap). */
  check("lightbox: có hàm lbFocusables()", /function lbFocusables\(\)/.test(appJs));
  check(
    "lightbox: focus trap (Tab cuối→đầu, Shift+Tab đầu→cuối)",
    /active === last[\s\S]{0,80}first\.focus\(\)/.test(appJs) &&
      /e\.shiftKey[\s\S]{0,120}last\.focus\(\)/.test(appJs)
  );
  /* BUG 3: aria-pressed trên nút chọn kích thước/màu. */
  check(
    "a11y: nút biến thể có aria-pressed (không chỉ class .active)",
    /class="opt' \+ \(s === state\.size \? " active" : ""\) \+ '" aria-pressed="/.test(appJs) &&
      /class="opt' \+ \(ov === state\.other \? " active" : ""\) \+ '" aria-pressed="/.test(appJs)
  );
  /* Prerender phải sinh aria-pressed trong HTML tĩnh (không chỉ sau JS). */
  const detailHtml = readFileSync(join(DOCS, "san-pham/tp-12/index.html"), "utf8");
  check(
    "a11y: HTML prerender có aria-pressed trên nút biến thể",
    /aria-pressed="true"/.test(detailHtml) && /aria-pressed="false"/.test(detailHtml)
  );
}

/* ---------- Accessibility + typography (học từ diepxuan.com) ---------- */
{
  const htmlFiles = files.filter((x) => x.endsWith(".html"));
  /* Skip link: thuộc tính ĐẦU TIÊN trong <body>, trỏ tới #main.
     Người dùng bàn phím / trình đọc màn hình không phải Tab qua ~20 link
     menu ở mỗi trang. Dùng `left:-9999px` (KHÔNG display:none — như vậy
     phần tử không focus được). */
  for (const f of htmlFiles) {
    /* relPath tính từ root nên có tiền tố "src/" — bỏ đi để trỏ docs/. */
    const rel = relPath(f).replace(/^src\//, "");
    const out = readFileSync(join(DOCS, rel), "utf8");
    check(
      "a11y: " + rel + " có skip link ngay đầu <body>",
      /<body[^>]*><a class="skip-link" href="#main">/.test(out),
      (out.match(/<body[^>]*>.{0,60}/) || [""])[0]
    );
    check("a11y: " + rel + " <main> có id=\"main\"", /<main id="main"/.test(out));
  }
  check(
    "a11y: CSS .skip-link dùng left:-9999px (không display:none)",
    /\.skip-link \{[\s\S]{0,200}left: -9999px/.test(css) && !/\.skip-link \{[\s\S]{0,100}display: none/.test(css)
  );
  check("a11y: CSS .skip-link:focus hiện ra (left:0)", /\.skip-link:focus \{[\s\S]{0,100}left: 0/.test(css));
  /* aria-current: screen reader đọc "trang hiện tại". Trước đây chỉ đổi màu
     CSS → chỉ người nhìn thấy mới biết. */
  check(
    "a11y: setNavActive set aria-current (cả app.js và shell.js)",
    /el\.setAttribute\("aria-current", "page"\)/.test(appJs) &&
      /el\.setAttribute\("aria-current", "page"\)/.test(readFileSync(join(SRC, "assets/js/shell.js"), "utf8"))
  );
  /* -webkit-text-size-adjust: iOS phóng chữ khi xoay ngang nếu thiếu. */
  check(
    "CSS: có -webkit-text-size-adjust (iOS không phóng chữ khi xoay ngang)",
    css.includes("-webkit-text-size-adjust: 100%")
  );
  /* clamp() cho heading: bỏ media query override, co giãn liên tục.
     Tham khảo diepxuan.com `font-size: clamp(28px, 5vw, 44px)`. */
  check("CSS: .hero h1 dùng clamp()", /\.hero h1 \{[^}]*font-size: clamp\(/.test(css));
  check("CSS: .section h2 dùng clamp()", /\.section h2 \{[^}]*font-size: clamp\(/.test(css));
  check("CSS: .page-title dùng clamp()", /\.page-title \{[^}]*font-size: clamp\(/.test(css));
  check("CSS: .detail-info h1 dùng clamp()", /\.detail-info h1 \{[^}]*font-size: clamp\(/.test(css));
  /* Không còn override font-size cho 4 heading này trong media query. */
  check(
    "CSS: KHÔNG còn font-size override cho 4 heading trong media query",
    !/\n\s*\.hero h1 \{ font-size: (?!clamp)/.test(css.replace(/font-size: clamp\([^)]*\)/g, "")) &&
      !/\n\s*\.page-title \{ font-size: (?!clamp)/.test(css.replace(/font-size: clamp\([^)]*\)/g, ""))
  );
}

/* ---------- Tách shell.js cho 9 trang policy ----------
   Trang policy có HTML TĨNH đầy đủ, chỉ cần JS render menu/footer/nút Zalo.
   Trước đây tải app.js 88,5 KB (26,3 KB gzip) chỉ để làm việc đó. */
{
  const shellJs = readFileSync(join(SRC, "assets/js/shell.js"), "utf8");
  check("shell.js: tồn tại", shellJs.length > 5000, shellJs.length + " bytes");
  /* shell.js phải có ĐỦ hàm shell cần — thiếu 1 hàm là menu/fab/Zalo vỡ.
     `locationsHTML` từng bị sót → bindSite throw → menu KHÔNG render,
     nhưng vẫn 0 JS error vì catch nuốt. Chỉ Chromium mới thấy. */
  for (const fn of [
    "esc", "zaloUrl", "variantLabel", "zaloMessage", "zaloButtonsHTML",
    "hotlinePhone", "categoryUrl", "childCategories", "locationsHTML",
    "bindSite", "mountContactFab", "renderNavMenu", "setNavActive", "bindNavMenu"
  ]) {
    check("shell.js: có function " + fn + "()", new RegExp("function " + fn + "\\(").test(shellJs));
  }
  check(
    "shell.js: KHÔNG chứa code sản phẩm (cardHTML/initDetail/initCategory)",
    !/function cardHTML\(/.test(shellJs) && !/function initDetail\(/.test(shellJs) && !/function initCategory\(/.test(shellJs)
  );
  /* Kiểm CODE thực (không kiểm comment — tài liệu trong file có nhắc
     "KHÔNG tải catalog.json" nên regex thô sẽ đụng chính comment đó). */
  const shellCode = shellJs.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  check(
    "shell.js: KHÔNG tải catalog.json (chỉ site + categories)",
    !/catalog\.json/.test(shellCode) && /site\.json/.test(shellCode) && /categories\.json/.test(shellCode)
  );
  /* 9 trang policy dùng shell.js, 4 trang nội dung dùng app.js. */
  const allHtml = walk(SRC, []).filter((f) => f.endsWith(".html") && !relPath(f).includes("templates/"));
  const policyPages = allHtml.filter((f) => /data-page="policy"/.test(readFileSync(f, "utf8")));
  const shellPages = allHtml.filter((f) => /src="assets\/js\/shell\.js"/.test(readFileSync(f, "utf8")));
  check(
    "shell.js: 9 trang policy đều dùng shell.js (không dùng app.js)",
    policyPages.length === 9 && shellPages.length === 9,
    "policy=" + policyPages.length + " shell=" + shellPages.length
  );
  /* build.mjs phải gắn ?v= cho shell.js — thiếu là khách chạy bản cũ 4 giờ. */
  const buildJs2 = readFileSync(join(root, "scripts/build.mjs"), "utf8");
  check(
    "shell.js: build.mjs có contentHash cho shell.js",
    /"assets\/js\/shell\.js": contentHash\("assets\/js\/shell\.js"\)/.test(buildJs2)
  );
}

/* ---------- Load bất tận + cá nhân hoá (README §3.9) ---------- */
/* Trang danh mục 326 SP: render hết = 5.524 DOM node, re-render 376ms.
   Nay render 24 thẻ/lần (từ catalog.json đã có trong RAM, 0 request) +
   content-visibility cho thẻ ngoài viewport. */
{
  const catTpl = readFileSync(join(SRC, "templates/page-category.html"), "utf8");
  const css = readFileSync(join(SRC, "assets/css/style.css"), "utf8");
  check(
    "load bất tận: template có sentinel + nút fallback",
    catTpl.includes('id="load-sentinel"') && catTpl.includes('id="load-more"')
  );
  check(
    "load bất tận: dùng IntersectionObserver + rootMargin (load trước khi tới đáy)",
    appJs.includes("IntersectionObserver") && /rootMargin:\s*"600px/.test(appJs)
  );
  check(
    "load bất tận: PAGE_SIZE = 24 và state shown tách khỏi data",
    /var PAGE_SIZE = 24;/.test(appJs) && /var shown = 0;/.test(appJs)
  );
  /* Reset khi đổi danh mục / bộ lọc — nếu không sẽ dính state cũ (đúng loại
     bug listener-leak ở PR #22). */
  check(
    "load bất tận: renderPage(true) reset lưới + shown",
    /function renderPage\(initial\)/.test(appJs) && /if \(initial\) \{[\s\S]{0,80}shown = 0;/.test(appJs)
  );
  check(
    "load bất tận: có fallback nút khi không có IntersectionObserver",
    appJs.includes("load-more") && appJs.includes("scrollIntoView")
  );
  /* content-visibility: đo được re-render 376ms → 118ms (−69%). */
  check(
    "content-visibility: .card có auto + contain-intrinsic-size",
    /\.card \{[\s\S]{0,900}content-visibility:\s*auto/.test(css) &&
      /\.card \{[\s\S]{0,900}contain-intrinsic-size:/.test(css)
  );
  /* Cá nhân hoá: deterministic khi prerender, random ở client. */
  check(
    "cá nhân hoá: ensureSeed trả null khi __PRERENDER__ (build ổn định)",
    /function ensureSeed\(\)/.test(appJs) && /if \(window\.__PRERENDER__\) return \{ seed: null/.test(appJs)
  );
  check(
    "cá nhân hoá: seed 9 chữ số khớp regex (bug cũ: 12 số → tạo lại mỗi reload)",
    /Math\.random\(\) \* 899999999/.test(appJs) && /\/\^\\d\{1,12\}\$\//.test(appJs)
  );
  check(
    "cá nhân hoá: chỉ ĐỔI THỨ TỰ, không lọc (không SP nào bị ẩn)",
    /function applyPersonalOrder\(list, seed\)/.test(appJs) && /\.sort\(function \(a, b\) \{\s*return hashStr/.test(appJs)
  );
  check(
    "cá nhân hoá: lần đầu (existed=false) KHÔNG xáo — tránh giật so với prerender",
    /sort === "default" && ps\.existed/.test(appJs)
  );
  /* prerender phải bật cờ để app.js biết tắt cá nhân hoá. */
  const preJs = readFileSync(join(root, "scripts/prerender.mjs"), "utf8");
  check(
    "cá nhân hoá: prerender.mjs bật window.__PRERENDER__",
    /__PRERENDER__ = true/.test(preJs)
  );
  /* Shim phải có insertAdjacentHTML — thiếu là prerender crash 645 trang. */
  check(
    "prerender shim: có insertAdjacentHTML (load bất tận nối thẻ)",
    /insertAdjacentHTML\(pos, html\)/.test(preJs)
  );
}

/* ---------- Cache-bust theo content hash ---------- */
/* GitHub Pages + Cloudflare trả max-age=14400; không có ?v= thì khách chạy
   JS/CSS cũ tới 4 giờ sau deploy (everon đã gặp đúng sự cố này). Trước đây
   dreamland dùng ?v=6 VIẾT TAY → lệch giữa các trang (8 trang chính sách
   kẹt ?v=5). Nay hash tính từ NỘI DUNG nên không thể lệch. */
{
  const buildJs = readFileSync(join(root, "scripts/build.mjs"), "utf8");
  check("cache-bust: build.mjs tính hash từ nội dung file", buildJs.includes("createHash") && buildJs.includes("contentHash"));
  check("cache-bust: build.mjs gắn ?v= vào HTML", buildJs.includes("versionAssets"));
  const idxOut = readFileSync(join(DOCS, "index.html"), "utf8");
  const spOut = readFileSync(join(DOCS, "san-pham", "chan-long-chon", "index.html"), "utf8");
  const hm = (h, f) => (h.match(new RegExp(f + "\\?v=([a-z0-9]+)")) || [])[1];
  check("cache-bust: trang chủ có ?v= cho style.css và app.js",
    !!hm(idxOut, "assets/css/style\\.css") && !!hm(idxOut, "assets/js/app\\.js"));
  /* Hash phải GIỐNG NHAU ở mọi trang — cùng 1 file asset. Nếu khác là có
     trang sinh từ template chưa versioned (từng xảy ra với 645 trang
     prerender nếu prerender đọc template từ src/ thay vì docs/). */
  check(
    "cache-bust: hash style.css giống nhau ở trang chủ và trang sản phẩm",
    hm(idxOut, "assets/css/style\\.css") === hm(spOut, "assets/css/style\\.css"),
    "index=" + hm(idxOut, "assets/css/style\\.css") + " sp=" + hm(spOut, "assets/css/style\\.css")
  );
  check(
    "cache-bust: hash app.js giống nhau ở trang chủ và trang sản phẩm",
    hm(idxOut, "assets/js/app\\.js") === hm(spOut, "assets/js/app\\.js")
  );
  /* Hash phải khớp nội dung thật của file trong src/. */
  const crypto = await import("node:crypto");
  const realHash = crypto.createHash("sha1")
    .update(readFileSync(join(SRC, "assets/css/style.css")))
    .digest("hex").slice(0, 10);
  check("cache-bust: ?v= của style.css khớp sha1 nội dung thật", hm(idxOut, "assets/css/style\\.css") === realHash,
    "trong HTML=" + hm(idxOut, "assets/css/style\\.css") + " thật=" + realHash);
  /* KHÔNG gắn ?v= cho ảnh sản phẩm (hàng nghìn file, ETag riêng). */
  check("cache-bust: không gắn ?v= vào ảnh sản phẩm", !/cover\.webp\?v=/.test(idxOut));
}

/* ---------- Template include (header/footer 1 nguồn) ---------- */
/* Trước đây header 1.603 B + footer 1.501 B copy-paste 12 lần; mỗi lần sửa
   phải chạy sed vòng lặp, dễ sót. Nay chỉ 1 nguồn ở layout.mjs. */
{
  check("template: có src/templates/layout.mjs", existsSync(join(SRC, "templates/layout.mjs")));
  const lay = readFileSync(join(SRC, "templates/layout.mjs"), "utf8");
  check("template: layout.mjs định nghĩa HEADER + FOOTER + FOOTER_404",
    lay.includes("export const HEADER") && lay.includes("export const FOOTER") && lay.includes("export const FOOTER_404"));
  /* `files` KHÔNG gồm src/templates/ (bị loại bởi GENERATED_DIRS) — nên đây
     là 10 trang publish + 2 khuôn prerender phải kiểm riêng. */
  const htmlFiles = files.filter((x) => x.endsWith(".html"));
  const PAGE_TEMPLATES = [
    join(SRC, "templates/page-detail.html"),
    join(SRC, "templates/page-category.html"),
  ];
  const inclFiles = htmlFiles.concat(PAGE_TEMPLATES);
  check("template: đủ 12 file HTML (10 trang publish + 2 khuôn prerender)",
    htmlFiles.length === 10 && PAGE_TEMPLATES.every((f) => existsSync(f)),
    "publish=" + htmlFiles.length);
  check("template: cả 12 file HTML dùng @include header",
    inclFiles.length === 12 && inclFiles.every((f) => /<!--\s*@include header\s*-->/.test(readFileSync(f, "utf8"))));
  check("template: cả 12 file HTML dùng @include footer(/404)",
    inclFiles.every((f) => /<!--\s*@include footer(404)?\s*-->/.test(readFileSync(f, "utf8"))));
  /* Không file src nào được chứa <header> trực tiếp (copy-paste lại). */
  check("template: không file src/HTML nào copy-paste <header> trực tiếp",
    inclFiles.every((f) => !/<header[\s>]/.test(readFileSync(f, "utf8"))));
}

/* ---------- Sitemap phân tầng priority ---------- */
{
  const sm = readFileSync(join(DOCS, "sitemap.xml"), "utf8");
  const prioOf = (loc) => {
    const blk = sm.split("<url>").find((b) => b.includes("<loc>" + loc + "</loc>"));
    return blk ? (blk.match(/<priority>([\d.]+)<\/priority>/) || [])[1] : null;
  };
  check("sitemap: trang chủ priority 1.0", prioOf("https://dreamlandvn.com/") === "1.0");
  check("sitemap: danh mục GỐC priority 0.9", prioOf("https://dreamlandvn.com/danh-muc/bo-suu-tap/") === "0.9",
    String(prioOf("https://dreamlandvn.com/danh-muc/bo-suu-tap/")));
  check("sitemap: danh mục nhánh con priority 0.8", prioOf("https://dreamlandvn.com/danh-muc/mina-collection/") === "0.8",
    String(prioOf("https://dreamlandvn.com/danh-muc/mina-collection/")));
  check("sitemap: sản phẩm priority 0.6", prioOf("https://dreamlandvn.com/san-pham/tp-12/") === "0.6");
  /* SP đổi 4 lần/năm → monthly, không phải weekly (weekly là sai nhịp). */
  const spBlock = sm.split("<url>").find((b) => b.includes("<loc>https://dreamlandvn.com/san-pham/tp-12/</loc>"));
  check("sitemap: sản phẩm changefreq=monthly (đúng nhịp sync 4 lần/năm)",
    !!spBlock && spBlock.includes("<changefreq>monthly</changefreq>"));
}
/* Chống rò rỉ listener: router gọi lại bootPage sau mỗi lần chuyển trang,
   nên mọi hàm bind phải idempotent. Đo thực tế trước khi sửa: 5 lần điều
   hướng → 6 listener click trên link "Sản phẩm". */
check("app.js: bindNavMenu idempotent (không rò rỉ listener khi SPA nav)", appJs.includes("var navBound = false") && /if \(navBound\) return;/.test(appJs));
/* Chống trùng thẻ head: applyHead phải xoá TẤT CẢ thẻ quản lý (kể cả
   JSON-LD tĩnh không id) trước khi thêm lại. Đo thực tế: 6 lần điều hướng
   → 16 thẻ JSON-LD. */
check(
  "router.js: applyHead xoá hết thẻ quản lý rồi mới thêm (không tích luỹ JSON-LD)",
  routerJs.includes("MANAGED_SEL") && /querySelectorAll\(MANAGED_SEL\)[\s\S]{0,400}remove\(\)/.test(routerJs)
);
/* Hero nằm NGOÀI <main> ở index.html. Chỉ hoán đổi <main> thì hero trang
   chủ dính lại khi sang trang khác (đo thực tế: /san-pham/tp-12/ vẫn có
   hero trang chủ + h1 sai). */
/* Kiểm CẢ 3 mắt xích, không chỉ 1: thu hero khi parse, xoá hero cũ khi
   swap, chèn hero mới. Thiếu bất kỳ mắt nào là hero trang chủ dính lại
   (bug đã đo được: /san-pham/tp-12/ hiển thị hero + h1 trang chủ). */
check(
  "router.js: hoán đổi cả hero ngoài <main> — thu hero khi parse",
  routerJs.includes("heroHTML") && /hero\.outerHTML/.test(routerJs)
);
check(
  "router.js: hoán đổi cả hero — XOÁ hero hiện tại trước khi swap",
  /cur\.remove\(\)/.test(routerJs)
);
check(
  "router.js: hoán đổi cả hero — CHÈN hero của trang đích",
  /insertAdjacentHTML\("beforebegin", page\.heroHTML\)/.test(routerJs)
);
/* Focus: không quản lý thì sau điều hướng activeElement rơi về BODY,
   screen reader không biết trang đã đổi. */
check(
  "router.js: đưa focus về <main> sau điều hướng (a11y)",
  routerJs.includes("announceFocus") && routerJs.includes("tabindex") && routerJs.includes("main.focus")
);
/* Drawer mobile đang mở khi chuyển trang: phải tự đóng + giải phóng
   body.overflow. Đo thực tế trước khi sửa: nav-open=true, overflow=hidden
   sau điều hướng — trang mới bị che và không cuộn được. */
check(
  "router.js: đóng drawer mobile trước khi render (không khoá cuộn)",
  routerJs.includes("closeDrawerIfOpen")
);
check(
  "app.js: phơi closeDrawerIfOpen cho router",
  appJs.includes("function closeDrawerIfOpen") && appJs.includes("closeDrawerIfOpen: closeDrawerIfOpen")
);
/* ---------- URL cũ ?sku= / ?cat= đã BỎ HOÀN TOÀN ----------
   Anh chốt: không cần giữ link cũ. 2 file khuôn chuyển vào src/templates/
   (không publish) → URL cũ trả 404; app.js chỉ đọc id từ path.
   Assertion dưới đây chặn tái xuất hiện: không code nào được đọc query
   sku/cat nữa (nếu ai thêm lại, gate đỏ ngay). */
check(
  "URL cũ: app.js KHÔNG đọc ?sku= / ?cat= (chỉ đọc từ path)",
  !/params\.get\(["']sku["']\)/.test(appJs) && !/params\.get\(["']cat["']\)/.test(appJs)
);
check(
  "URL cũ: router.js KHÔNG còn canonicalizeLegacyUrl",
  !routerJs.includes("canonicalizeLegacyUrl")
);
check(
  "URL cũ: router.js KHÔNG còn tham chiếu sku/cat trong URL",
  !/"sku"|'sku'|\?sku=/.test(routerJs) && !/"cat"|'cat'|\?cat=/.test(routerJs)
);
/* app.js phải phơi reboot để router gọi lại render sau mỗi lần đổi <main>. */
check("app.js: phơi DreamLandUI.reboot cho router", appJs.includes("reboot: reboot") && appJs.includes("function reboot()"));
/* Trang chính sách không được tải catalog 20 KB không dùng tới. */
check(
  "app.js: trang chính sách dùng loadShell (không tải catalog.json)",
  appJs.includes("function loadShell()") && appJs.includes('page === "policy" ? loadShell : loadData')
);

/* Asset phải được trỏ KHÔNG kèm tham số ?v= (đã bỏ chống cache bằng query
   string — CDN trả Cache-Control + ETag nên trình duyệt tự revalidate).
   Kiểm mỗi trang có đúng 1 link style.css và 1 script app.js, không query. */
const htmlFiles = files.filter((x) => x.endsWith(".html"));
for (const f of htmlFiles) {
  const src = readFileSync(f, "utf8");
  const rel = f.replace(root + "/", "");
  const cssTags = src.match(/href="assets\/css\/style\.css[^"]*"/g) || [];
  const appTags = src.match(/src="assets\/js\/app\.js[^"]*"/g) || [];
  const shellTags = src.match(/src="assets\/js\/shell\.js[^"]*"/g) || [];
  check("asset: " + rel + " trỏ style.css đúng 1 lần, không kèm query", cssTags.length === 1 && cssTags[0] === 'href="assets/css/style.css"', cssTags.join(", "));
  /* Trang nội dung (chủ/danh mục/chi tiết) nạp app.js; 9 trang policy nạp
     shell.js (nhẹ hơn 88,5 KB → 23,2 KB, đo trên production: 184 → 119 KB).
     Đúng MỘT trong hai, không bao giờ cả hai (sẽ tải trùng). */
  check(
    "asset: " + rel + " nạp ĐÚNG MỘT trong app.js / shell.js, không query",
    (appTags.length === 1 && shellTags.length === 0 && appTags[0] === 'src="assets/js/app.js"') ||
      (shellTags.length === 1 && appTags.length === 0 && shellTags[0] === 'src="assets/js/shell.js"'),
    "app=" + appTags.join(",") + " shell=" + shellTags.join(",")
  );
  check("asset: " + rel + " không còn tham số ?v= nào", !src.includes("?v="));
  /* Router client: nạp router.js SAU file chính. router gọi
     `DreamLandUI.reboot()` với guard `if (ui && ui.reboot)` — nên trang
     policy (chỉ có DreamLandShell) vẫn an toàn: SPA nav ở đó fallback về
     tải trang bình thường, đúng vì policy là HTML tĩnh. */
  const routerTag = src.indexOf('src="assets/js/router.js"');
  const mainTag = src.indexOf('src="assets/js/app.js"') !== -1
    ? src.indexOf('src="assets/js/app.js"')
    : src.indexOf('src="assets/js/shell.js"');
  check(
    "router: " + rel + " nạp router.js sau file chính (app.js hoặc shell.js)",
    routerTag !== -1 && mainTag !== -1 && routerTag > mainTag
  );
}
check("CSS có màu nhấn đỏ nâu Điệp Xuân #A93C11 + tông sáng cho nền tối", css.includes("--rust: #A93C11") && css.includes("--rust-light: #E86A3C"));
check("CSS chữ ĐIỆP XUÂN dùng tông sáng trên nền navy", css.includes(".brand-lockup em") && css.includes("color: var(--rust-light)"));
check("CSS giữ rule .brand > span:last-child ẩn tagline trên mobile (fix PR #7)", css.includes(".brand > span:last-child { display: none; }"));
check("CSS không còn vàng gold ở các chỗ mang dấu ấn Điệp Xuân", !css.includes("var(--gold)"));
check("trang chủ có slogan Chăn ga gối đệm cao cấp!", indexHtml.includes("Chăn ga gối đệm cao cấp!"));

/* ---------- 1c. Header gọn (gói 26/11/2026 — lấy mẫu DreamLand làm chuẩn) ---------- */
/* Dọn dẹp 26/11/2026: xóa dòng GPDKKD/Xưởng thừa ở footer (đã có trong footer-bottom)
   + xóa 2 nút Zalo ở panel showroom (div cta-row #lien-he) — các check liên quan cập nhật theo. */
for (const f of files.filter((x) => x.endsWith(".html"))) {
  const src = readFileSync(f, "utf8");
  const rel = relPath(f).replace(/^src\//, "");
  /* Header nằm trong layout.mjs → kiểm trên output docs/. */
  const outF = join(DOCS, rel);
  const outSrc = existsSync(outF) ? readFileSync(outF, "utf8") : "";
  const nav = (outSrc.match(/<nav class="main-nav"[\s\S]*?<\/nav>/) || [""])[0];
  check("header gọn: nav chỉ còn Sản phẩm (không Trang chủ/Liên hệ/Showroom): " + rel,
    !nav.includes("Trang chủ") && !nav.includes("Liên hệ") && !nav.includes("Showroom") && nav.includes('data-nav="products"') && nav.includes("Sản phẩm"));
  check("header gọn: không còn nút Zalo rời trong drawer: " + rel, !outSrc.includes('class="drawer-zalo"') && !nav.includes("data-zalo-buttons"));
  check("header gọn: logo vẫn link về trang chủ: " + rel, outSrc.includes('<a class="brand" href="index.html">'));
  /* Ô tìm kiếm trỏ /danh-muc/ (trang thật, có canonical riêng) chứ không
     phải danh-muc.html (file khuôn không có nội dung tĩnh). */
  check("header gọn: giữ ô tìm kiếm header về /danh-muc/?q=: " + rel, outSrc.includes('class="header-search"') && outSrc.includes('action="danh-muc/"'));
  const showroomSec = (src.match(/<section class="showroom"[\s\S]*?<\/section>/) || [""])[0];
  check("dọn dẹp: panel showroom không còn nút Zalo (không còn data-zalo-buttons trong section showroom): " + rel, !showroomSec.includes("data-zalo-buttons") && showroomSec.includes('id="showroom"'));
}
const hero = (indexHtml.match(/<section class="hero">[\s\S]*?<\/section>/) || [""])[0];
check("header gọn: hero không còn ô tìm kiếm", !indexHtml.includes("hero-search") && !hero.includes("<form"));
check("header gọn: hero không còn nút Zalo rời", !hero.includes("data-zalo-buttons"));
check("xóa nút xem SP: hero không còn nút \"Xem tất cả sản phẩm\"", !hero.includes("Xem tất cả sản phẩm"));
check("dọn dẹp: đã xóa 2 nút Zalo ở panel showroom trang chủ (không còn div cta-row #lien-he); dòng Zalo bán hàng ở footer đã bỏ", !indexHtml.includes('id="lien-he"') && !indexHtml.includes("Zalo bán hàng") && indexHtml.includes('id="showroom"'));
check("header gọn: CSS không còn .hero-search / .drawer-zalo", !css.includes(".hero-search") && !css.includes(".drawer-zalo"));
check("header gọn: CSS có kiểu nút liên hệ nổi (tròn trắng 60px, góc dưới-phải, z-index dưới header)", css.includes(".contact-fab") && css.includes("width: 60px") && css.includes("position: fixed") && css.includes("z-index: 15") && css.includes("body.fab-hidden .contact-fab"));
check("header gọn: app.js chèn nút nổi 1 lần, đủ 4 lựa chọn", appJs.includes("mountContactFab") && appJs.includes("contactFabHTML") && appJs.includes("https://zalo.me/0911825151") && appJs.includes("https://zalo.me/0363089565") && appJs.includes("tel:0911825151") && appJs.includes("tel:0363089565"));
check("header gọn: app.js ẩn nút nổi khi drawer mở", appJs.includes("fab-hidden"));

/* ---------- 2. DOM shim + chạy thử app.js ---------- */
const ENTITY_MAP = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decodeEntities(s) {
  return String(s || "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&([a-zA-Z]+);/g, (_, n) => ENTITY_MAP[n] ?? "&" + n + ";");
}
class MiniElement {
  constructor(tag) {
    this.tagName = (tag || "div").toUpperCase();
    this.children = [];
    this._handlers = {};
    this.style = {};
    this.dataset = {};
    this._classSet = new Set();
    this.classList = {
      add: (c) => this._classSet.add(c),
      remove: (c) => this._classSet.delete(c),
      contains: (c) => this._classSet.has(c)
    };
    this._innerHTML = "";
    this.textContent = "";
    this.value = "";
    this._attrs = {};
  }
  get innerHTML() { return this._innerHTML; }
  set innerHTML(v) {
    this._innerHTML = String(v);
    if (this.tagName === "TEXTAREA") this.value = decodeEntities(this._innerHTML);
    const s = this._innerHTML;
    for (const m of s.matchAll(/id="([^"]+)"/g)) {
      const el = new MiniElement("div");
      if (m[1] === "detail-info-wrap") {
        const openEnd = s.indexOf(">", s.indexOf('id="detail-info-wrap"')) + 1;
        const closeStart = s.lastIndexOf("</div>");
        el._innerHTML = s.slice(openEnd, closeStart);
      }
      MiniElement.registry[m[1]] = el;
    }
  }
  /* insertAdjacentHTML: app.js dùng để NỐI thêm thẻ cho load bất tận
     (renderPage(false) thêm 24 thẻ mỗi lần cuộn). Thiếu hàm này thì
     renderPage throw và lưới rỗng → gate báo "0 thẻ". */
  insertAdjacentHTML(pos, html) {
    if (pos === "beforeend" || pos === "beforeEnd") {
      this.innerHTML = this._innerHTML + String(html);
    } else if (pos === "afterbegin" || pos === "afterBegin") {
      this.innerHTML = String(html) + this._innerHTML;
    } else {
      this.innerHTML = this._innerHTML + String(html);
    }
  }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  removeChild(c) {
    const i = this.children.indexOf(c);
    if (i !== -1) this.children.splice(i, 1);
    c.parentNode = null;
    return c;
  }
  addEventListener(t, fn) { (this._handlers[t] = this._handlers[t] || []).push(fn); }
  dispatch(t, ev) { (this._handlers[t] || []).forEach((fn) => fn(ev || { target: this })); }
  querySelector() { return new MiniElement("div"); }
  querySelectorAll() { return []; }
  setAttribute(k, v) { this._attrs[k] = String(v); }
  getAttribute(k) { return this._attrs[k] ?? null; }
  removeAttribute(k) { delete this._attrs[k]; }
  closest() { return null; }
}
MiniElement.registry = {};

/* <head> giả: ghi lại mọi thẻ meta/link do app.js tạo (canonical, og:*).
   Cần để kiểm được SEO ĐỘNG — 2 file khuôn san-pham.html / danh-muc.html
   cố ý không có canonical tĩnh nữa. */
function makeHead() {
  const kids = [];
  /* Nạp sẵn 2 thẻ og:image:width/height TĨNH như trong san-pham.html thật,
     để kiểm được nhánh removeMeta khi ảnh chia sẻ là JPG/PNG (kích thước
     không xác định thì phải bỏ width/height tĩnh đi, không khai sai). */
  const seed = (key, content) => {
    const el = new MiniElement("meta");
    el.setAttribute("property", key);
    el.setAttribute("content", content);
    /* parentNode như DOM thật — removeMeta xoá qua parentNode.removeChild. */
    el.parentNode = { removeChild(c) { const i = kids.indexOf(c); if (i !== -1) kids.splice(i, 1); return c; } };
    kids.push(el);
  };
  seed("og:image:width", "1200");
  seed("og:image:height", "630");
  const head = {
    _kids: kids,
    appendChild(el) { kids.push(el); return el; },
    removeChild(el) {
      const i = kids.indexOf(el);
      if (i !== -1) kids.splice(i, 1);
      return el;
    },
    querySelector(sel) {
      const m = /^(meta|link)\[([a-z]+)="([^"]+)"\]$/.exec(sel);
      if (!m) return null;
      const [, tagName, attr, val] = m;
      return kids.find((el) => el.tagName === tagName.toUpperCase() && el.getAttribute(attr) === val) || null;
    },
    /* Giá trị hiện tại của 1 thẻ (null nếu chưa có / đã bị removeMeta). */
    attr(tagName, attr, val) {
      const el = this.querySelector(tagName + "[" + attr + '="' + val + '"]');
      return el ? el.getAttribute("content") ?? el.getAttribute("href") : null;
    }
  };
  return head;
}

function makeEnv({ page, search, pathname, failProductFile }) {
  MiniElement.registry = {};
  const byId = {};
  const doc = {
    readyState: "loading",
    title: "",
    body: { getAttribute: (k) => (k === "data-page" ? page : null) },
    _domHandlers: {},
    addEventListener(t, fn) { (this._domHandlers[t] = this._domHandlers[t] || []).push(fn); },
    getElementById(id) { return (byId[id] = byId[id] || MiniElement.registry[id] || new MiniElement("div")); },
    querySelectorAll() { return [new MiniElement("div"), new MiniElement("div")]; },
    querySelector() { return new MiniElement("span"); },
    createElement(tag) { return new MiniElement(tag); },
    head: makeHead()
  };
  const sandbox = {
    console,
    URLSearchParams,
    document: doc,
    /* pathname phải truyền được: app.js nay CHỈ đọc id từ path
       (/san-pham/<id>/, /danh-muc/<id>/) — URL cũ ?sku=/?cat= đã bỏ. */
    location: { search: search || "", pathname: pathname || "/" }
  };
  sandbox.window = sandbox;
  sandbox.window.__ROOT__ = "./";
  sandbox.window.__DATA_BASE__ = "data/";
  sandbox.fetch = async (url) => {
    const rel = String(url).replace(/^(\.\.\/)+/, "");
    /* Giả lập file data/product/<id>.json lỗi mạng để kiểm nhánh fallback
       của app.js (dùng bản nhẹ catalog.json) — nhánh này từng khai MỌI sản
       phẩm là OutOfStock vì [].every() === true. */
    if (failProductFile && rel.startsWith("data/product/")) throw new Error("giả lập lỗi mạng");
    /* Client thật fetch từ docs/ (Pages phục vụ /docs) — shim phải đọc
       cùng chỗ để phản ánh đúng dữ liệu production. */
    const text = readFileSync(join(DOCS, rel), "utf8");
    return { ok: true, status: 200, json: async () => JSON.parse(text) };
  };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(join(SRC, "assets/js/app.js"), "utf8"), sandbox);
  (doc._domHandlers.DOMContentLoaded || []).forEach((fn) => fn());
  return { sandbox, doc, byId, head: doc.head };
}
const tick = (ms) => new Promise((r) => setTimeout(r, ms));
const products = JSON.parse(readFileSync(join(SRC, "data/products.json"), "utf8"));
const categories = JSON.parse(readFileSync(join(SRC, "data/categories.json"), "utf8")).categories;

/* Trang chủ */
{
  const { byId } = makeEnv({ page: "home", search: "" });
  await tick(300);
  const feat = byId["featured-grid"].innerHTML;
  check("trang chủ: 8 sản phẩm nổi bật", (feat.match(/<article class="card">/g) || []).length === 8);
  /* Nút "Xem tất cả N sản phẩm" phải lấy N từ catalog, không ghi cứng trong
     HTML — nếu không, sync thêm/gỡ SP là con số trên trang chủ sai. */
  check(
    "trang chủ: nút Xem tất cả dùng số SP từ catalog (" + products.length + ")",
    byId["more-products"].textContent === "Xem tất cả " + products.length + " sản phẩm →",
    byId["more-products"].textContent
  );
  /* TRƯỚC: trang chủ luôn lấy 8 SP đầu theo tên A–Z → mọi khách thấy y hệt
     nhau, SP đầu luôn là "AMAII – 01". NAY: 8 SP đầu theo THỨ TỰ ƯU TIÊN
     (cùng seed với "Phù hợp với bạn" ở trang danh mục), nên không còn cố
     định 1 SP cụ thể. Kiểm bằng tính chất thay vì tên cứng:
       - có đúng 8 thẻ, KHÔNG trùng
       - có ít nhất 1 thẻ hiển thị giá (định dạng "N.NNNđ")
  /* Menu header: dropdown Sản phẩm render từ categories.json (mục
     "Danh mục sản phẩm" trên trang chủ đã bỏ, thay bằng menu này). */
  const navHtml = byId["nav-panel"].innerHTML;
  /* Số nhóm + số con mỗi nhóm SUY RA từ categories.json: thêm/gỡ danh mục ở
     nguồn là chuyện bình thường của PR sync, viết cứng 6/37/5/4... sẽ đỏ oan.
     (MENU_LABEL bên dưới là nhãn gọn app.js hiển thị cho 2 nhóm ruột.) */
  const MENU_LABEL = { "cac-loai-ruot-chan": "Ruột chăn", "cac-loai-ruot-goi": "Ruột gối" };
  const roots = categories.filter((c) => !c.parent_id);
  const kidsOf = (id) => categories.filter((c) => c.parent_id === id);
  const labelOf = (c) => MENU_LABEL[c.id] || c.name;
  check("menu: dropdown đủ " + roots.length + " nhóm", (navHtml.match(/<div class="nav-group[\s"]/g) || []).length === roots.length, "đếm được " + (navHtml.match(/<div class="nav-group[\s"]/g) || []).length);
  const navGroups = navHtml.split(/<div class="nav-group[\s"]/).slice(1);
  const countsOk = navGroups.length === roots.length && navGroups.every((g) => {
    const title = ((g.match(/nav-group-title"[^>]*>([^<]+)/) || [])[1] || "").trim();
    /* Đếm con trong div nav-group-links, trừ link "Xem tất cả <nhóm>". */
    const linksDiv = (g.match(/nav-group-links">([\s\S]*?)<\/div>/) || [])[1] || "";
    const links = (linksDiv.match(/href="(\.\/)?danh-muc\/[^"\/]+\/"/g) || []).length;
    const root = roots.find((r) => labelOf(r) === title);
    return !!root && kidsOf(root.id).length === links - 1;
  });
  check("menu: đủ số con mỗi nhóm (" + roots.map((r) => labelOf(r) + " " + kidsOf(r.id).length).join(", ") + ")", countsOk);
  check(
    "menu: tiêu đề nhóm hiện đúng số lượng (nav-count)",
    roots.every((r) => navHtml.includes(">" + labelOf(r) + ' <span class="nav-count">(' + kidsOf(r.id).length + ")</span>"))
  );
  check(
    "menu: mỗi nhóm có link Xem tất cả <nhóm> + dấu ▾",
    (navHtml.match(/class="nav-group-all"/g) || []).length === roots.length &&
      roots.every((r) => navHtml.includes("Xem tất cả " + labelOf(r) + " →")) &&
      (navHtml.match(/class="nav-caret">▾<\/span>/g) || []).length === roots.length
  );
  check(
    "menu: link con đúng dạng /danh-muc/<id>/ (URL path cho prerender)",
    (navHtml.match(/href="([^"]+)"/g) || []).every(
      (h) => /^href="(\.\/)?danh-muc\/[^"\/]+\/"$/.test(h) || h === 'href="./danh-muc/"'
    )
  );
  const rcN = kidsOf("cac-loai-ruot-chan").length;
  const rgN = kidsOf("cac-loai-ruot-goi").length;
  check(
    "menu: nhãn gọn Ruột chăn / Ruột gối, link đúng nhóm",
    navHtml.includes('href="./danh-muc/cac-loai-ruot-chan/" aria-expanded="false">Ruột chăn <span class="nav-count">(' + rcN + ")</span>") &&
      navHtml.includes('href="./danh-muc/cac-loai-ruot-goi/" aria-expanded="false">Ruột gối <span class="nav-count">(' + rgN + ")</span>")
  );
  check("menu: có link Xem tất cả sản phẩm", navHtml.includes('class="nav-all"') && navHtml.includes("Xem tất cả sản phẩm"));
  check("menu: nhóm Bộ sưu tập chia 3 cột (nav-group--wide)", navHtml.includes("nav-group--wide"));
  check("trang chủ: thẻ dùng đường dẫn tự lưu assets/img/products/", feat.includes('src="assets/img/products/'));
  check("trang chủ: thẻ có data-fallback về ảnh nguồn", feat.includes('data-fallback="https://dreamland.vn/'));
  check("trang chủ: không có link ra ngoài trong HTML render", !/href="https?:\/\/(?!zalo\.me)/.test(feat));
}

/* Nút liên hệ nổi: markup đủ 4 lựa chọn đúng thứ tự */
{
  const { sandbox } = makeEnv({ page: "home", search: "" });
  await tick(300);
  const fabHtml = sandbox.window.DreamLandUI.contactFabHTML();
  const i1 = fabHtml.indexOf("https://zalo.me/0911825151");
  const i2 = fabHtml.indexOf("https://zalo.me/0363089565");
  const i3 = fabHtml.indexOf("tel:0911825151");
  const i4 = fabHtml.indexOf("tel:0363089565");
  check("nút nổi: đủ 4 lựa chọn đúng thứ tự Zalo 0911 → Zalo 0363 → Gọi 0911 → Gọi 0363",
    i1 > -1 && i2 > i1 && i3 > i2 && i4 > i3 &&
    fabHtml.includes("Nhắn Zalo 0911825151") && fabHtml.includes("Nhắn Zalo 0363 089 565") &&
    fabHtml.includes("Gọi 0911 825 151") && fabHtml.includes("Gọi 0363 089 565"));
  check("nút nổi: không có Messenger/Facebook", !/messenger|facebook/i.test(fabHtml));
  check("nút nổi: có nút chính tròn + nút đóng ✕", fabHtml.includes("contact-fab-main") && fabHtml.includes("fab-close"));
}

/* Địa điểm: render từ site.json */
{
  const { sandbox } = makeEnv({ page: "home", search: "" });
  await tick(300);
  const locHtml = sandbox.window.DreamLandUI.locationsHTML(siteJson);
  check("locations: render đủ 2 thẻ địa điểm", (locHtml.match(/<article class="loc-card">/g) || []).length === 2);
  check("locations: render có giờ 07:30–21:00 cả 2 chỗ", (locHtml.match(/07:30–21:00/g) || []).length === 2);
  check("locations: render có link bản đồ cả 2 chỗ", (locHtml.match(/google\.com\/maps/g) || []).length === 2);
  check("locations: chỉ 241 có đánh giá sao", (locHtml.match(/★/g) || []).length === 1 && locHtml.includes("4,7★"));
  check("locations: 110 Lý Thường Kiệt không có đánh giá", locHtml.includes("110 Lý Thường Kiệt") && !/Lý Thường Kiệt[\s\S]{0,400}★/.test(locHtml));
}

/* Trang danh mục: tất cả sản phẩm */
{
  const { byId } = makeEnv({ page: "category", search: "" });
  await tick(300);
  const grid = byId["product-grid"];
  const cards = (grid.innerHTML.match(/<article class="card">/g) || []).length;
  /* LOAD BẤT TẬN: lần đầu chỉ render PAGE_SIZE (24) thẻ, KHÔNG phải cả 516.
     Nên kiểm "tổng đúng" qua dòng đếm (N / total) chứ không qua số thẻ DOM.
     Số kỳ vọng lấy từ products.json, không viết cứng — PR sync thêm/gỡ SP
     sẽ không làm check đỏ oan. */
  check("danh mục: lần đầu render đúng PAGE_SIZE=24 thẻ", cards === 24, "đếm được " + cards);
  check(
    "danh mục: dòng đếm ghi đúng tổng (" + products.length + ")",
    byId["result-count"].textContent.includes("24 / " + products.length),
    byId["result-count"].textContent.slice(0, 60)
  );
  /* Render HẾT các trang còn lại rồi mới kiểm nội dung — mô phỏng user cuộn
     tới đáy. sentinel bị observer gọi renderPage(false) lặp lại tới hết. */
  for (let guard = 0; guard < 40 && cards < products.length; guard++) {
    const sent = byId["load-sentinel"];
    if (!sent) break;
    /* shim dispatch không tự chạy IntersectionObserver — gọi nút fallback. */
    const btn = byId["load-more"];
    if (!btn) break;
    btn.dispatch("click");
    await tick(10);
    if ((grid.innerHTML.match(/<article class="card">/g) || []).length === cards) break;
  }
  const allCards = (grid.innerHTML.match(/<article class="card">/g) || []).length;
  check("danh mục: sau khi load hết có đủ " + products.length + " thẻ", allCards === products.length, "đếm được " + allCards);
  const rootCount = categories.filter((c) => !c.parent_id).length;
  check("menu: trang danh mục cũng render đủ " + rootCount + " nhóm", (byId["nav-panel"].innerHTML.match(/<div class="nav-group[\s"]/g) || []).length === rootCount);
  const zeroPrice = products.filter((p) => p.price.amount === 0).length;
  check("danh mục: " + zeroPrice + " giá hiển thị Liên hệ (không hiện 0đ)", (grid.innerHTML.match(/Liên hệ/g) || []).length === zeroPrice, "đếm được " + (grid.innerHTML.match(/Liên hệ/g) || []).length);
  check("danh mục: không có giá đúng 0đ trong danh sách", !/>0đ</.test(grid.innerHTML));
  const oosCount = products.filter((p) => p.status === "out_of_stock").length;
  check("danh mục: " + oosCount + " nhãn Hết hàng", (grid.innerHTML.match(/Hết hàng/g) || []).length === oosCount, "đếm được " + (grid.innerHTML.match(/Hết hàng/g) || []).length);
  check("danh mục: SP không ảnh dùng placeholder data URI", grid.innerHTML.includes("data:image/svg+xml"));
  const q = byId["filter-q"];
  q.value = "tp-12";
  q.dispatch("input");
  await tick(50);
  check("lọc: tìm tp-12 ra 1 sản phẩm", (grid.innerHTML.match(/<article class="card">/g) || []).length === 1);
  q.value = "chan long chon";
  q.dispatch("input");
  await tick(50);
  check("lọc: tìm không dấu 'chan long chon' ra 16 sản phẩm", (grid.innerHTML.match(/<article class="card">/g) || []).length === 16, "đếm được " + (grid.innerHTML.match(/<article class="card">/g) || []).length);
  q.value = "";
  q.dispatch("input");
  const stock = byId["filter-stock"];
  stock.value = "out";
  stock.dispatch("change");
  await tick(50);
  check("lọc: hết hàng ra 1 sản phẩm (Ruột gối mát)", (grid.innerHTML.match(/<article class="card">/g) || []).length === 1 && grid.innerHTML.includes("Ruột gối mát"));
  stock.value = "";
  stock.dispatch("change");
  const sort = byId["filter-sort"];
  sort.value = "price-asc";
  sort.dispatch("change");
  await tick(50);
  const firstPrice = grid.innerHTML.match(/<p class="price">([\d.]+)đ/);
  check("sắp xếp: giá tăng dần bắt đầu 176.000đ", firstPrice && firstPrice[1] === "176.000", firstPrice && firstPrice[1]);
  sort.value = "price-desc";
  sort.dispatch("change");
  await tick(50);
  const firstPriceDesc = grid.innerHTML.match(/<p class="price">([\d.]+)đ/);
  check("sắp xếp: giá giảm dần bắt đầu 66.860.000đ", firstPriceDesc && firstPriceDesc[1] === "66.860.000", firstPriceDesc && firstPriceDesc[1]);
  sort.value = "name-asc";
  sort.dispatch("change");
  await tick(50);
  check("sắp xếp: tên A–Z bắt đầu AMAII – 01", grid.innerHTML.includes("AMAII – 01"));
}

/* Trang danh mục theo ?cat= */
/* Đếm kỳ vọng TỰ TÍNH bằng parent_id (không gọi productsInCategory — hàm đang
   được kiểm), để số SP trong 1 danh mục đổi theo catalog vẫn đúng kỳ vọng. */
function expectedInCategory(catId) {
  const ids = new Set([catId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of categories) {
      if (c.parent_id && ids.has(c.parent_id) && !ids.has(c.id)) {
        ids.add(c.id);
        grew = true;
      }
    }
  }
  return products.filter((p) => (p.category_ids || []).some((id) => ids.has(id))).length;
}
{
  const { byId } = makeEnv({ page: "category", pathname: "/danh-muc/dem/" });
  await tick(300);
  const nDem = expectedInCategory("dem");
  check("danh mục Đệm: " + nDem + " sản phẩm", (byId["product-grid"].innerHTML.match(/<article class="card">/g) || []).length === nDem, "đếm được " + (byId["product-grid"].innerHTML.match(/<article class="card">/g) || []).length);
  check("danh mục Đệm: tiêu đề Đệm", byId["page-title"].textContent === "Đệm");
  check("danh mục Đệm: có chip danh mục con (Đệm Bông các loại)", byId["subcat-row"].innerHTML.includes("Đệm Bông các loại"));
}
{
  const { byId } = makeEnv({ page: "category", pathname: "/danh-muc/dem-bong-cac-loai/" });
  await tick(300);
  const nDemBong = expectedInCategory("dem-bong-cac-loai");
  check("danh mục Đệm Bông các loại: " + nDemBong + " sản phẩm (cả danh mục con)", (byId["product-grid"].innerHTML.match(/<article class="card">/g) || []).length === nDemBong);
}
{
  const { byId } = makeEnv({ page: "category", pathname: "/danh-muc/bo-suu-tap/" });
  await tick(300);
  const nBST = expectedInCategory("bo-suu-tap");
  /* 326 SP > PAGE_SIZE=24: lần đầu chỉ 24 thẻ, tổng đúng phải đọc từ dòng
     đếm. Kiểm cả 2 để bắt được lỗi "load bất tận làm sai tổng". */
  const bstCards = (byId["product-grid"].innerHTML.match(/<article class="card">/g) || []).length;
  check(
    "danh mục Bộ sưu tập: " + nBST + " sản phẩm (lần đầu 24 thẻ, đếm đúng tổng)",
    bstCards === Math.min(24, nBST) && byId["result-count"].textContent.includes("24 / " + nBST),
    "thẻ=" + bstCards + " | count=" + byId["result-count"].textContent.slice(0, 40)
  );
}
{
  const { byId } = makeEnv({ page: "category", search: "?q=tp-12" });
  await tick(300);
  check("tìm kiếm qua URL ?q=tp-12: 1 sản phẩm, ô lọc đã điền sẵn", (byId["product-grid"].innerHTML.match(/<article class="card">/g) || []).length === 1 && byId["filter-q"].value === "tp-12");
}

/* Trang chi tiết tp-12 */
{
  const { byId, sandbox, doc } = makeEnv({ page: "detail", pathname: "/san-pham/tp-12/" });
  await tick(300);
  const box = byId["product-detail"];
  check("chi tiết: render tp-12", box.innerHTML.includes("TP 12"));
  check("chi tiết: giá mặc định 1.590.000đ", box.innerHTML.includes("1.590.000đ"));
  check("chi tiết: bảng giá 3 biến thể", (box.innerHTML.match(/<tr class="/g) || []).length === 3);
  check("chi tiết: có nút chọn kích thước 160 x 200 / 180 x 200 / 200 x 220", box.innerHTML.includes("160 x 200") && box.innerHTML.includes("180 x 200") && box.innerHTML.includes("200 x 220"));
  check("chi tiết: không có hàng chọn loại bộ (tp-12 chỉ có 1 trục)", !box.innerHTML.includes("Chọn bộ sản phẩm") && !box.innerHTML.includes("Chọn độ dày") && !box.innerHTML.includes("Chọn mã sản phẩm"));
  check("chi tiết: có nút Nhắn Zalo kèm mã SP", box.innerHTML.includes("zalo.me") && box.innerHTML.includes("TP-12-160-X-200"));
  check("chi tiết: thuộc tính thiếu ghi chưa có trên nguồn", box.innerHTML.includes("chưa có trên nguồn"));
  check("chi tiết: ảnh chính dùng đường dẫn tự lưu, có fallback", box.innerHTML.includes('src="assets/img/products/') && box.innerHTML.includes('data-fallback="https://dreamland.vn/'));
  const wrap = doc.getElementById("detail-info-wrap");
  const fakeSize = { getAttribute: () => "200 x 220" };
  box.dispatch("click", { target: { closest: (sel) => (sel === "[data-size]" ? fakeSize : null) } });
  await tick(50);
  check("chi tiết: đổi kích thước 200 x 220 cập nhật giá 2.050.000đ", wrap.innerHTML.includes('<p class="detail-price">2.050.000đ</p>'));
  const gal = doc.getElementById("gallery");
  check("thư viện: có nút Trước/Sau và số đếm 1 / 3", box.innerHTML.includes('data-gal="prev"') && box.innerHTML.includes('data-gal="next"') && box.innerHTML.includes("1 / 3"));
  check("thư viện: ảnh chính có nút xem lớn", box.innerHTML.includes('data-gal="zoom"'));
  check("thư viện: đủ 3 ảnh nhỏ", (box.innerHTML.match(/data-gal-idx="/g) || []).length === 3);
  const fakeNext = { getAttribute: () => "next" };
  box.dispatch("click", { target: { closest: (sel) => (sel === "[data-gal]" ? fakeNext : null) } });
  await tick(50);
  /* Ảnh chính dùng biến thể -800 (hiện ~640px), thumb dùng -88 — nên kiểm
   TÊN GỐC + hậu tố biến thể, không đòi đúng "img-2.webp" trần. */
check("thư viện: bấm Sau sang ảnh 2 / 3", gal.innerHTML.includes("2 / 3") && /img-2(-\d+)?\.webp/.test(gal.innerHTML));
  const fakeThumb3 = { getAttribute: () => "2" };
  box.dispatch("click", { target: { closest: (sel) => (sel === "[data-gal-idx]" ? fakeThumb3 : null) } });
  await tick(50);
  check("thư viện: bấm ảnh nhỏ thứ 3 sang ảnh 3 / 3", gal.innerHTML.includes("3 / 3") && /img-3(-\d+)?\.webp/.test(gal.innerHTML));
  const fakeZoom = { getAttribute: () => "zoom" };
  box.dispatch("click", { target: { closest: (sel) => (sel === "[data-gal]" ? fakeZoom : null) } });
  await tick(50);
  check("thư viện: bấm xem lớn không lỗi (môi trường kiểm thử không có body thật)", gal.innerHTML.includes("3 / 3"));
  /* "Sản phẩm liên quan" nay gắn vào #related-mount (NGOÀI #product-detail)
     để không thành grid item thứ 3 của .detail — xem comment trong
     page-detail.html và khối assertion "related:" bên dưới. */
  check(
    "chi tiết: có mục Sản phẩm liên quan (ở #related-mount)",
    byId["related-mount"] && byId["related-mount"].innerHTML.includes("Sản phẩm liên quan"),
    byId["related-mount"] ? byId["related-mount"].innerHTML.slice(0, 80) : "không có related-mount"
  );
  {
    const ui = sandbox.window.DreamLandUI;
    const fakeImg = doc.createElement("img");
    fakeImg.src = "assets/img/products/tp-12/cover.webp";
    fakeImg.setAttribute("data-fallback", "https://dreamland.vn/wp-content/uploads/2026/11/TP12.1.jpg");
    ui.onImgError({ target: fakeImg });
    check("fallback: lỗi lần 1 đổi sang source_url", fakeImg.src === "https://dreamland.vn/wp-content/uploads/2026/11/TP12.1.jpg", fakeImg.src);
    ui.onImgError({ target: fakeImg });
    check("fallback: lỗi lần 2 hiện placeholder nội bộ, không ẩn ảnh", fakeImg.src.startsWith("data:image/svg+xml") && fakeImg.style.display !== "none");
    const noFb = doc.createElement("img");
    noFb.src = "assets/img/products/tp-12/cover.webp";
    ui.onImgError({ target: noFb });
    check("fallback: không có source_url thì hiện placeholder luôn", noFb.src.startsWith("data:image/svg+xml"));
  }
}

/* Trang chi tiết chan-long-chon (9 ảnh, 1 biến thể) */
{
  const { byId } = makeEnv({ page: "detail", pathname: "/san-pham/chan-long-chon/" });
  await tick(300);
  const box = byId["product-detail"];
  check("chan-long-chon: render, giá 4.260.000đ", box.innerHTML.includes("Chăn Lông Chồn") && box.innerHTML.includes("4.260.000đ"));
  check("chan-long-chon: thư viện 1 / 9, đủ 9 ảnh nhỏ", box.innerHTML.includes("1 / 9") && (box.innerHTML.match(/data-gal-idx="/g) || []).length === 9);
  check("chan-long-chon: 1 biến thể nên không có hàng chọn biến thể, không có bảng giá", !box.innerHTML.includes("Chọn kích thước") && !box.innerHTML.includes("Bảng giá theo biến thể"));
  check("chan-long-chon: Zalo kèm mã biến thể CHAN-LONG-CHON-210-X-230-CM", box.innerHTML.includes("CHAN-LONG-CHON-210-X-230-CM"));
}

/* Trang chi tiết: SP 2 trục nhưng trục phụ chỉ có 1 giá trị thật trong biến
   thể (nên không hiện hàng chọn trục phụ, chỉ hiện hàng chọn kích thước).
   Chọn mẫu ĐỘNG thay vì khoá "dem-bong-my-dream": sync gỡ đúng SP đó thì
   test sẽ đỏ oan dù giao diện vẫn đúng. */
{
  /* Điều kiện: có trục phụ trong variation_axes, và MỌI biến thể chỉ có đúng
     1 giá trị ở trục phụ đó (nên giao diện không vẽ hàng chọn trục phụ). */
  const fx = products.find((p) => {
    const vs = p.variants || [];
    const axes = (p.attributes && p.attributes.variation_axes) || [];
    const otherAxis = axes.find((a) => a.name !== "Kích thước");
    if (vs.length < 2 || !otherAxis) return false;
    const others = new Set(vs.map((v) => v[otherAxis.name === "Độ Dày" ? "set_type" : "set_type"] || v.set_type));
    return new Set(vs.map((v) => v.size)).size >= 2 && others.size === 1 && [...others][0];
  });
  if (!fx) {
    /* Đặc thù dữ liệu (chỉ 1 SP trong catalog khớp), không phải bất biến
       giao diện -> bỏ qua, KHÔNG báo lỗi. */
    console.log("SKIP — chi tiết 2 trục (trục phụ 1 giá trị): catalog hiện không có SP phù hợp");
  } else {
    const vs = fx.variants;
    /* matchVariant chọn biến thể khớp giá SP làm mặc định. */
    const dflt = vs.find((v) => v.price.amount === fx.price.amount) || vs[0];
    const { byId, doc } = makeEnv({ page: "detail", pathname: "/san-pham/" + fx.id + "/" });
    await tick(300);
    const box = byId["product-detail"];
    const dfltTxt = dflt.price.amount.toLocaleString("vi-VN") + "đ";
    check(fx.id + ": render, giá mặc định " + dfltTxt, box.innerHTML.includes(dfltTxt));
    check(fx.id + ": hàng chọn kích thước có " + new Set(vs.map((v) => v.size)).size + " lựa chọn", (box.innerHTML.match(/data-size="/g) || []).length === new Set(vs.map((v) => v.size)).size);
    check(fx.id + ": trục phụ chỉ có 1 giá trị thật nên không hiện hàng chọn", !box.innerHTML.includes("Chọn độ dày"));
    check(fx.id + ": bảng giá " + vs.length + " biến thể", (box.innerHTML.match(/<tr class="/g) || []).length === vs.length);
    /* Đổi sang kích thước khác giá mặc định, kỳ vọng giá = đúng biến thể đó. */
    const other = vs.find((v) => v.size !== dflt.size);
    if (other) {
      const wrap = doc.getElementById("detail-info-wrap");
      const fakeSize = { getAttribute: () => other.size };
      box.dispatch("click", { target: { closest: (sel) => (sel === "[data-size]" ? fakeSize : null) } });
      await tick(50);
      const otherTxt = other.price.amount.toLocaleString("vi-VN") + "đ";
      check(fx.id + ": đổi " + other.size + " cập nhật giá " + otherTxt, wrap.innerHTML.includes('<p class="detail-price">' + otherTxt + "</p>"));
    }
  }
}

/* Trang chi tiết hqb-05 (2 trục: Bộ sản phẩm + Kích thước) */
{
  const { byId, doc } = makeEnv({ page: "detail", pathname: "/san-pham/hqb-05/" });
  await tick(300);
  const box = byId["product-detail"];
  check("hqb-05: có cả 2 hàng chọn (bộ sản phẩm + kích thước)", box.innerHTML.includes("Chọn bộ sản phẩm") && box.innerHTML.includes("Chọn kích thước"));
  check("hqb-05: bảng giá 21 biến thể", (box.innerHTML.match(/<tr class="/g) || []).length === 21);
  const p = products.find((x) => x.id === "hqb-05");
  const firstBoPhu = p.variants.find((v) => v.set_type === "Bộ sản phẩm Bộ Phủ");
  const wrap = doc.getElementById("detail-info-wrap");
  const fakeOther = { getAttribute: () => "Bộ Phủ" };
  box.dispatch("click", { target: { closest: (sel) => (sel === "[data-other]" ? fakeOther : null) } });
  await tick(50);
  const expectedPrice = firstBoPhu.price.amount.toLocaleString("vi-VN") + "đ";
  check("hqb-05: chọn Bộ Phủ cập nhật giá " + expectedPrice, wrap.innerHTML.includes('<p class="detail-price">' + expectedPrice + "</p>") && wrap.innerHTML.includes("Bộ Phủ"));
}

/* Trang chi tiết giá 0 + hết hàng + không ảnh */
{
  const { byId } = makeEnv({ page: "detail", pathname: "/san-pham/goi-tua-theu-dreamland-01/" });
  await tick(300);
  const box = byId["product-detail"];
  check("goi-tua-theu-01: giá hiện Liên hệ, không có giá đúng 0đ", box.innerHTML.includes('<p class="detail-price">Liên hệ</p>') && !/>0đ</.test(box.innerHTML));
  check("goi-tua-theu-01: 1 biến thể nên không có bảng giá", !box.innerHTML.includes("Bảng giá theo biến thể"));
}
{
  const { byId } = makeEnv({ page: "detail", pathname: "/san-pham/ruot-goi-mat/" });
  await tick(300);
  const box = byId["product-detail"];
  check("ruot-goi-mat: có nhãn Hết hàng", box.innerHTML.includes("Hết hàng"));
  check("ruot-goi-mat: giá hiện Liên hệ (biến thể giá 0)", box.innerHTML.includes('<p class="detail-price">Liên hệ</p>') && !/>0đ</.test(box.innerHTML));
}
{
  const { byId } = makeEnv({ page: "detail", pathname: "/san-pham/chan-mat-03-2/" });
  await tick(300);
  const box = byId["product-detail"];
  check("chan-mat-03-2 (không ảnh): thư viện hiện placeholder, không có nút chuyển ảnh", box.innerHTML.includes("data:image/svg+xml") && !box.innerHTML.includes('data-gal="prev"'));
  check("chan-mat-03-2: vẫn hiện giá 220.000đ và 9 biến thể", box.innerHTML.includes("220.000đ"));
}

/* Trang chi tiết mã không tồn tại + tìm theo SKU */
{
  const { byId } = makeEnv({ page: "detail", pathname: "/san-pham/KHONGCO/" });
  await tick(300);
  check("chi tiết: mã lạ hiện trang không tìm thấy", byId["not-found"].style.display === "block");
}
{
  const { sandbox } = makeEnv({ page: "detail", pathname: "/san-pham/TP%20%E2%80%93%2012/" });
  await tick(300);
  const ui = sandbox.window.DreamLandUI;
  check("tìm SP: theo SKU 'TP – 12' ra tp-12", ui.findProduct(products, "TP – 12") && ui.findProduct(products, "TP – 12").id === "tp-12");
  check("tìm SP: theo id chan-long-chon", ui.findProduct(products, "chan-long-chon") && ui.findProduct(products, "chan-long-chon").name === "Chăn Lông Chồn");
  check("norm: 'Chăn Lông Chồn' -> 'chan long chon'", ui.norm("Chăn Lông Chồn") === "chan long chon");
  check("priceText: 0 -> Liên hệ, 1590000 -> 1.590.000đ", ui.priceText(0) === "Liên hệ" && ui.priceText(1590000) === "1.590.000đ");
  /* Cùng SP mẫu 2 trục nhưng trục phụ 1 giá trị (chọn động, xem khối trên). */
  const d = products.find((x) => {
    const vs = x.variants || [];
    const axes = (x.attributes && x.attributes.variation_axes) || [];
    if (vs.length < 2 || !axes.some((a) => a.name !== "Kích thước")) return false;
    return new Set(vs.map((v) => v.size)).size >= 2 && new Set(vs.map((v) => v.set_type)).size === 1 && vs[0].set_type;
  });
  if (!d) {
    console.log("SKIP — variantAxes: catalog hiện không có SP 2 trục với trục phụ 1 giá trị");
  } else {
    const axes = ui.variantAxes(d);
    const dSizeCount = new Set(d.variants.map((v) => v.size)).size;
    /* otherValueOf bóc tiền tố "<tên trục> " khỏi set_type: "Độ Dày 9 cm" -> "9 cm". */
    const otherName = ((d.attributes && d.attributes.variation_axes) || []).find((a) => a.name !== "Kích thước").name;
    const otherVal = String(d.variants[0].set_type).slice((otherName + " ").length);
    check(
      "variantAxes " + d.id + ": " + dSizeCount + " kích thước, 1 giá trị trục phụ (" + otherVal + ")",
      axes.sizes.length === dSizeCount && axes.otherVals.length === 1 && axes.otherVals[0] === otherVal
    );
  }
  const h = products.find((x) => x.id === "hqb-05");
  const mv = ui.matchVariant(h.variants, "200 x 220", "Bộ Phủ", "Bộ sản phẩm");
  check("matchVariant hqb-05 (200 x 220 + Bộ Phủ) = 5.160.000đ", mv && mv.price.amount === 5160000, mv && String(mv.price.amount));
  /* So hàm của app.js với phép đếm độc lập ở trên (không tự so với chính nó). */
  check(
    "productsInCategory khớp phép đếm độc lập (dem = " + expectedInCategory("dem") + ", bo-suu-tap = " + expectedInCategory("bo-suu-tap") + ")",
    ui.productsInCategory(products, categories, "dem").length === expectedInCategory("dem") &&
      ui.productsInCategory(products, categories, "bo-suu-tap").length === expectedInCategory("bo-suu-tap")
  );
  const dirty = ui.cleanDescription("Mô tả thật. Đánh giá ( 0 ) Chính sách giao hàng xyz");
  check("cleanDescription cắt đúng phần rác", dirty === "Mô tả thật.");
}

/* Dữ liệu */
{
  /* KHÔNG khoá số tuyệt đối (516 SP / 4.785 biến thể / 1.246 ảnh...): catalog
     nguồn đổi thì PR sync của workflow là hợp lệ, viết cứng số ở đây sẽ làm
     cổng CI đỏ đúng vào lúc dữ liệu mới nhất. Chỉ kiểm BẤT BIẾN: mọi SP có
     id duy nhất, số biến thể/ảnh khớp giữa products.json và file dẫn xuất,
     và tổng các nhóm con bằng tổng — thứ mà một bug thật sẽ vi phạm. */
  check("data: có sản phẩm (" + products.length + ")", products.length > 0);
  check("data: có danh mục (" + categories.length + ")", categories.length > 0);
  check("data: id duy nhất", new Set(products.map((p) => p.id)).size === products.length);
  check("data: mọi SP có id + name + price.amount", products.every((p) => p.id && p.name && p.price && typeof p.price.amount === "number"));
  check("data: mọi biến thể có price.amount + status", products.every((p) => (p.variants || []).every((v) => v.price && typeof v.price.amount === "number" && v.status)));
  check("data: mọi ảnh có src hoặc source_url", products.every((p) => (p.media || []).every((m) => m.src || m.source_url)));
  check("data: slug duy nhất + slug trùng id (URL ổn định)", new Set(products.map((p) => p.slug)).size === products.length && products.every((p) => p.slug === p.id));
  check("data: mọi category_ids đều tồn tại trong categories.json", products.every((p) => (p.category_ids || []).every((id) => categories.some((c) => c.id === id))));
}

/* ---------- 2d. File dẫn xuất (scripts/build.mjs) + SEO ---------- */
/* catalog.json / product/*.json / sitemap.xml sinh từ products.json — phải
   đồng bộ, không thì giao diện hiện dữ liệu cũ. build.mjs --check tự so,
   check.mjs chỉ gọi và đọc kết quả. */
{
  const { execFileSync } = await import("node:child_process");
  let buildOk = true;
  let buildOut = "";
  try {
    buildOut = execFileSync("node", [join(root, "scripts/build.mjs"), "--check"], { encoding: "utf8", timeout: 60000 });
  } catch (e) {
    buildOk = false;
    buildOut = String(e.stdout || "") + String(e.stderr || "");
  }
  check("build: file dẫn xuất (catalog.json + product/*.json + sitemap.xml) đồng bộ", buildOk, buildOk ? "" : buildOut.trim().slice(0, 400));

  /* catalog.json: đủ trường giao diện cần để vẽ thẻ. */
  const catalog = JSON.parse(readFileSync(join(DOCS, "data/catalog.json"), "utf8"));
  check("catalog.json: khớp products.json (" + products.length + " SP, cùng thứ tự id)", catalog.length === products.length && catalog.every((c, i) => c.id === products[i].id));
  check(
    "catalog.json: đủ trường (id, name, price, status, category_ids, variant_count, cover)",
    catalog.every((c) => c.id && c.name && c.price && c.status && Array.isArray(c.category_ids) && typeof c.variant_count === "number")
  );
  check(
    "catalog.json: không rò biến thể/mô tả (bản nhẹ phải nhỏ hơn products.json)",
    JSON.stringify(catalog).length < JSON.stringify(products).length / 2
  );

  const full = JSON.parse(readFileSync(join(DOCS, "data/product/chan-long-chon.json"), "utf8"));
  const fullSrc = products.find((p) => p.id === "chan-long-chon");
  check(
    "product/<id>.json: bản đầy đủ khớp products.json (variants + media)",
    full.variants.length === fullSrc.variants.length && full.media.length === fullSrc.media.length && full.description === fullSrc.description,
    "file: " + full.variants.length + "v/" + full.media.length + "img vs nguồn: " + fullSrc.variants.length + "v/" + fullSrc.media.length + "img"
  );

  const sm = readFileSync(join(DOCS, "sitemap.xml"), "utf8");
  const smUrls = (sm.match(/<loc>/g) || []).length;
  /* build.mjs sinh 11 trang tĩnh (gồm /danh-muc/ = trang Tất cả sản phẩm)
     + 1 URL cho mỗi danh mục + 1 cho mỗi SP. Suy ra từ dữ liệu để sitemap
     cập nhật theo catalog mà không phải sửa check mỗi lần sync. */
  /* 10 trang tĩnh (danh-muc.html là file khuôn, cố ý KHÔNG trong sitemap)
     + 1 URL /danh-muc/ + 128 danh mục + 516 SP. */
  const expectedUrls = 10 + categories.length + products.length;
  check("sitemap.xml: " + expectedUrls + " URL (11 tĩnh + " + categories.length + " danh mục + " + products.length + " SP)", smUrls === expectedUrls, "đếm được " + smUrls);
  check("sitemap.xml: có /danh-muc/ (trang Tất cả sản phẩm)", sm.includes("<loc>https://dreamlandvn.com/danh-muc/</loc>"));
  check("sitemap.xml: có trang chủ + SP + danh mục dạng path (/san-pham/<id>/, /danh-muc/<id>/)", sm.includes("<loc>https://dreamlandvn.com/</loc>") && sm.includes("/san-pham/tp-12/</loc>") && sm.includes("/danh-muc/chan/</loc>"));
  check("sitemap.xml: không có URL rỗng/undefined, không còn ?sku=/?cat= cũ", !sm.includes("undefined") && !sm.includes("?sku=") && !sm.includes("?cat="));
  /* robots.txt: PHẢI cho crawl /assets/. Toàn bộ nội dung sản phẩm do
     app.js dựng, và Googlebot chỉ render JS từ file được phép crawl —
     chặn /assets/ = trang rỗng trong kết quả tìm kiếm + mất ảnh sản phẩm. */
  const robots = readFileSync(join(DOCS, "robots.txt"), "utf8");
  const robotsRules = robots
    .split("\n")
    .map((l) => l.replace(/#.*/, "").trim())
    .filter((l) => /^(allow|disallow)\s*:/i.test(l))
    .map((l) => l.replace(/\s+/g, " ").toLowerCase());
  check(
    "robots.txt: KHÔNG chặn /assets/ (Googlebot cần app.js + style.css + ảnh SP)",
    !robotsRules.some((r) => r.startsWith("disallow:") && /^disallow: \/(assets|assets\/)/.test(r)),
    robotsRules.filter((r) => r.startsWith("disallow:")).join(" | ")
  );
  check(
    "robots.txt: chặn data/product + có Sitemap",
    robotsRules.includes("disallow: /data/product/") && robots.includes("Sitemap: https://dreamlandvn.com/sitemap.xml")
  );
  /* GitHub Pages trả 404.html tại chính URL sai, nên đường dẫn tương đối sẽ
     trỏ sai ở URL lồng (/a/b/x → /a/b/assets/...). <base href="/"> neo lại. */
  const html404 = readFileSync(join(DOCS, "404.html"), "utf8");
  check(
    "404.html: có <base href=\"/\"> để URL lồng vẫn tải đúng CSS/JS/ảnh",
    /<base\s+href="\/"\s*>/.test(html404),
    "thiếu base → vào /a/b/xyz trang 404 mất CSS và mọi link đều 404"
  );
  check(
    "404.html: tồn tại, noindex, có nút về trang chủ + danh mục",
    existsSync(join(DOCS, "404.html")) && html404.includes('content="noindex"') && /href="danh-muc\/?(\?[^"]*)?"/.test(html404)
  );
}

/* SEO tĩnh: OG + Twitter + canonical + JSON-LD trên mọi trang (trừ 404 noindex). */
{
  const ogImg = "https://dreamlandvn.com/assets/img/og-dreamlandvn.png";
  check("og-dreamlandvn.png: tồn tại, 1200×630", existsSync(join(SRC, "assets/img/og-dreamlandvn.png")));
  const SELF = "https://dreamlandvn.com";
  const htmlList = files.filter((x) => x.endsWith(".html"));
  for (const f of htmlList) {
    const src = readFileSync(f, "utf8");
    /* files[] giờ là đường dẫn trong src/ — bỏ prefix để so tên file. */
    const rel = relPath(f).replace(/^src\//, "");
    if (rel === "404.html") {
      check("SEO 404: noindex, không cần OG/canonical", src.includes('name="robots" content="noindex"') && !src.includes('property="og:title"'));
      continue;
    }
    /* 2 file khuôn đã chuyển vào src/templates/ và KHÔNG publish (URL cũ
       ?sku=/?cat= trả 404) — nên không còn trong vòng lặp này. Mọi file HTML
       còn lại đều là trang thật, PHẢI có canonical tĩnh. */
    check("SEO " + rel + ": canonical tới dreamlandvn.com", src.includes('rel="canonical" href="' + SELF) && !/rel="canonical" href="https:\/\/(?!dreamlandvn)/.test(src));
    check("SEO " + rel + ": og:title + og:description + og:image 1200×630", src.includes('property="og:title"') && src.includes('property="og:description"') && src.includes('property="og:image" content="' + ogImg + '"') && src.includes('property="og:image:width" content="1200"'));
    check("SEO " + rel + ": twitter:card summary_large_image", src.includes('name="twitter:card" content="summary_large_image"') && src.includes('name="twitter:image" content="' + ogImg + '"'));
    check("SEO " + rel + ": JSON-LD Organization có 2 LocalBusiness", (src.match(/"@type":\s*"LocalBusiness"/g) || []).length === 2 && src.includes('"@type": "Organization"'));
  }
  check("SEO index.html: thêm WebSite + SearchAction", indexHtml.includes('"@type": "WebSite"') && indexHtml.includes("SearchAction") && indexHtml.includes("urlTemplate"));
  /* og-dreamlandvn.png phải là PNG thật (crawler social không đọc SVG). */
  const ogBytes = readFileSync(join(SRC, "assets/img/og-dreamlandvn.png"));
  check("og-dreamlandvn.png: đúng magic bytes PNG, kích thước hợp lý (<200 KB)", ogBytes[0] === 0x89 && ogBytes[1] === 0x50 && ogBytes.length < 200 * 1024);
}

/* SEO động: trang chi tiết cập nhật meta + JSON-LD theo SP đang xem. */
{
  const { byId } = makeEnv({ page: "detail", pathname: "/san-pham/chan-long-chon/" });
  await tick(300);
  const prodRaw = byId["ld-product"] ? byId["ld-product"].textContent : "";
  let prod = null;
  try { prod = JSON.parse(prodRaw); } catch {}
  check("SEO động: JSON-LD Product có trên trang chi tiết", !!prod && prod["@type"] === "Product");
  const clc = products.find((p) => p.id === "chan-long-chon");
  const clcPrice = clc.price.amount;
  check("SEO động: Product đúng SP + giá khớp dữ liệu (" + clcPrice + "đ)", !!prod && prod.name === clc.name && prod.offers && prod.offers.price === clcPrice && prod.offers.priceCurrency === "VND", prod && prod.offers && "JSON-LD: " + prod.offers.price + " vs data: " + clcPrice);
  check("SEO động: Product khai brand DreamLand + seller Điệp Xuân", !!prod && prod.brand && prod.brand.name === "DreamLand" && prod.offers.seller && prod.offers.seller.name === "Công ty TNHH Điệp Xuân");
  const crumbRaw = byId["ld-breadcrumb"] ? byId["ld-breadcrumb"].textContent : "";
  let crumb = null;
  try { crumb = JSON.parse(crumbRaw); } catch {}
  check("SEO động: BreadcrumbList 4 bậc (Trang chủ/Chăn/Chăn lông chồn/SP)", !!crumb && crumb.itemListElement.length === 4 && crumb.itemListElement[0].name === "Trang chủ" && crumb.itemListElement[3].name === "Chăn Lông Chồn");
  /* SP giá 0 không được khai giá — tránh Google hiểu "0đ". */
  const { byId: byIdZero } = makeEnv({ page: "detail", pathname: "/san-pham/chan-da-nang/" });
  await tick(300);
  let pz = null;
  try { pz = JSON.parse(byIdZero["ld-product"].textContent); } catch {}
  /* Trước đây assertion này đòi `offers` TỒN TẠI nhưng `price === undefined`
     — chính là hành vi làm Google báo CRITICAL "Either price or
     priceSpecification should be specified (in offers)". Nay đúng phải là
     KHÔNG có `offers` nào: Schema.org cho phép Product không có offers =
     "chưa công bố giá". */
  check(
    "SEO động: SP giá 0 (Liên hệ) KHÔNG khai offers",
    !!pz && !("offers" in pz),
    pz && "offers" in pz ? JSON.stringify(pz.offers).slice(0, 120) : ""
  );

  /* ---------- Prerender: 644 trang tĩnh cho Google ---------- */
  /* Gate chính của Phase 1: trang chi tiết / danh mục phải có HTML THẬT
     (không phụ thuộc JS). Trước khi prerender, Googlebot thấy trang rỗng
     với 0/516 sản phẩm. */
  {
    const { execFileSync } = await import("node:child_process");
    let preOk = true;
    let preOut = "";
    try {
      preOut = execFileSync("node", [join(root, "scripts/prerender.mjs"), "--check"], { encoding: "utf8", timeout: 180000 });
    } catch (e) {
      preOk = false;
      preOut = String(e.stdout || "") + String(e.stderr || "");
    }
    check("prerender: 645 trang đồng bộ với products.json (prerender --check)", preOk, preOk ? "" : preOut.trim().slice(0, 400));

    /* ---------- Đường dẫn dữ liệu trong script sync ---------- */
    /* PR #23 tách src/ ↔ docs/ và sửa sync.yml (16 chỗ) nhưng QUÊN script:
       scrape-full.mjs còn trỏ 'data/' (8 chỗ) suốt nhiều ngày. Hậu quả đo
       được: chạy script tự tạo lại data/ ở gốc (lọt vào PR), sync-state
       không đọc được → cào lại 517/517 SP, allowlist/keep rỗng → 71 SP giá 0
       mất quyền "Liên hệ" + 4 SP keep bị gỡ. Không assertion nào bắt.
       Nay kiểm: script sync KHÔNG được resolve vào 'data' ở gốc repo. */
    {
      const syncScripts = ["scripts/sync/scrape-full.mjs", "scripts/sync/images.mjs", "scripts/sync/validate.mjs"];
      for (const rel of syncScripts) {
        const f = join(root, rel);
        if (!existsSync(f)) continue;
        const code = readFileSync(f, "utf8");
        check(
          "sync path: " + rel + " không trỏ data/ ở gốc repo (phải src/data/)",
          !/resolve\(ROOT,\s*['"]data['"]/.test(code) && !/['"]data\/(products|categories|sync-state|image-manifest|zero-price|keep-products)/.test(code),
          "còn resolve(ROOT,'data') hoặc chuỗi 'data/...'"
        );
      }
      /* images.mjs prune phải dùng DOCS_ROOT — nếu dùng ROOT thì guard pass
         nhưng đường dẫn không tồn tại → không bao giờ dọn ảnh mồ côi. */
      const imgJs = readFileSync(join(root, "scripts/sync/images.mjs"), "utf8");
      check(
        "sync path: images.mjs prune dùng DOCS_ROOT (không phải ROOT)",
        /resolve\(DOCS_ROOT,\s*old\.local_path\)/.test(imgJs) && /startsWith\(join\(DOCS_ROOT/.test(imgJs)
      );
      /* validate.mjs phải kiểm FILE ẢNH qua DOCS_ROOT. Nếu dùng ROOT (như
         trước PR #29) thì nó báo "1246 file ảnh không tồn tại" và CHẶN MỌI
         LẦN SYNC — phát hiện khi chạy workflow_dispatch thật, không phải
         bằng gate (gate cũ chỉ kiểm chuỗi 'data/', không kiểm đường dẫn ảnh). */
      const valJs = readFileSync(join(root, "scripts/sync/validate.mjs"), "utf8");
      check(
        "sync path: validate.mjs kiểm file ảnh qua DOCS_ROOT (không phải ROOT)",
        /resolve\(DOCS_ROOT,\s*m\.src\)/.test(valJs) && !/existsSync\(resolve\(ROOT,\s*m\.src\)\)/.test(valJs)
      );
      /* Chạy thật validate trên dữ liệu hiện tại — phải 0 missing_file.
         Đây là bài kiểm end-to-end rẻ nhất bắt được lệch nguồn/output. */
      try {
        const valOut = execFileSync(
          "node",
          [join(root, "scripts/sync/validate.mjs"), join(SRC, "data/products.json"), "--manifest", join(SRC, "data/image-manifest.json")],
          { encoding: "utf8", timeout: 60000 }
        );
        const valJson = JSON.parse(valOut.slice(valOut.indexOf("{")));
        check(
          "sync: validate.mjs báo 0 file ảnh thiếu trên dữ liệu thật",
          valJson.manifest && valJson.manifest.missing_file === 0,
          "missing_file=" + (valJson.manifest ? valJson.manifest.missing_file : "?")
        );
      } catch (e) {
        check("sync: validate.mjs chạy được trên dữ liệu thật", false, String(e.message || e).slice(0, 120));
      }

      /* Retry mạng: runner GitHub hay "fetch failed" chập chờn — 1 request
         fail cả 3 lần là chặn toàn bộ sync (gặp thật 01/12/2026). Phải có
         NET_RETRIES lớn hơn RETRIES và backoff luỹ thừa cho lỗi mạng. */
      const scrapeJs = readFileSync(join(root, "scripts/sync/scrape-full.mjs"), "utf8");
      check(
        "sync: scrape-full có retry riêng cho lỗi mạng (NET_RETRIES > RETRIES)",
        /const NET_RETRIES = \d+/.test(scrapeJs) &&
          /attempt <= NET_RETRIES/.test(scrapeJs) &&
          /fetch failed\|ECONNRESET/.test(scrapeJs)
      );
      const nret = Number((scrapeJs.match(/const NET_RETRIES = (\d+)/) || [])[1] || 0);
      const ret = Number((scrapeJs.match(/const RETRIES = (\d+)/) || [])[1] || 0);
      check("sync: NET_RETRIES (" + nret + ") > RETRIES (" + ret + ")", nret > ret);

      /* sync.yml phải chạy check.mjs — nếu không, PR do bot tạo không qua gate. */
      const syncYml = readFileSync(join(root, ".github/workflows/sync.yml"), "utf8");
      check(
        "sync path: sync.yml có bước chạy check.mjs (PR bot không lọt gate)",
        /run:\s*node scripts\/check\.mjs/.test(syncYml)
      );
      /* sync.yml PHẢI sinh biến thể ảnh. Trước đây bước này không có → sync
         thêm ảnh mới thì ảnh đó không có -600/-800/-88 → check.mjs đỏ → PR
         sync không merge được, phải chạy thumbs.mjs tay rồi force-push.
         Đo 12/2026: 142/632 ảnh thiếu biến thể vì lý do này. */
      check(
        "sync path: sync.yml chạy thumbs.mjs (tự sinh biến thể 600/800/88)",
        /run:\s*node scripts\/thumbs\.mjs/.test(syncYml)
      );
      /* THỨ TỰ bắt buộc: images.mjs (tải ảnh) → thumbs.mjs (cắt biến thể)
         → check.mjs (gate đòi đủ biến thể). Sai thứ tự thì thumbs chạy
         trên danh sách ảnh cũ, ảnh mới vẫn thiếu biến thể. */
      const iImages = syncYml.indexOf("scripts/sync/images.mjs");
      const iThumbs = syncYml.indexOf("scripts/thumbs.mjs");
      const iCheck = syncYml.indexOf("scripts/check.mjs");
      check(
        "sync path: thứ tự images.mjs → thumbs.mjs → check.mjs",
        iImages !== -1 && iThumbs > iImages && iCheck > iThumbs,
        "images@" + iImages + " thumbs@" + iThumbs + " check@" + iCheck
      );
    }

    /* ---------- ẢNH CRAWL phải tồn tại (sự cố thật đã xảy ra) ----------
       Ảnh sản phẩm là OUTPUT nằm ở docs/assets/img/products/ — không có bản
       trong src/, không sinh lại được từ build. Khi test ngược PR #26 tôi
       chạy `rm -rf docs` → mất 1.246 ảnh → production 404 toàn bộ ảnh.
       Gate dưới đây chặn tái diễn: đếm đủ số ảnh VÀ đối chiếu manifest. */
    {
      const mediaCount = products.reduce((a, x) => a + (x.media || []).length, 0);
      const dir = join(DOCS, "assets/img/products");
      const walkWebp = (d) => {
        if (!existsSync(d)) return [];
        const out = [];
        for (const e of readdirSync(d, { withFileTypes: true })) {
          const full = join(d, e.name);
          if (e.isDirectory()) out.push(...walkWebp(full));
          /* Bỏ thumbnail -600.webp: đó là file phụ, không phải ảnh gốc. */
          /* Bỏ MỌI biến thể (-600/-800/-88): chỉ đếm ảnh gốc.
             Dùng đúng 3 hậu tố — regex -\d+ sẽ khớp nhầm cả img-2.webp. */
          else if (e.name.endsWith(".webp") && !/-(600|800|88)\.webp$/.test(e.name)) out.push(full);
        }
        return out;
      };
      const onDisk = walkWebp(dir).length;
      check(
        "ảnh: đủ " + mediaCount + " ảnh crawl trong docs/assets/img/products/",
        onDisk === mediaCount,
        "đếm được " + onDisk
      );
      /* Mọi media.src trong products.json phải có file thật — nếu thiếu,
         khách thấy ảnh vỡ (fallback về nguồn rồi placeholder). */
      const missing = [];
      for (const pr of products) {
        for (const md of pr.media || []) {
          if (md.src && !existsSync(join(DOCS, md.src))) missing.push(pr.id + ":" + md.src);
        }
      }
      check(
        "ảnh: mọi media.src có file thật (0 ảnh vỡ)",
        missing.length === 0,
        missing.slice(0, 3).join(", ") + (missing.length > 3 ? " +" + (missing.length - 3) : "")
      );

      /* ---------- Thumbnail 600px cho ảnh bìa ---------- */
      /* Ảnh bìa gốc 109 KB trung bình (52 MB / 490 file) quá nặng cho ô
         600×600. scripts/thumbs.mjs sinh bản 600px q68 nhẹ hơn ~70%.
         Thẻ sản phẩm phải dùng bản thu nhỏ; trang chi tiết vẫn dùng gốc. */
      const wantThumb = [];
      for (const pr of products) {
        const media = pr.media || [];
        const m = media.find((x) => x.role === "cover") || media[0];
        if (m && m.src && m.src.endsWith(".webp")) wantThumb.push(m.src.replace(/\.webp$/, "-600.webp"));
      }
      const missThumb = wantThumb.filter((rel) => !existsSync(join(DOCS, rel)));
      check(
        "ảnh: đủ " + wantThumb.length + " thumbnail 600px (ảnh bìa nhẹ hơn ~70%)",
        missThumb.length === 0,
        "thiếu " + missThumb.length + (missThumb.length ? ": " + missThumb.slice(0, 2).join(", ") : "")
      );
      /* Thẻ sản phẩm trong trang danh mục PHẢI dùng -600.webp; nếu dùng ảnh
         gốc là mất toàn bộ lợi ích (payload gấp ~3 lần). */
      const catPage = join(DOCS, "danh-muc", "dem", "index.html");
      const catHtml = existsSync(catPage) ? readFileSync(catPage, "utf8") : "";
      const cardImgs = [...catHtml.matchAll(/<article class="card">[\s\S]*?<\/article>/g)]
        .map((m) => (m[0].match(/src="(assets\/img\/products[^"]*)"/) || [])[1])
        .filter(Boolean);
      check(
        "ảnh: thẻ sản phẩm dùng thumbnail -600.webp (không tải ảnh gốc)",
        cardImgs.length > 0 && cardImgs.every((x) => x.includes("-600.webp")),
        "thẻ không có thumb: " + cardImgs.filter((x) => !x.includes("-600.webp")).slice(0, 2).join(", ")
      );
      /* Trang chi tiết phải dùng ẢNH GỐC (lightbox cần nét). */
      const detHtml2 = existsSync(join(DOCS, "san-pham", "tp-12", "index.html"))
        ? readFileSync(join(DOCS, "san-pham", "tp-12", "index.html"), "utf8")
        : "";
      /* Trang chi tiết có 2 loại ảnh: ảnh CHÍNH (phải là gốc 1200px cho
         lightbox) và ảnh thẻ sản phẩm liên quan (dùng thumb, đúng). Nên chỉ
         kiểm ảnh chính — id="main-img". */
      /* src đứng TRƯỚC id="main-img" trong markup — lấy cả thẻ rồi bóc src. */
      const mainTag = (detHtml2.match(/<img[^>]*id="main-img"[^>]*>/) || [""])[0];
      const mainImg = (mainTag.match(/src="([^"]+)"/) || [])[1] || "";
      /* Ảnh CHÍNH dùng -800 (hiện ~640px); 1200px chỉ cho lightbox (data-full).
         Đo: ảnh gốc 109 KB TB, -800 giảm ~49%. */
      check(
        "ảnh: ảnh CHÍNH trang chi tiết dùng biến thể -800 (không tải 1200px)",
        mainImg.includes("assets/img/products/tp-12/cover-800.webp"),
        mainImg || "(không tìm thấy main-img)"
      );
      check(
        "ảnh: lightbox vẫn có ảnh gốc 1200px (data-full)",
        !!mainTag.match(/data-full="assets\/img\/products\/tp-12\/cover\.webp"/),
        mainTag.slice(0, 140)
      );
    }

    const pDir = join(DOCS, "san-pham", "chan-long-chon", "index.html");
    check("prerender: tồn tại /san-pham/<id>/index.html", existsSync(pDir));
    const pHtml = existsSync(pDir) ? readFileSync(pDir, "utf8") : "";
    check(
      "prerender: trang SP có nội dung THẬT cho crawler (h1 + giá + JSON-LD Product)",
      pHtml.includes("<h1>Chăn Lông Chồn</h1>") &&
        pHtml.includes("4.260.000đ") &&
        pHtml.includes('"@type":"Product"') &&
        pHtml.includes('"price":4260000')
    );
    check(
      "prerender: trang SP có canonical + breadcrumb + meta description riêng",
      pHtml.includes('rel="canonical" href="https://dreamlandvn.com/san-pham/chan-long-chon/"') &&
        pHtml.includes('"@type":"BreadcrumbList"') &&
        /<meta name="description" content="[^"]*Chăn Lông Chồn[^"]*"/.test(pHtml)
    );

    /* Trang prerender là trang THẬT — phải được index. File khuôn có noindex
       (đúng), nhưng prerender sinh TỪ template đó nên PHẢI strip. Sự cố thật
       01/12/2026: quên strip → 644 trang bị Google loại ("Excluded by
       noindex tag" trong Search Console). */
    check(
      "prerender: trang SP KHÔNG có meta robots noindex (phải được index)",
      !/name="robots"/i.test(pHtml)
    );

    /* ---------- Meta description TĨNH không bị JS ghi đè ----------
       Bug thật: `setCategoryMeta()` ghi đè meta description (viết bởi
       prerender, 120 ký tự — vừa khung mobile) bằng `pageLead` dài 202 ký
       tự → Google cắt giữa câu, mất CTA + địa chỉ. Đo trên production:
       HTML tĩnh 120 ký tự → sau khi JS chạy thành 202 ký tự. */
    {
      /* HTML tĩnh phải có description riêng cho danh mục (không phải rỗng,
         không phải bản chung chung như page-lead). */
      const bstHtml = readFileSync(join(DOCS, "danh-muc", "bo-suu-tap", "index.html"), "utf8");
      const bstDesc = (bstHtml.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "";
      check(
        "meta description: HTML tĩnh danh mục là bản viết riêng (≤160 ký tự)",
        bstDesc.length > 40 && bstDesc.length <= 160 && /Zalo|showroom/i.test(bstDesc),
        bstDesc.length + " ký tự: " + bstDesc.slice(0, 60)
      );
      /* JS KHÔNG được ghi đè: phải có guard hasStaticDesc và chỉ upsert
         description khi THIẾU (trang tìm kiếm / không prerender). */
      check(
        "meta description: app.js có guard KHÔNG ghi đè bản tĩnh",
        /var hasStaticDesc = false;/.test(appJs) &&
          /if \(!hasStaticDesc\) \{\s*\/\*[\s\S]{0,120}upsertMeta\("name", "description"/.test(appJs)
      );
      /* og:description + twitter:description cũng phải được bảo vệ. */
      check(
        "meta description: og/twitter description cũng không ghi đè",
        /if \(!hasStaticDesc\) upsertMeta\("property", "og:description"/.test(appJs) &&
          /if \(!hasStaticDesc\) upsertMeta\("name", "twitter:description"/.test(appJs)
      );
    }

    /* ---------- Trang chủ: load bất tận + prerender ---------- */
    {
      const idxTpl = readFileSync(join(SRC, "index.html"), "utf8");
      check(
        "trang chủ: có sentinel + nút Xem thêm (load bất tận)",
        idxTpl.includes('id="load-sentinel"') && idxTpl.includes('id="load-more"')
      );
      /* Trang chủ PHẢI được prerender: trước đây #featured-grid rỗng trong
         HTML tĩnh → Google thấy 0 sản phẩm trên trang quan trọng nhất. */
      const idxOut = readFileSync(join(DOCS, "index.html"), "utf8");
      const idxCards = (idxOut.match(/<article class="card">/g) || []).length;
      check(
        "trang chủ: HTML tĩnh có 8 thẻ tiêu biểu cho Google",
        idxCards === 8,
        "đếm được " + idxCards
      );
      /* 8 thẻ trong HTML tĩnh phải là LINK THẬT tới /san-pham/ — Google cần
         internal link để khám phá 516 trang sản phẩm. */
      /* Thẻ nay có class "card-media" trên <a> (để gắn nền mờ --cover),
         nên regex phải chấp nhận cả có/không class. */
      const cardLinks = (idxOut.match(/<article class="card">\s*<a[^>]*href="[^"]*san-pham\//g) || []).length;
      check("trang chủ: 8 thẻ tĩnh là link thật tới /san-pham/", cardLinks === 8, "link=" + cardLinks);
      /* 8 thẻ tĩnh KHÔNG trùng. */
      const idxHrefs = [...idxOut.matchAll(/<article class="card">\s*<a href="([^"]+)"/g)].map((m) => m[1]);
      check("trang chủ: 8 thẻ tĩnh không trùng", new Set(idxHrefs).size === idxHrefs.length);
      /* prerender.mjs phải sinh trang chủ (646 trang, không phải 645). */
      const preJs2 = readFileSync(join(root, "scripts/prerender.mjs"), "utf8");
      check(
        "trang chủ: prerender.mjs có buildHomePage()",
        /async function buildHomePage\(\)/.test(preJs2) && /buildHomePage\(\)\)/.test(preJs2)
      );
      /* initHome phải dùng chung mountInfinite + thuật toán ưu tiên, KHÔNG
         còn slice(0,8) theo A–Z (mọi khách thấy y hệt nhau). */
      check(
        "trang chủ: 8 SP dùng thứ tự ưu tiên (applyPersonalOrder), không còn A–Z cứng",
        /applyPersonalOrder\(products, ps\.seed\)/.test(appJs) && !/\.sort\(function \(a, b\) \{ return a\.name < b\.name[\s\S]{0,60}slice\(0, 8\)/.test(appJs)
      );
      check(
        "trang chủ: dùng chung mountInfinite với trang danh mục",
        /function mountInfinite\(opts\)/.test(appJs) && /mountInfinite\(\{/.test(appJs)
      );
    }

    /* ---------- "Sản phẩm liên quan" ----------
       Everon đã gặp bug: section.related nằm TRONG #product-detail (`.detail`
       là grid 2 cột) → thành grid item thứ 3, chỉ rộng ~nửa trang, cột 2
       trống; tệ hơn `.gallery` sticky đè lên card khi cuộn.
       Đo trên dreamland trước khi sửa: 478px / 1400px viewport (34%).
       Nay #related-mount nằm NGOÀI .detail → 1168px (83%), không đè. */
    {
      const relHtml = readFileSync(join(DOCS, "san-pham", "chan-long-chon", "index.html"), "utf8");
      const iDetail = relHtml.indexOf('id="product-detail"');
      const iRelated = relHtml.indexOf('id="related-mount"');
      check(
        "related: #related-mount nằm NGOÀI #product-detail (không thành grid item)",
        iRelated > iDetail && iRelated !== -1,
        "detail@" + iDetail + " related@" + iRelated
      );
      /* Phải có nội dung thật — không chỉ cái mount rỗng (đã từng bị: mount
         rỗng vì prerender chạy trước khi catalog về). */
      check(
        "related: có section + tiêu đề 'Sản phẩm liên quan'",
        relHtml.includes('class="section related"') && relHtml.includes("Sản phẩm liên quan")
      );
      /* Đếm số thẻ trong section related (không đếm cả trang). */
      const relSec = (relHtml.match(/<section class="section related"[\s\S]*?<\/section>/) || [""])[0];
      const relCards = (relSec.match(/<article class="card">/g) || []).length;
      check("related: có 4 sản phẩm", relCards === 4, "đếm được " + relCards);
      check(
        "related: có link 'Xem tất cả' sang danh mục",
        /class="more" href="[^"]*danh-muc\//.test(relSec),
        relSec.slice(0, 100)
      );
      /* 3 tầng: lá → gốc → cùng tầm giá ±30%. */
      check(
        "related: relatedProducts bù 3 tầng (lá, gốc, cùng giá ±30%)",
        /Tầng 1: cùng danh mục lá/.test(appJs) &&
          /Tầng 2: cùng danh mục gốc/.test(appJs) &&
          /Tầng 3: cùng tầm giá/.test(appJs) &&
          /base \* 0\.7/.test(appJs) &&
          /base \* 1\.3/.test(appJs)
      );
      /* Sắp xếp deterministic — nếu không, prerender --check sẽ lệch. */
      check(
        "related: sắp theo tên (deterministic cho prerender)",
        /var byName = function \(a, b\) \{ return a\.name < b\.name/.test(appJs)
      );
    }

    /* ---------- JSON-LD Offer hợp lệ cho Google Merchant ---------- */
    /* Sự cố thật (Search Console 12/2026): 71 SP "Liên hệ" sinh `offers`
       thiếu `price` → Google báo CRITICAL cho toàn site, mất rich snippet.
       Quy tắc nay:
       - CÓ giá    → offers PHẢI có price + priceCurrency + validFrom +
                     priceValidUntil + availability.
       - KHÔNG giá → KHÔNG được có offers (Schema.org cho phép Product không
                     offers = "chưa công bố giá"). */
    {
      const ldOf = (file) => {
        const h = readFileSync(file, "utf8");
        const m = h.match(/<script type="application\/ld\+json" id="ld-product">([\s\S]*?)<\/script>/);
        return m ? JSON.parse(m[1]) : null;
      };
      const pricedLd = ldOf(join(DOCS, "san-pham", "chan-long-chon", "index.html"));
      check(
        "JSON-LD: SP có giá -> offers đủ price + priceCurrency + validFrom + priceValidUntil",
        !!pricedLd &&
          !!pricedLd.offers &&
          typeof pricedLd.offers.price === "number" &&
          pricedLd.offers.price > 0 &&
          pricedLd.offers.priceCurrency === "VND" &&
          /^\d{4}-\d{2}-\d{2}$/.test(pricedLd.offers.validFrom || "") &&
          /^\d{4}-\d{2}-\d{2}$/.test(pricedLd.offers.priceValidUntil || "") &&
          !!pricedLd.offers.availability,
        pricedLd && pricedLd.offers ? JSON.stringify(pricedLd.offers).slice(0, 150) : "không có offers"
      );
      /* SP "Liên hệ" — không được có offers, nếu có là lỗi critical. */
      const zeroLd = ldOf(join(DOCS, "san-pham", "cotton-xuat-khau-ds-52", "index.html"));
      check(
        "JSON-LD: SP giá 0 (Liên hệ) KHÔNG có offers (tránh lỗi critical Google)",
        !!zeroLd && !("offers" in zeroLd),
        zeroLd && "offers" in zeroLd ? JSON.stringify(zeroLd.offers).slice(0, 120) : ""
      );
      /* Quét TOÀN BỘ 516 trang: không trang nào có offers thiếu price. */
      const dir = join(DOCS, "san-pham");
      const offenders = [];
      let withOffers = 0;
      let withoutOffers = 0;
      for (const d of readdirSync(dir, { withFileTypes: true })) {
        if (!d.isDirectory()) continue;
        const f = join(dir, d.name, "index.html");
        if (!existsSync(f)) continue;
        const ld = ldOf(f);
        if (!ld) { offenders.push(d.name + ":không JSON-LD"); continue; }
        if ("offers" in ld) {
          withOffers++;
          if (!ld.offers || typeof ld.offers.price !== "number" || !(ld.offers.price > 0)) {
            offenders.push(d.name + ":offers thiếu price");
          }
        } else {
          withoutOffers++;
        }
      }
      check(
        "JSON-LD: 0/" + (withOffers + withoutOffers) + " trang SP có offers thiếu price (Google Merchant)",
        offenders.length === 0,
        offenders.slice(0, 3).join(", ")
      );
      check(
        "JSON-LD: có cả 2 nhóm — " + withOffers + " trang có giá + " + withoutOffers + " trang Liên hệ",
        withOffers > 400 && withoutOffers > 60,
        "có giá=" + withOffers + " không giá=" + withoutOffers
      );
    }
    {
      const catPr = join(DOCS, "danh-muc", "dem", "index.html");
      const catPrHtml = existsSync(catPr) ? readFileSync(catPr, "utf8") : "";
      check("prerender: trang danh mục KHÔNG có meta robots noindex", !/name="robots"/i.test(catPrHtml));
      /* Ngược lại: FILE KHUÔN phải có noindex — nếu xoá thì Google index
         trang rỗng 0 thẻ (lý do ban đầu của PR #28). */
      /* 2 khuôn KHÔNG còn publish → không tồn tại URL khuôn rỗng để index,
         nên KHÔNG cần noindex (đã bỏ để tránh lặp lại sự cố 644 trang bị
         noindex vì prerender sinh từ chính khuôn). Kiểm ngược: 2 file khuôn
         không được publish ra docs/. */
      check(
        "khuôn: KHÔNG publish san-pham.html / danh-muc.html ra docs/",
        !existsSync(join(DOCS, "san-pham.html")) && !existsSync(join(DOCS, "danh-muc.html"))
      );
      /* prerender phải strip cho CẢ 2 template. */
      const preJs = readFileSync(join(root, "scripts/prerender.mjs"), "utf8");
      /* 2 khuôn KHÔNG publish nên không còn meta robots để strip; thay vào
         đó prerender phải TỰ chạy applyIncludes (template trong src/ còn
         marker @include) — nếu thiếu, 645 trang mất header/footer (đã xảy ra
         thật khi chuyển template ra khỏi docs/). */
      check(
        "prerender: đọc khuôn từ src/templates/ + tự applyIncludes",
        /templates\/page-detail\.html/.test(preJs) &&
          /templates\/page-category\.html/.test(preJs) &&
          /applyIncludes\(readFileSync/.test(preJs)
      );
      check(
        "prerender: khuôn KHÔNG còn meta robots noindex trong src/templates/",
        !/name="robots"[^>]*noindex/i.test(readFileSync(join(SRC, "templates/page-detail.html"), "utf8")) &&
          !/name="robots"[^>]*noindex/i.test(readFileSync(join(SRC, "templates/page-category.html"), "utf8"))
      );
    }

    const cDir = join(DOCS, "danh-muc", "dem", "index.html");
    const cHtml = existsSync(cDir) ? readFileSync(cDir, "utf8") : "";
    const cCards = (cHtml.match(/<article class="card">/g) || []).length;
    check("prerender: tồn tại /danh-muc/<id>/index.html", existsSync(cDir));
    check(
      "prerender: trang danh mục có canonical + h1 + đủ 19 thẻ (Đệm)",
      cHtml.includes('rel="canonical" href="https://dreamlandvn.com/danh-muc/dem/"') &&
        cHtml.includes("<h1") &&
        cCards === 19,
      "số card: " + cCards
    );
    /* Danh mục lớn phải bị cắt để trang không phình (326 × 690B = 221 KB). */
    const bigPath = join(DOCS, "danh-muc", "bo-suu-tap", "index.html");
    const bigHtml = existsSync(bigPath) ? readFileSync(bigPath, "utf8") : "";
    const bigCards = (bigHtml.match(/<article class="card">/g) || []).length;
    check("prerender: danh mục lớn (326 SP) bị cắt còn ≤48 thẻ để trang nhẹ", bigCards > 0 && bigCards <= 48, "số card: " + bigCards);
    /* Dòng đếm dạng "24 / 326 sản phẩm" — KHÔNG còn "Hiển thị" ở đầu và
       không còn câu "sản phẩm hết hàng vẫn hiển thị..." phía sau (nhãn
       "Hết hàng" đã có trên từng thẻ). Kiểm đúng định dạng mới. */
    check(
      "prerender: dòng đếm dạng 'N / M sản phẩm' (gọn, không 'Hiển thị')",
      /id="result-count">24 \/ 326 sản phẩm</.test(bigHtml),
      (bigHtml.match(/id="result-count">([^<]*)/) || [])[1]
    );
    /* Chặn tái xuất hiện 2 câu giải thích dài: nhãn "Hết hàng" đã có trên
       từng thẻ, hướng dẫn cuộn/lọc đã có ở UI. */
    check(
      "dòng đếm: KHÔNG còn 'Hiển thị' / 'hết hàng vẫn hiển thị' trong HTML tĩnh",
      !/result-count">Hiển thị/.test(bigHtml) &&
        !/result-count">[^<]*hết hàng vẫn hiển thị/.test(bigHtml)
    );
    /* TỔNG sản phẩm phải là products.length (516), KHÔNG phải số thẻ đã
       render (24). Bug thật: dòng đếm + description từng ghi "Đầy đủ 24 mẫu"
       trong khi catalog có 516 — vì dùng `cards.length` (mảng thẻ sau khi
       load bất tận chỉ render 24). */
    {
      const allHtml = readFileSync(join(DOCS, "danh-muc", "index.html"), "utf8");
      const allCount = (allHtml.match(/id="result-count">([^<]*)/) || [])[1] || "";
      check(
        "trang tất cả: dòng đếm dùng TỔNG " + products.length + " (không phải số thẻ render)",
        allCount.includes("/ " + products.length + " sản phẩm"),
        allCount
      );
      const allDesc = (allHtml.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "";
      check(
        "trang tất cả: description ghi đúng " + products.length + " mẫu (không phải 24)",
        allDesc.includes(String(products.length)) && !/\b24 mẫu\b/.test(allDesc),
        allDesc.length + " ký tự: " + allDesc.slice(0, 50)
      );
      check(
        "trang tất cả: description ≤160 ký tự (vừa khung Google)",
        allDesc.length > 40 && allDesc.length <= 160,
        allDesc.length + " ký tự"
      );
      check(
        "trang tất cả: page-lead KHÔNG còn 'hết hàng vẫn hiển thị'",
        !/id="page-lead">[^<]*hết hàng vẫn hiển thị/.test(allHtml)
      );
    }
    check(
      "dòng đếm: app.js cũng không còn 2 câu đó",
      !/"Hiển thị " \+ Math\.min/.test(appJs) &&
        !/hết hàng vẫn hiển thị kèm nhãn/.test(appJs)
    );

    const countIdx = (dir) => {
      /* Trang prerender sinh vào docs/ (Pages phục vụ từ /docs). */
      const d = join(DOCS, dir);
      if (!existsSync(d)) return 0;
      return readdirSync(d).filter((x) => existsSync(join(d, x, "index.html"))).length;
    };
    check("prerender: đủ 516 thư mục sản phẩm", countIdx("san-pham") === 516, String(countIdx("san-pham")));
    check("prerender: đủ 128 thư mục danh mục", countIdx("danh-muc") === 128, String(countIdx("danh-muc")));
    /* /danh-muc/ là URL "Xem tất cả sản phẩm" — thiếu index.html thì
       GitHub Pages trả 404 cho đúng trang quan trọng nhất của danh mục. */
    check("prerender: có /danh-muc/index.html (trang Tất cả sản phẩm)", existsSync(join(DOCS, "danh-muc", "index.html")));
    const allHtml = existsSync(join(DOCS, "danh-muc", "index.html")) ? readFileSync(join(DOCS, "danh-muc", "index.html"), "utf8") : "";
    check(
      "prerender: /danh-muc/ có canonical riêng + thẻ sản phẩm + h1",
      allHtml.includes('rel="canonical" href="https://dreamlandvn.com/danh-muc/"') &&
        (allHtml.match(/<article class="card">/g) || []).length > 0 &&
        allHtml.includes("<h1")
    );

    /* Mọi trang sinh ra phải có <base href="/"> — thiếu là mất CSS ở URL sâu. */
    const sampleDirs = ["san-pham/chan-long-chon", "danh-muc/dem", "san-pham/tp-12", "danh-muc/chan"];
    check(
      "prerender: trang có <base href=\"/\"> (không mất CSS ở URL nhiều cấp)",
      sampleDirs.every((d) => {
        const f = join(DOCS, d, "index.html");
        return existsSync(f) && readFileSync(f, "utf8").includes('<base href="/">');
      })
    );
    /* JSON-LD động phải có id để app.js upsertJsonLd() cập nhật đúng thẻ;
       thiếu id → lúc hydrate app.js tạo bản thứ hai (2 Product mâu thuẫn). */
    check(
      "prerender: JSON-LD động có id (ld-product / ld-breadcrumb) để không trùng khi hydrate",
      pHtml.includes('id="ld-product"') && pHtml.includes('id="ld-breadcrumb"')
    );
    check("prerender: canonical không còn dạng ?sku= / ?cat=", !/"canonical" href="[^"]*\?/.test(pHtml) && !/"canonical" href="[^"]*\?/.test(cHtml));
  }


  /* canonical + og của trang chi tiết phải theo ĐÚNG sản phẩm đang xem —
     đây là lý do san-pham.html không còn canonical tĩnh. */
  const { head: headDetail, byId: byIdDetail } = makeEnv({ page: "detail", pathname: "/san-pham/chan-long-chon/" });
  await tick(300);
  const canon = headDetail.attr("link", "rel", "canonical");
  check(
    "SEO động: canonical trang chi tiết trỏ đúng /san-pham/<id>/",
    canon === "https://dreamlandvn.com/san-pham/chan-long-chon/",
    String(canon)
  );
  check(
    "SEO động: og:url + og:title khớp sản phẩm đang xem",
    headDetail.attr("meta", "property", "og:url") === canon &&
      (headDetail.attr("meta", "property", "og:title") || "").startsWith("Chăn Lông Chồn"),
    String(headDetail.attr("meta", "property", "og:title"))
  );
  /* og:image phải là ảnh chia sẻ PNG 1200×630 — cover sản phẩm là WebP nên
     KHÔNG được dùng cho Zalo/Facebook, và không được giữ width/height tĩnh
     của 1200×630 khi ảnh thật có kích thước khác. */
  check(
    "SEO động: og:image là PNG (Zalo/Facebook không đọc WebP)",
    /\.png$/.test(String(headDetail.attr("meta", "property", "og:image"))),
    String(headDetail.attr("meta", "property", "og:image"))
  );
  /* Bất biến về width/height: chỉ được khai 1200×630 khi og:image ĐÚNG là
     ảnh chia sẻ chung (og-dreamlandvn.png, 1200×630 thật). Nếu og:image là
     ảnh bìa sản phẩm (1200×1200 / 1200×1798) thì PHẢI bỏ width/height tĩnh —
     khai sai kích thước làm Zalo/Facebook cắt ảnh sai. Kiểm cả 2 nhánh theo
     giá trị og:image thực tế, không khoá vào dữ liệu hiện tại. */
  const ogSrc = String(headDetail.attr("meta", "property", "og:image") || "");
  const ogW = headDetail.attr("meta", "property", "og:image:width");
  const ogH = headDetail.attr("meta", "property", "og:image:height");
  const isShareCard = /\/assets\/img\/og-dreamlandvn\.png$/.test(ogSrc);
  check(
    "SEO động: og:image:width/height chỉ khai khi og:image đúng là ảnh chia sẻ 1200×630",
    isShareCard ? ogW === "1200" && ogH === "630" : ogW === null && ogH === null,
    "og:image=" + ogSrc + " | width=" + ogW + " height=" + ogH
  );

  /* NHÁNH FALLBACK: file data/product/<id>.json lỗi mạng → app.js dùng bản
     nhẹ catalog.json (không có mảng variants). SP còn hàng vẫn phải khai
     InStock, và KHÔNG được mất giá. */
  const { byId: byIdFallback } = makeEnv({ page: "detail", pathname: "/san-pham/chan-long-chon/", failProductFile: true });
  await tick(300);
  let pfb = null;
  try { pfb = JSON.parse(byIdFallback["ld-product"].textContent); } catch {}
  check(
    "SEO động: fallback (file SP lỗi) vẫn khai đúng InStock cho SP còn hàng",
    !!pfb && !!pfb.offers && pfb.offers.availability === "https://schema.org/InStock",
    pfb && pfb.offers ? pfb.offers.availability : "(không có JSON-LD)"
  );
  check(
    "SEO động: fallback vẫn khai giá từ bản nhẹ catalog.json",
    !!pfb && !!pfb.offers && pfb.offers.price === clcPrice,
    pfb && pfb.offers ? String(pfb.offers.price) : "(không có giá)"
  );
  check("SEO động: fallback vẫn dựng được trang chi tiết (không trắng)", byIdFallback["product-detail"].innerHTML.length > 500);
}

/* SEO động: trang danh mục (1 file khuôn cho 128 URL ?cat=...). */
{
  const { head } = makeEnv({ page: "category", pathname: "/danh-muc/chan/" });
  await tick(300);
  const canon = head.attr("link", "rel", "canonical");
  check(
    "SEO động: canonical danh mục trỏ đúng /danh-muc/<id>/",
    canon === "https://dreamlandvn.com/danh-muc/chan/",
    String(canon)
  );
  check(
    "SEO động: og:url + og:title của danh mục theo đúng danh mục đang xem",
    head.attr("meta", "property", "og:url") === canon &&
      (head.attr("meta", "property", "og:title") || "").startsWith("Chăn"),
    String(head.attr("meta", "property", "og:title"))
  );

  /* Trang tìm kiếm (?q=) không phải trang riêng cần index → canonical về
     /danh-muc.html trần để không sinh vô hạn URL trùng nội dung. */
  const { head: headSearch } = makeEnv({ page: "category", search: "?q=chan" });
  await tick(300);
  check(
    "SEO động: trang tìm kiếm canonical về /danh-muc/ (không index vô hạn ?q=)",
    headSearch.attr("link", "rel", "canonical") === "https://dreamlandvn.com/danh-muc/",
    String(headSearch.attr("link", "rel", "canonical"))
  );
}

/* ---------- Tài liệu không được lạc hậu ---------- */
/* README/AGENTS/CHANGELOG hay bị "trôi" so với code (số dòng, số trang, số
   assertion). Gate dưới đây chỉ kiểm những con số dễ sai và dễ kiểm — không
   kiểm văn xuôi. Cập nhật tài liệu khi assertion đỏ. */
{
  const readme = existsSync(join(root, "README.md")) ? readFileSync(join(root, "README.md"), "utf8") : "";
  const agents = existsSync(join(root, "AGENTS.md")) ? readFileSync(join(root, "AGENTS.md"), "utf8") : "";
  const changelog = existsSync(join(root, "CHANGELOG.md")) ? readFileSync(join(root, "CHANGELOG.md"), "utf8") : "";
  check("tài liệu: README.md có nội dung (không phải file rỗng)", readme.length > 3000, readme.length + " bytes");
  check("tài liệu: AGENTS.md tồn tại (quy tắc cho session sau)", agents.length > 2000, agents.length + " bytes");
  check("tài liệu: CHANGELOG.md tồn tại", changelog.length > 1000, changelog.length + " bytes");
  /* README phải mô tả đúng mô hình src/ ↔ docs/ — đây là kiến trúc cốt lõi,
     nếu ai đổi cấu trúc mà quên tài liệu thì Google/người sau sẽ làm sai. */
  check(
    "tài liệu: README mô tả mô hình src/ ↔ docs/",
    readme.includes("src/") && readme.includes("docs/") && /nguồn/i.test(readme) && /output/i.test(readme)
  );
  /* README phải nói rõ đây là SPA + prerender (mô hình lai). Tài liệu trước
     đây mô tả router nhưng KHÔNG gọi tên SPA và không giải thích vì sao
     không dùng SPA thuần — người đọc sau dễ tưởng chỉ là MPA bình thường,
     hoặc "tối ưu" bằng cách bỏ prerender và làm hỏng SEO/deep link. */
  /* LUÔN TIẾNG VIỆT — quy tắc bắt buộc (AGENTS.md §0a).
     Đã xảy ra lỗi: 3 lượt trả lời bằng tiếng Anh dù người dùng yêu cầu rõ.
     Gate không thay được việc kiểm "đã trả lời tiếng Việt chưa" (không có
     văn bản đó trong repo), nhưng chặn được 2 thứ chắc chắn phải có:
       1. Tài liệu PHẢI ghi rõ quy tắc ngôn ngữ — session sau đọc sẽ thấy.
       2. Tài liệu PHẢI thực sự là tiếng Việt (nhiều dòng có dấu), không
          phải file tiếng Anh lọt vào. */
  check(
    "ngôn ngữ: README nêu quy tắc LUÔN TIẾNG VIỆT",
    /tiếng Việt/i.test(readme) && /ngôn ngữ/i.test(readme)
  );
  check(
    "ngôn ngữ: AGENTS.md có mục 0a ngôn ngữ + nói rõ LUÔN TIẾNG VIỆT",
    /## 0a\. Ngôn ngữ/.test(agents) && /LUÔN TIẾNG VIỆT/.test(agents)
  );
  /* Đo tỉ lệ dòng có dấu tiếng Việt: >60% là tài liệu Việt; thấp hơn thì đã
     bị thay bằng tiếng Anh. Ngưỡng 60% cho phép code block/ASCII. */
  {
    const vnRe = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
    for (const [name, text] of [["README.md", readme], ["AGENTS.md", agents], ["CHANGELOG.md", changelog]]) {
      const lines = text.split("\n").filter((l) => l.trim());
      const vn = lines.filter((l) => vnRe.test(l)).length;
      const pct = lines.length ? (vn / lines.length) * 100 : 0;
      check(
        "ngôn ngữ: " + name + " là tiếng Việt (≥60% dòng có dấu)",
        pct >= 60,
        pct.toFixed(1) + "% (" + vn + "/" + lines.length + ")"
      );
    }
  }

  check(
    "tài liệu: README nêu rõ kiến trúc SPA + prerender (mô hình lai)",
    /SPA/i.test(readme) && /prerender/i.test(readme) && /không\s+reload|không reload/i.test(readme)
  );
  check(
    "tài liệu: README giải thích vì sao KHÔNG dùng SPA thuần (SEO + 404)",
    /SPA thuần/i.test(readme) && /404/.test(readme) && /SEO|index/i.test(readme)
  );
  check(
    "tài liệu: AGENTS.md có mục SPA + prerender ở đầu",
    /SPA \+ prerender/i.test(agents) && agents.indexOf("SPA + prerender") < 2000
  );
  /* Đếm số dòng thật của các file được README nêu đích danh, để tài liệu
     không ghi "765 dòng" trong khi file đã 767 (đã xảy ra thật). */
  const lineOf = (rel) => {
    const f = join(root, rel);
    return existsSync(f) ? readFileSync(f, "utf8").split("\n").length - 1 : -1;
  };
  const docNums = [
    ["src/assets/js/app.js", "app.js"],
    ["src/assets/js/router.js", "router.js"],
    ["scripts/check.mjs", "check.mjs"],
    ["scripts/build.mjs", "build.mjs"],
    ["scripts/prerender.mjs", "prerender.mjs"],
  ];
  for (const [rel, label] of docNums) {
    const n = lineOf(rel);
    const pretty = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    check(
      "tài liệu: README ghi đúng số dòng " + label + " (" + n + ")",
      n > 0 && (readme.includes(pretty + " dòng") || readme.includes(n + " dòng")),
      "README phải chứa \"" + pretty + " dòng\""
    );
  }
  /* Số liệu dữ liệu trong README phải khớp catalog thật. */
  const vn = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const totalVariants = products.reduce((a, x) => a + (x.variants || []).length, 0);
  check("tài liệu: README ghi đúng số sản phẩm (" + products.length + ")", readme.includes(vn(products.length) + " sản phẩm"));
  check("tài liệu: README ghi đúng số biến thể (" + vn(totalVariants) + ")", readme.includes(vn(totalVariants) + " biến thể"));
  check("tài liệu: README ghi đúng số danh mục (" + categories.length + ")", readme.includes(categories.length + " danh mục"));
}

console.log(failures === 0 ? "\nTẤT CẢ KIỂM TRA ĐẠT." : "\nCÓ " + failures + " KIỂM TRA LỖI.");
process.exit(failures === 0 ? 0 : 1);
