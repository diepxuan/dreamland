# CHANGELOG

Ghi lại thay đổi lớn. Định dạng: `Ngày — PR — Việc`. Chi tiết kỹ thuật xem
`README.md`, quy tắc làm việc xem `AGENTS.md`.

---

## 30/11/2026

### #25 — Tài liệu dự án đầy đủ + gate chống lạc hậu
`README.md` từ **11 bytes** (`# dreamland`) lên tài liệu đầy đủ. Thêm
`AGENTS.md` (quy tắc bắt buộc) + `CHANGELOG.md`.

**Sửa thiếu sót:** bản đầu của README mô tả router nhưng **không gọi tên
SPA** và không giải thích vì sao không dùng SPA thuần — người đọc sau dễ
tưởng đây chỉ là MPA, hoặc "tối ưu" bằng cách bỏ prerender và làm hỏng SEO.
Đã thêm mục **"1b. Kiến trúc ứng dụng: SPA + prerender (mô hình lai)"** và
mục **"0"** trong AGENTS.md.

+15 assertion chống tài liệu lạc hậu: số dòng 5 file, số SP/biến thể/danh
mục, README phải nêu SPA + giải thích lý do không dùng SPA thuần, AGENTS
phải có mục SPA ở đầu. Test ngược cả 4 hướng đều FAIL đúng chỗ.


### #24 — Sửa prerender không deterministic
`priceValidUntil` tính bằng `Date.now() + 365 ngày` → mỗi ngày sinh khác →
`prerender --check` báo lệch **445 file** mỗi ngày → **CI đỏ vô cớ**.
Neo vào năm: `new Date().getUTCFullYear() + "-12-31"`.
Kiểm chứng: chạy prerender 3 lần liên tiếp đều `OK — 645 trang đồng bộ`.

---

## 29/11/2026

### #23 — Tách `src/` (nguồn) ↔ `docs/` (output)
Học mô hình từ repo `everon`. Trước đây mọi thứ lẫn ở root, không phân biệt
file sửa tay và file sinh tự động.

- `src/` = nguồn; `docs/` = output, Pages phục vụ từ `/docs`.
- **Ảnh crawl vào `docs/assets/img/products/`** ngay từ đầu — không có bản
  trong `src/`. `.gitignore` chặn `src/assets/img/products/`.
- `build.mjs` **PRESERVE** ảnh crawl khi dựng lại `docs/` (nếu xoá là mất
  1.246 ảnh, lần sync sau phải tải lại toàn bộ).
- Ảnh crawl chuyển từ `assets/img/products/` (root) sang `docs/`.

**Đối chiếu trước khi override:** 657 vs 657 file HTML khớp, 645 trang
prerender giống hệt byte-for-byte, 1.246 ảnh khớp tên. Chỉ sau khi khớp mới
xoá output cũ ở root.

Đồng thời **bù commit `02350e7`** (drawer mobile fix) bị thiếu khi merge
#22 — commit có trên nhánh nhưng merge xảy ra trước khi push.

### #22 — Router client + tối ưu trang chính sách
- `src/assets/js/router.js`: chuyển trang không reload, `pushState`,
  Back/Forward giữ vị trí cuộn, prefetch khi hover/focus, fallback
  `location.href` khi fetch lỗi.
- Trang chính sách dùng `loadShell()` — không tải `catalog.json` 20 KB.
- `/danh-muc/index.html` (trang "Tất cả sản phẩm") — trước đó **404** dù là
  đích của nút "Xem tất cả sản phẩm".
- Chuẩn hoá URL cũ `?sku=`/`?cat=` → URL path bằng `replaceState`.

**5 bug thật tìm bằng Chromium (Playwright):**

| Bug | Đo được | Sửa |
|---|---|---|
| Rò rỉ listener | 5 lần nav → 6 listener → menu không mở được | cờ `navBound` |
| JSON-LD tích luỹ | 6 lần nav → 16 thẻ | `MANAGED_SEL` |
| JSON-LD trùng từ đầu | 2 Product + 2 BreadcrumbList/trang | prerender ghi `id` |
| Hero trang chủ dính | trang SP vẫn có hero + h1 trang chủ | `parsePage`/`swapContent` |
| Drawer không đóng | `body.overflow=hidden` → không cuộn | `closeDrawerIfOpen` |

Thêm `announceFocus()` — focus về `<main>` sau điều hướng (a11y).

### #21 — Prerender 645 trang HTML tĩnh
`scripts/prerender.mjs` chạy **chính `app.js`** trong DOM shim, ghi
`docs/san-pham/<id>/index.html` + `docs/danh-muc/<id>/index.html`.

**Vấn đề gốc:** Googlebot không chạy JS thấy trang chi tiết **rỗng** —
516 sản phẩm không có gì để index.

- Không cần Puppeteer/Chrome. Build 645 trang ~30 giây.
- Danh mục chỉ render 48 thẻ đầu (1 thẻ ≈ 1.023 B, `bo-suu-tap` 326 SP →
  326 KB nếu render hết).
- `<base href="/">` trong mọi trang — thiếu là mất CSS ở URL nhiều cấp.
- `.nojekyll` để Pages không chạy Jekyll (645 thư mục sẽ rất chậm).

---

## 28/11/2026

### #20 — CI gate + SEO đầy đủ + tách catalog nhẹ
**Bug "CI xanh giả":** `check.mjs` lọc file bằng `!f.includes("/data/")` trên
**đường dẫn tuyệt đối** → repo ở `/data/dreamland` thì mọi file bị loại →
kiểm tra tĩnh rỗng mà vẫn PASS. Đo: `/tmp` → 468 check, `/data/dreamland` →
188 (mất 280). Sửa sang đường dẫn tương đối + `exit 1` nếu rỗng.

**SEO:**
- `og-dreamlandvn.png` 1200×630 (crawler social không đọc SVG). Lần đầu
  dùng Liberation Sans bị lỗi glyph tiếng Việt (`ĐI□P`) → chuyển FreeSans.
- Canonical + OG/Twitter 11 trang; `404.html` noindex.
- JSON-LD `Organization` (2 `LocalBusiness`) + `WebSite`/`SearchAction`.
- `Product` + `BreadcrumbList` động; **SP giá 0 không khai `Offer.price`**.
- `robots.txt` **không chặn `/assets/`** — toàn bộ nội dung do `app.js` dựng.
- `sitemap.xml` 655 URL, `lastmod` từ sync-state (không dùng ngày build).

**Tách dữ liệu:** `catalog.json` 243 KB / 20 KB gzip thay `products.json`
92 KB gzip. Trang chi tiết tải thêm 1 file ~1,9 KB.

**Bỏ `?v=` chống cache** — CDN đã trả `Cache-Control` + `ETag`. `?v=` chỉ tạo
việc phải bump đồng loạt 11 file, gây lệch phiên bản.

### #19 — Sync 4 lần/năm (thay vì hằng ngày)
Catalog nguồn đổi rất ít, quét toàn bộ tốn ~30 phút. Lịch quý giữ chi phí
thấp mà vẫn phủ hết thay đổi 3 tháng.

---

## 23–27/11/2026

- **#18** Logo + favicon MetallicBrown `#A83C12`.
- **#17** Menu tablet: cầu hover qua khe hở, chỉ mở bằng tap trên cảm ứng.
- **#15** Chất liệu thiếu hiển thị **N/A** thay "chưa có trên nguồn".
- **#13** Header 3 dòng ở tablet (721–1023px), dọn footer.
- **#12** Footer 2 dòng cuối, bỏ Zalo bán hàng, 8 link chính sách.
- **#10** Style theo diepxuan.com + 8 trang chính sách + gọn header.
- **#8** Menu mobile: drawer trượt + vuốt từ phải, accordion 2 tầng.
- **#7/#9** Menu "Sản phẩm" thay "Danh mục", căn hàng dọc.
- **#1/#3** Catalog 516 SP + giao diện trang chủ / danh mục / chi tiết.
- **#4** Style mobile: ảnh sản phẩm vuông, header gọn.
- **#5** Chống cache `style.css?v=2` (sau bỏ ở #20).

---

## Nợ kỹ thuật

- **Redirect 301 thật** từ `?sku=`/`?cat=` — hiện chỉ canonical +
  `replaceState` phía client. Bot không chạy JS vẫn thấy 200. Muốn 301 cần
  Cloudflare Redirect Rule (GitHub Pages không hỗ trợ rewrite).
- **Analytics** — chưa có, không đo được traffic và lượt bấm Zalo.
- **Trang chính sách vẫn tải `app.js` 20 KB** dù chỉ cần `site.json`
  (đã bỏ `catalog.json` nhưng chưa tách `app.js`).
- **Nhánh cũ chưa xoá** trên remote: các `codex/*` của everon (không thuộc
  repo này).
