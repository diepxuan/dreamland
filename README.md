# dreamlandvn.com

Website bán hàng DreamLand của **Công ty TNHH Điệp Xuân** — nhà phân phối
tại Quảng Bình, Quảng Trị. Site tĩnh chạy trên GitHub Pages, không framework,
không backend.

- **Production:** https://dreamlandvn.com
- **Nguồn hàng:** dreamland.vn (WooCommerce) — cào qua Store API + WP REST API
- **Catalog:** 516 sản phẩm · 4.785 biến thể · 128 danh mục · 1.246 ảnh WebP
- **URL chính:** `/` · `/danh-muc/` · `/danh-muc/<slug>/` · `/san-pham/<id>/` · `/<trang>.html`

**Ngôn ngữ dự án: tiếng Việt.** Trả lời, commit message, PR, CHANGELOG,
comment trong code, tài liệu — **tất cả tiếng Việt**. Chỉ giữ tiếng Anh cho
tên lệnh/file/API (`git`, `pushState`, `aria-current`), thuật ngữ không có
tương đương ngắn (`SPA`, `prerender`, `gzip`, `CLS`), tên riêng/thương hiệu
(`DreamLand`, `Everon`). Thuật ngữ tiếng Anh lần đầu thì kèm giải thích tiếng
Việt. Quy tắc đầy đủ: `AGENTS.md` §0a.

---

## 1. Kiến trúc: `src/` (nguồn) ↔ `docs/` (output)

Mô hình này học từ repo `everon`. Mục đích: **phân biệt rõ file sửa tay và
file sinh tự động** — trước đây mọi thứ nằm lẫn ở root nên không biết file
nào là nguồn, file nào là output.

```
src/                          NGUỒN — sửa tay
├── assets/
│   ├── css/style.css         CSS (767 dòng, mobile-first)
│   ├── js/app.js             Render + dữ liệu (1.969 dòng)
│   ├── js/router.js          Router client (272 dòng)
│   ├── img/                  CHỈ logo + og image (2 file)
│   └── templates/            layout.mjs (HEADER/FOOTER) + 2 khuôn prerender
├── data/
│   ├── products.json         Catalog đầy đủ — NGUỒN SỰ THẬT
│   ├── categories.json       128 danh mục
│   ├── site.json             Showroom, Zalo, giờ mở cửa
│   ├── sync-state.json       Trạng thái sync (last_run_at, modified map)
│   ├── keep-products.json    SP giữ lại dù nguồn đã gỡ (4 SP)
│   ├── zero-price-allowed.json  71 SP giá 0 được phép
│   └── image-manifest.json   Manifest ảnh (sha256, kích thước)
└── *.html                    12 template dùng chung

docs/                         OUTPUT — GitHub Pages phục vụ, KHÔNG sửa tay
├── <template>.html           12 trang, copy từ src/ khi build
├── danh-muc/index.html       Trang "Tất cả sản phẩm"
├── danh-muc/<slug>/index.html    128 trang danh mục (prerender)
├── san-pham/<id>/index.html      516 trang sản phẩm (prerender)
├── assets/                   css/js/logo copy từ src/
│   └── img/products/         ← 1.246 ẢNH CRAWL (output, images.mjs ghi)
├── data/
│   ├── catalog.json          Bản nhẹ cho client (243 KB / 20 KB gzip)
│   └── product/<id>.json     516 file, trang chi tiết tải 1 file (~1,9 KB)
├── sitemap.xml               655 URL
├── robots.txt                sinh từ build.mjs
├── .nojekyll                 Pages KHÔNG chạy Jekyll
└── CNAME                     dreamlandvn.com
```

**Quy tắc bất di bất dịch:** `docs/` là output — **không sửa tay**. Sửa
`src/` rồi chạy `node scripts/build.mjs && node scripts/prerender.mjs`.

**Ảnh crawl sống ở `docs/assets/img/products/`**, không có bản trong `src/`.
`.gitignore` chặn `src/assets/img/products/` để không bao giờ quay lại tình
trạng 2 bản 46 MB.

---

## 1b. Kiến trúc ứng dụng: **SPA + prerender (mô hình lai)**

Site **là SPA** — điều hướng nội bộ **không reload trang**. Nhưng **không phải
SPA thuần**: mỗi URL vẫn là một file HTML thật trên đĩa.

### Vì sao không SPA thuần

| Vấn đề của SPA thuần | Hậu quả thực tế |
|---|---|
| HTML rỗng `<div id="app">` | Googlebot không chạy JS → **516 sản phẩm không index được** |
| GitHub Pages không hỗ trợ rewrite | Mọi deep link trả **HTTP 404** (`/san-pham/abc` đã đo: 404) |
| Phụ thuộc hoàn toàn JS | JS lỗi/chậm = trang trắng, 8 trang chính sách không đọc được |

### Mô hình đã chọn

```
                  ┌─────────────────────────────────────────┐
   URL thật ─────►│ docs/san-pham/<id>/index.html   (tĩnh)  │  ← Google đọc được
   (645 trang)    │ docs/danh-muc/<id>/index.html   (tĩnh)  │
                  └──────────────────┬──────────────────────┘
                                     │ hydrate
                                     ▼
                  ┌─────────────────────────────────────────┐
   Click nội bộ ─►│ router.js: fetch HTML → đổi <main>      │  ← không reload
                  │ pushState + popstate + prefetch         │
                  └─────────────────────────────────────────┘
```

**Ba tầng, mỗi tầng giải quyết một việc:**

1. **Prerender** (build-time) → 645 trang HTML **thật** trên đĩa. Google đọc
   được ngay, không cần JS. Đây là thứ khiến SPA này vẫn SEO tốt.
2. **Router client** (runtime) → chặn click link nội bộ, `fetch` HTML đích,
   chỉ hoán đổi `<main>` + hero, `pushState`. Đây là thứ khiến nó **là SPA**.
3. **Progressive enhancement** → mọi `<a>` vẫn là link thật. JS lỗi/tắt JS →
   site chạy như MPA bình thường (mỗi link là 1 lần tải trang).

### Đặc điểm cụ thể

| | |
|---|---|
| Điều hướng nội bộ | **Không reload** (đo bằng marker `window` trong Chromium) |
| URL | Thật, có `/` cuối: `/san-pham/<id>/`, `/danh-muc/<id>/` |
| Deep link | **200 OK** — vì là file tĩnh thật, không cần server rewrite |
| SEO | HTML đầy đủ + JSON-LD ở mọi trang; Googlebot thấy `<h1>`, giá, `Product` |
| Back/Forward | `popstate` khôi phục trang + **vị trí cuộn** |
| Prefetch | hover/focus → `<link rel=prefetch>` |
| Chi phí 1 lượt xem | HTML 4 KB + `catalog.json` 20 KB gzip + app.js 20 KB gzip |

### Cái phải trả giá (biết trước và đã xử lý)

Router gây ra những lỗi mà MPA không có. **5 bug thật đã gặp và sửa** — chi
tiết ở mục 3.2: rò rỉ listener, JSON-LD tích luỹ/trùng, hero trang chủ dính,
drawer mobile không đóng, focus rơi về `<body>`.

> Đây là lý do mục 3.2 và `AGENTS.md` §5 nhấn mạnh: **thay đổi liên quan
> router phải test bằng Chromium thật**, `check.mjs` (DOM shim) không bắt được
> lỗi listener/layout/history.

---

## 2. Script — 4 script, không dependency

Toàn bộ dùng **module lõi Node**, không `package.json`, không thư viện.

| Script | Dòng | Việc |
|---|---|---|
| `scripts/build.mjs` | 379 dòng | `src/` → `docs/`: copy assets/data/HTML, sinh `catalog.json`, `product/*.json`, `sitemap.xml`, `robots.txt`, `.nojekyll`, `CNAME`. Có `--check`. |
| `scripts/prerender.mjs` | 556 dòng | Sinh **645 trang HTML tĩnh** cho Google. Có `--check`. |
| `scripts/check.mjs` | 2.241 dòng | **782 assertion** — gate bắt buộc. |
| `scripts/sync/*` | 1.467 dòng | Cào dữ liệu dreamland.vn (scrape/validate/images/diff). |

### Thứ tự chạy

```bash
node scripts/sync/scrape-full.mjs   # 1. cào dữ liệu (chỉ khi sync)
node scripts/sync/images.mjs        # 2. tải ảnh WebP
node scripts/sync/validate.mjs      # 3. safety gate
node scripts/build.mjs              # 4. sinh output
node scripts/prerender.mjs          # 5. 645 trang tĩnh
node scripts/check.mjs              # 6. gate 782 assertion
```

`prerender.mjs` **phải chạy sau** `build.mjs` (cần `catalog.json` mới).

---

## 3. Kỹ thuật đã dùng

### 3.1 Prerender không dùng Chrome — DOM shim tự viết

**Vấn đề:** trang chi tiết là 1 file khuôn `san-pham.html` dùng `?sku=`, toàn
bộ nội dung do `app.js` dựng sau khi tải. Googlebot không chạy JS thấy trang
rỗng — **516 sản phẩm không có gì để index**.

**Giải pháp:** `prerender.mjs` chạy **chính `app.js`** trong một DOM shim
tối giản (`class El`, `makeHead`), bắt lấy `innerHTML` sau khi render, ghi ra
`docs/san-pham/<id>/index.html`.

```js
// Ý tưởng cốt lõi
const { byId, head } = renderPage({ page: "detail", path, template });
// byId["product-detail"].innerHTML  → HTML thật
// head._kids                        → JSON-LD Product/Breadcrumb
```

Ưu điểm: **không cần Puppeteer/Chrome**, HTML sinh ra luôn khớp với thứ
`app.js` render (vì chạy đúng `app.js`). Build 645 trang mất ~30 giây.

**Đánh đổi có chủ ý:** trang danh mục chỉ render **48 thẻ đầu**
(`CATEGORY_CARDS`), phần còn lại `app.js` render khi hydrate. Lý do: 1 thẻ
≈ 1.023 B (đo trên 1.259 thẻ), danh mục `bo-suu-tap` có 326 SP → **326 KB**
nếu render hết.

**Bẫy đã gặp:** shim phải trả **`null`** cho `getElementById` với id không có
trong template — nếu luôn trả element mới thì `upsertJsonLd()` tưởng đã có
và không bao giờ append JSON-LD.

**Bẫy 2:** output phải **deterministic**. `priceValidUntil` từng tính bằng
`Date.now() + 365` → mỗi ngày sinh khác → `--check` báo lệch 445 file. Nay
neo vào năm: `new Date().getUTCFullYear() + "-12-31"`.

### 3.2 Router client — tầng SPA (chuyển trang không reload)

`src/assets/js/router.js` — progressive enhancement, **không thay thế** MPA:

- Click link nội bộ → `fetch()` HTML đích → **chỉ hoán đổi `<main>` + hero**
  → `pushState`.
- `popstate`: Back/Forward khôi phục trang + vị trí cuộn.
- Prefetch khi hover/focus; cache HTML trong `Map`.
- Bỏ qua: modifier key, `target=_blank`, link ngoài origin, asset, hash-only.
- Fetch lỗi → `location.href` (user không bao giờ kẹt).

**5 bug thật đã tìm bằng Chromium test (Playwright)** — không phải đọc code:

| Bug | Triệu chứng | Sửa |
|---|---|---|
| Rò rỉ listener | 5 lần nav → 6 listener trên link "Sản phẩm" → menu toggle 6 lần, **không mở được** | cờ `navBound` — `bindNavMenu` chạy 1 lần |
| JSON-LD tích luỹ | 6 lần nav → **16 thẻ** JSON-LD mâu thuẫn | `MANAGED_SEL` xoá hết rồi thêm lại |
| JSON-LD trùng ngay lần đầu | mỗi trang có **2 Product + 2 BreadcrumbList** (prerender ghi không kèm `id` → `upsertJsonLd` tạo thẻ mới) | prerender ghi `id="ld-product"` |
| Hero trang chủ dính lại | sang `/san-pham/tp-12/` vẫn thấy hero + h1 trang chủ (**hero nằm ngoài `<main>`**) | `parsePage` thu hero, `swapContent` xoá/chèn |
| Drawer mobile không đóng | `nav-open=true`, `body.overflow=hidden` → trang mới bị che, **không cuộn được** | `closeDrawerIfOpen()` trong `reboot()` |

Thêm: **focus** sau điều hướng rơi về `<body>` → `announceFocus()` đưa về
`<main>` (a11y). Chỉ chạy khi người dùng bấm, không khi Back/Forward.

**Kiểm lại 13/12/2026 — 5 bug trên VẪN được sửa đúng. Nhưng tìm thêm 3 bug mới:**

| Bug | Vì sao mới lộ ra | Sửa |
|---|---|---|
| **Policy → nội dung: router chạy mà KHÔNG có `app.js`** | `shell.js` cho 9 trang policy mới tách ở PR #40. Router vẫn chặn click + swap `<main>` → trang danh mục hiện 24 thẻ (HTML prerender) nhưng **không một listener nào**: gõ tìm kiếm 24→24 thẻ, cuộn không load thêm, `aria-current` không set. `DreamLandUI = undefined` | Router `return` ngay nếu `!window.DreamLandUI` → để trình duyệt điều hướng thật (MPA). Trang đích tự nạp `app.js` |
| **Lightbox: focus kẹt ở ngoài + không trả lại** | Mở lightbox rồi Tab 6 lần → skip-link, brand, input, nav — **không phần tử nào trong dialog**. Esc xong focus về `<body>` | `tabindex="-1"` + `lb.focus()` khi mở · `lbFocusables()` trap Tab/Shift+Tab trong dialog · `lbReturnFocus` trả focus về nút mở |
| **Nút biến thể không có `aria-pressed`** | Chỉ có class `.active` — screen reader đọc "TP 12" mà **không biết đang chọn** | `aria-pressed="true/false"` cho cả `data-size` và `data-other` (cả trong HTML prerender) |

> **Đính chính về phạm vi test:** lúc đầu nghi Tab-nhảy-về-đầu-sau-Back là lỗi
> router. Chạy **baseline MPA** (tắt router bằng `__DL_NO_ROUTER__`) → MPA **cũng
> vậy** (`Back` → focus `BODY` → `Tab` → scroll 0). Đó là hành vi trình duyệt,
> không phải lỗi router. Đã đo trước khi kết luận.

### 3.3 Tách dữ liệu: catalog nhẹ + 1 file/SP

**Trước:** mọi trang tải trọn `products.json` — 3,1 MB raw / **92 KB gzip**
(biến thể chiếm 61%).

**Sau:**

| File | Dùng cho | Kích thước |
|---|---|---|
| `docs/data/catalog.json` | trang chủ + danh mục | 243 KB / **20 KB gzip** |
| `docs/data/product/<id>.json` | trang chi tiết (1 SP) | ~1,9 KB |
| `docs/data/site.json` + `categories.json` | shell (menu, hotline) | 5 KB |

Trang chính sách dùng `loadShell()` — **không tải `catalog.json`** (trước
đây tải thừa 20 KB gzip cho ~4 KB nội dung).

`catalog.json` giữ: `id, slug, sku, name, price, compare_at_price, status,
category_ids, variant_count, cover`. Bỏ: `variants`, `description`, gallery,
`attributes`, `collection_ids`.

### 3.4 SEO

- **Canonical động:** `san-pham.html` / `danh-muc.html` là khuôn dùng chung
  cho 516 + 128 URL → **cố ý KHÔNG có canonical tĩnh**; `app.js` ghi theo
  trang đang xem (`setDetailMeta`, `setCategoryMeta`). Canonical tĩnh sẽ khai
  mọi URL là bản trùng của 1 trang và làm sitemap vô nghĩa.
- **JSON-LD:** `Organization` (2 `LocalBusiness` = 2 showroom) + `WebSite` +
  `SearchAction` tĩnh; `Product` (giá, InStock, brand, seller,
  `priceValidUntil`) + `BreadcrumbList` động ở trang chi tiết.
  **SP giá 0 KHÔNG khai `Offer.price`** — tránh Google hiểu "0đ".
- **OG/Twitter:** `og-dreamlandvn.png` 1200×630 (crawler social không đọc
  SVG). Ảnh SP là `.webp` → **không dùng làm og:image** (Facebook/Zalo không
  hiện WebP), fallback về ảnh PNG chung.
- **`robots.txt`: KHÔNG chặn `/assets/`.** Toàn bộ nội dung do `app.js`
  dựng; Googlebot chỉ render JS từ file **được phép crawl**. Chặn `/assets/`
  = Google thấy trang rỗng + mất toàn bộ ảnh trên Google Images.
  Chỉ chặn `/data/product/`.
- **`sitemap.xml`:** 655 URL, `lastmod` lấy từ `sync-state` (không dùng ngày
  build — nếu dùng, Google tưởng mọi trang mới sau mỗi lần build).
  **Priority phân tầng:** 1.0 trang chủ · 0.9 danh mục gốc (6 nhóm) · 0.8
  danh mục nhánh con (122) · 0.6 sản phẩm. `changefreq`: danh mục `weekly`,
  sản phẩm `monthly` (đúng nhịp sync 4 lần/năm — trước đây để `weekly` là
  sai nhịp).

### 3.5 Chuẩn hoá URL cũ

| URL cũ | → URL mới |
|---|---|
| `/san-pham.html?sku=<id>` | `/san-pham/<id>/` |
| `/danh-muc.html?cat=<id>` | `/danh-muc/<id>/` |
| `/danh-muc.html` | `/danh-muc/` |
| `/danh-muc.html?q=…` | giữ nguyên (kết quả động) |

Dùng `history.replaceState` — không thêm history entry, Back không kẹt.
**Giới hạn:** đây là redirect **phía client**, KHÔNG phải HTTP 301. Bot
không chạy JS vẫn thấy 200 — xử lý bằng `rel=canonical`. Muốn 301 thật cần
Cloudflare Redirect Rule (GitHub Pages không hỗ trợ rewrite).

### 3.6 Cache-bust theo content hash

GitHub Pages + Cloudflare trả `Cache-Control: max-age=14400` (**4 giờ**).
Không có version trong URL thì deploy xong khách vẫn chạy JS/CSS cũ tới 4
giờ — everon đã gặp đúng sự cố này (§9.2 `TECHNICAL.md` của họ).

```js
// build.mjs
function contentHash(rel) {
  return createHash("sha1").update(readFileSync(join(SRC, rel)))
    .digest("hex").slice(0, 10);
}
// → <script src="assets/js/app.js?v=c93fe145fe">
```

**Lịch sử:** dreamland từng dùng `?v=6` **viết tay** → phải bump đồng loạt 11
file, đã từng lệch (8 trang chính sách kẹt `?v=5`). PR #20 bỏ hẳn `?v=` với
lý do "CDN có ETag" — **đúng một nửa**: `?v=` viết tay gây lệch, nhưng bỏ hẳn
thì mất khả năng bust cache. Giải pháp đúng là **hash tự động từ nội dung**.

- Hash tính từ file trong `src/`, gắn vào `docs/` khi build.
- `prerender.mjs` đọc template từ **`docs/`** (đã versioned), không phải
  `src/` — nếu đọc `src/` thì 645 trang prerender thiếu `?v=`.
- **Không** gắn `?v=` cho ảnh sản phẩm: hàng nghìn file, có ETag riêng.
- `check.mjs` kiểm hash **giống nhau giữa mọi trang** và **khớp sha1 thật**.

### 3.6b Ảnh bìa thu nhỏ (`scripts/thumbs.mjs`)

Ảnh bìa gốc 1200px nặng **109 KB trung bình** (52,2 MB cho 490 file) — gấp
~4,5 lần everon. Nhưng thẻ sản phẩm chỉ hiện **600×600**.

`scripts/thumbs.mjs` sinh **3 kích thước** cạnh ảnh gốc (đo bằng Chromium
để chọn đúng kích thước hiển thị thật):

| Biến thể | Kích thước | Dùng ở đâu (hiển thị thật) | Tiết kiệm |
|---|---|---|---|
| `-600.webp` | 600px q68 | thẻ sản phẩm (ô 600×600) | 52,2 → 15,4 MB (**−70%**) |
| `-800.webp` | 800px q72 | ảnh chính trang chi tiết (hiện ~640px) | 133 → 67,5 MB (**−49%**) |
| `-88.webp` | 88px q75 | thumb gallery (hiện 54–68px) | 133 → 1,8 MB (**−99%**) |

**Thumb gallery là lãng phí lớn nhất:** 9 ảnh gốc ~150 KB = 1,3 MB chỉ để
hiện 9 ô 60×60. Nay 9 × ~1,5 KB.

Ảnh gốc 1200px **vẫn giữ** cho lightbox (`data-full`). Cắt từ file đã có,
**không tải lại mạng** → chạy được bất cứ lúc nào, 21 phút cho 2.982 biến thể.

**Đo lại trang chi tiết:** 1.882 KB → **604 KB (−68%)**. Vẫn tải
`catalog.json` 244 KB vì khối "Sản phẩm cùng danh mục" cần danh sách SP —
**đã thử bỏ và phải revert** (mất related = mất nội dung SEO).

Trong `app.js`: `imgHTML(m, alt, extra, mode)` với `mode` = `"card"` /
`"main"` / `"thumb"`; không truyền mode = ảnh gốc (lightbox, og:image).

### 3.7 Template include (`src/templates/layout.mjs`)

Trước đây header (1.603 B) + footer (1.501 B) **copy-paste 12 lần**. Sửa 1 chi
tiết (thêm `<base href="/">`, đổi link footer) phải chạy `sed` vòng lặp 12
file, dễ sót.

Nay 12 file HTML chỉ còn marker:

```html
<!-- @include header -->
... nội dung riêng của trang ...
<!-- @include footer -->      <!-- 404.html dùng @include footer404 -->
```

`build.mjs` thay marker bằng `HEADER` / `FOOTER` / `FOOTER_404` từ
`src/templates/layout.mjs`. `check.mjs` chặn copy-paste lại: file nào trong
`src/` chứa `<header>` trực tiếp là FAIL.

**Lưu ý:** assertion header/footer phải kiểm trên **`docs/`** (output sau
include), không phải `src/` — `src/` không còn nội dung đó.

### 3.7b JSON-LD `offers` — chỉ khai khi có giá thật

Google Merchant yêu cầu `offers` **phải** có `price` hoặc `priceSpecification`.
Trước đây 71 SP "Liên hệ" (giá 0) vẫn sinh `offers` nhưng bỏ `price` →
Search Console báo **critical** cho toàn site, làm mất rich snippet của cả
516 trang sản phẩm.

**Quy tắc nay (`app.js`, hàm `setDetailMeta`):**

| Trường hợp | `offers` |
|---|---|
| Có giá > 0 | Đầy đủ: `price`, `priceCurrency: VND`, `validFrom`, `priceValidUntil`, `availability`, `seller` |
| Giá 0 ("Liên hệ") | **KHÔNG có `offers`** — Schema.org cho phép Product không offers = "chưa công bố giá" |

Không khai `price: 0` (Google coi là dữ liệu sai) và không dùng
`AggregateOffer` (sẽ hiển thị khoảng giá không đúng chính sách "Liên hệ" của
shop). Đánh đổi có chủ ý: mất rich snippet giá của 71 trang, đổi lấy việc
không còn lỗi critical áp lên 516 trang.

`validFrom` neo vào năm (`YYYY-01-01`) cùng với `priceValidUntil`
(`YYYY-12-31`) — cả 2 đều deterministic, không dùng `Date.now()`.

### 3.7c URL cũ `?sku=` / `?cat=` — đã bỏ hoàn toàn

Trước đây 2 file khuôn `danh-muc.html` / `san-pham.html` được publish và phục
vụ URL cũ `?cat=` / `?sku=`, kèm `canonicalizeLegacyUrl()` đổi URL phía client.
Nay **bỏ hẳn**:

| | Trước | Sau |
|---|---|---|
| `src/danh-muc.html`, `src/san-pham.html` | publish ra `docs/` | chuyển vào `src/templates/`, **không publish** |
| Code đọc `?cat=` / `?sku=` | có trong `app.js` | **0** — chỉ đọc id từ path |
| `canonicalizeLegacyUrl()` | có trong `router.js` | **đã xoá** |
| URL cũ | 200 + noindex | **404** |

**Vì sao `prerender.mjs` đọc từ `src/templates/` chứ không phải `docs/`:**
template không còn publish thì không có bản trong `docs/`. Kéo theo 2 việc
prerender phải tự làm, vì trước đây `build.mjs` làm hộ khi ghi ra `docs/`:

1. **`applyIncludes()`** — thay `<!-- @include header -->`. Thiếu bước này thì
   645 trang mất header/footer (đã xảy ra thật khi chuyển template, phát hiện
   bằng cách so sánh output trước/sau).
2. **`versionAssets()`** — gắn `?v=<content-hash>`. Template trong `src/`
   chưa có hash; thiếu thì khách bị cache CSS/JS cũ 4 giờ.

### 3.7d Load bất tận + cá nhân hoá (chỉ ở client)

Trang danh mục lớn render **hết** SP ngay từ đầu — `/danh-muc/bo-suu-tap/`
326 thẻ = **5.524 DOM node**, re-render **376 ms**. Nay:

**Load bất tận (phương án B)** — render 24 thẻ/lần, cuộn tới đâu render tới đó:

| | Trước | Sau |
|---|---|---|
| Thẻ render lần đầu | 326 | **24** |
| DOM node lần đầu | 5.524 | **695** |
| Network request thêm | — | **0** (catalog.json đã có trong RAM) |
| Re-render 326 thẻ | 376 ms | **54 ms** |

Dùng `IntersectionObserver` + `rootMargin: "600px"` (load **trước** khi user
chạm đáy). Fallback: nút "Xem thêm" khi trình duyệt/WebView cũ không có
observer. State (`PAGE_SIZE`, `shown`) **tách khỏi data** và reset khi đổi
danh mục / bộ lọc — nếu không sẽ dính state cũ (đúng loại bug listener-leak ở
PR #22).

**`content-visibility: auto` (phương án C)** — thẻ ngoài viewport được browser
bỏ qua layout/paint: re-render **376 → 118 ms** (−69%). `contain-intrinsic-size:
auto 340px` để scrollbar không nhảy.

**Cá nhân hoá "Phù hợp với bạn" (progressive)**

Mỗi khách thấy thứ tự SP riêng, nhưng **build vẫn deterministic**:

| | |
|---|---|
| Seed | `localStorage.dl_seed` — 9 chữ số, tạo 1 lần, dùng lại |
| Xáo thứ tự | FNV-1a hash(seed + id) — rẻ, không cần thư viện |
| **Lần đầu ghé** | **KHÔNG xáo** — giữ thứ tự prerender, khách không thấy giật |
| Lần sau | Xáo theo seed ⇒ "gu của tôi", ổn định qua mọi lần ghé |
| Chỉ đổi thứ tự | **Không lọc, không ẩn SP nào** — không rủi ro mất hàng |
| Build | `window.__PRERENDER__ = true` ⇒ giữ nguyên thứ tự, hash 645 trang giống hệt |

**Bug đã gặp:** seed tạo bằng `(Date.now()%1e9)*1000` sinh **12 chữ số** trong
khi regex kiểm chỉ nhận ≤10 → seed bị **tạo lại mỗi reload**, không khách nào
được cá nhân hoá. Nay seed 9 chữ số + regex `\d{1,12}`.

**Vì sao không `Math.random()` trực tiếp:** `prerender.mjs` chạy chính
`app.js` để sinh 645 trang. Random ở đó làm mỗi lần build ra HTML khác →
`prerender --check` lệch 645 file. Random **chỉ chạy trong browser**.

### 3.7e "Sản phẩm liên quan" — theo cách everon + cải tiến 3 tầng

**Bug đã sửa (đối chiếu everon):** section related nằm **trong**
`#product-detail`, mà `.detail { display:grid }` 2 cột ở desktop → section
thành grid item thứ 3, rơi vào cột 1 hàng 2, **chỉ rộng 478px / 1400px (34%)**,
cột 2 trống. Thêm nữa `.gallery` có `position: sticky` nên đè lên card khi cuộn.
Everon gặp đúng 2 lỗi này và sửa bằng cách tách related **ra ngoài** grid.

Nay `#related-mount` nằm ngoài `.detail` (trong `page-detail.html`):
**1168px / 1400px (83%)**, không đè.

**Bù 3 tầng** — dùng cây danh mục của dreamland (everon phẳng nên dùng `group`):

| Tầng | Tiêu chí | Vì sao |
|---|---|---|
| 1 | Cùng danh mục **lá** | Chính xác nhất — cùng loại hàng |
| 2 | Cùng danh mục **gốc** | Cùng nhóm lớn (Chăn/Đệm/Ruột/Phụ kiện) |
| 3 | Cùng **tầm giá ±30%** | Cải tiến so với everon: SP cùng tầm tiền dễ được cân nhắc hơn SP ngẫu nhiên khác nhóm |

Header 2 phần: tiêu đề + **"Xem tất cả →"** sang danh mục (everon cũng vậy) —
khách không ưng SP nào thì đi tiếp được.

Sắp theo tên để **deterministic** (prerender `--check` phải ổn định).

**Bẫy đã gặp:** đổi id `related-wrap` → `related-mount` nhưng quên
`prerender.mjs` → 516 trang có mount **rỗng**. Gate bắt được: *"related: có 4
sản phẩm — đếm được 0"*.

### 3.7f Trang chủ: 8 SP ưu tiên + load bất tận (và được prerender)

**Hai thiếu sót đã sửa:**

| | Trước | Sau |
|---|---|---|
| 8 SP tiêu biểu | Luôn 8 SP đầu **A–Z** → mọi khách thấy y hệt, 508 SP còn lại không bao giờ xuất hiện | **Thứ tự ưu tiên** (cùng seed với "Phù hợp với bạn") — mỗi khách một khác |
| Cuộn trang chủ | Không có gì để cuộn (8 SP rồi hết) | Cuộn → nạp thêm **24 SP/lần** tới hết 516 |
| HTML tĩnh trang chủ | `#featured-grid` **RỖNG** → Google thấy 0 sản phẩm | **8 thẻ + 8 link thật** tới `/san-pham/` |

**Load bất tận dùng chung** (`mountInfinite()`): tách khỏi `initCategory` để
trang chủ dùng lại — cùng `IntersectionObserver` + `rootMargin: 600px`, cùng
nút "Xem thêm" fallback.

**Prerender trang chủ:** `prerender.mjs` có `buildHomePage()` → **646 trang**
(trước 645). 8 thẻ trong HTML tĩnh là link thật, giúp Googlebot khám phá 516
trang sản phẩm từ trang chủ.

**Cá nhân hoá nhất quán:** cùng `ensureSeed()` + `applyPersonalOrder()` như
trang danh mục, nên một khách thấy cùng "gu" ở cả 2 nơi. Lần đầu vẫn giữ thứ
tự gốc (không giật), và build vẫn deterministic (646 trang hash giống hệt).

### 3.7g `shell.js` — tách JS cho 9 trang chính sách

9 trang policy (`chinh-sach-*`, `dieu-khoan`, `huong-dan`, `cau-hoi`,
`he-thong-cua-hang`, `404`) có **HTML tĩnh đầy đủ** — chúng chỉ cần JS để
render menu header, footer động, nút Zalo nổi.

Trước đây tải toàn bộ `app.js` (88,5 KB) chỉ để làm việc đó:

| | Trước | Sau |
|---|---|---|
| JS trang policy | **88,5 KB** (`app.js` + `router.js`) | **35 KB** (`shell.js` + `router.js`) |
| Payload trang policy | **184 KB** | **119 KB** (−35%) |
| `catalog.json` | không tải (đã tối ưu #37) | không tải |

`shell.js` chứa **đúng** những gì shell cần: `esc`, `zaloUrl`,
`variantLabel`, `zaloMessage`, `zaloButtonsHTML`, `hotlinePhone`,
`categoryUrl`, `childCategories`, `locationsHTML`, `bindSite`,
`mountContactFab`, `renderNavMenu`, `setNavActive`, `bindNavMenu`.

**Trùng lặp code là đánh đổi có chủ ý:** `app.js` vẫn chứa các hàm này vì
trang chủ/danh mục/chi tiết cần. Dự án không có bundler, không ESM import —
tách module thật sẽ phức tạp hơn nhiều so với lợi ích.

**Router vẫn an toàn:** `router.js` gọi `DreamLandUI.reboot()` với guard
`if (ui && ui.reboot)`. Trang policy không có `DreamLandUI` nên SPA nav ở đó
fallback về tải trang bình thường — đúng, vì policy là HTML tĩnh.

**Bẫy đã gặp:** `bindSite()` gọi `locationsHTML()` — thiếu hàm này thì
`bindSite` throw, **menu không render** nhưng **không có JS error** (bị catch
nuốt). Chỉ phát hiện khi chạy Chromium và thấy `navGroups: 0`.

### 3.7h Accessibility + typography (học từ diepxuan.com)

Sau khi review `www.diepxuan.com` (site công ty mẹ) — 3 cải tiến được áp:

**1. Skip link** — phần tử đầu tiên trong `<body>`:

```html
<body data-page="home"><a class="skip-link" href="#main">Bỏ qua điều hướng</a>
```

Người dùng bàn phím / trình đọc màn hình **không phải Tab qua ~20 link menu**
ở mỗi trang. Trước đây phải Tab 20 lần mới tới nội dung.

- Dùng `left: -9999px` (**KHÔNG** `display:none` / `visibility:hidden` — hai
  thuộc tính đó làm phần tử **không focus được**, skip link vô dụng).
- Thêm `id="main"` cho `<main>` (trước đây không có id → `href="#main"` không tới).
- Sinh trong `applyIncludes()` của **cả** `build.mjs` và `prerender.mjs` —
  1 chỗ, áp cho 10 trang + 646 trang prerender.

**2. `aria-current="page"`** trong `setNavActive()`:

Trước đây chỉ thêm class `.active` → **chỉ người nhìn thấy màu mới biết đang
ở đâu**. Nay set `aria-current="page"` để screen reader đọc "trang hiện tại".
Sửa ở **cả** `app.js` và `shell.js`.

**3. `clamp()` cho heading** — bỏ media query override:

| Selector | Trước (3 rule) | Sau (1 rule) |
|---|---|---|
| `.hero h1` | 25px / 30px / 38px ở 3 nơi | `clamp(25px, 4.8vw, 38px)` |
| `.section h2` | 23px cố định | `clamp(20px, 3.4vw, 26px)` |
| `.page-title` | 22px / 26px | `clamp(22px, 3.6vw, 28px)` |
| `.detail-info h1` | 21px / 25px | `clamp(21px, 3.2vw, 27px)` |

Đo bằng Chromium: 320px → 25px · 600px → 28,8px · 720px → 34,6px · 900px+ → 38px.
Co giãn **liên tục**, không nhảy bậc.

**4. `-webkit-text-size-adjust: 100%`** — iOS không phóng chữ khi xoay ngang.

**Không học từ diepxuan:** trang chủ họ dùng `<div data-featured-grid>` **rỗng**
(không prerender → Google thấy 0 sản phẩm) và chỉ 1 kích thước ảnh. Dreamland
đã tốt hơn ở cả hai.

### 3.7i Ảnh chữ nhật: `contain` + nền mờ + lưu kích thước

Đo 1.246 ảnh gốc: **1.082 vuông (86,8%)**, **96 ngang (7,7%)**, **68 dọc
(5,5%)**. Với khung vuông + `object-fit: cover`:

| Loại ảnh | `cover` cắt |
|---|---|
| Ngang 3:2 (w/h 1.5) | **33%** mỗi bên |
| Ngang rộng (1.63) | **39%** mỗi bên |
| Dọc 2:3 (0.67) | **33%** trên + dưới |

Nếu ảnh chụp cả bộ chăn ga, phần bị cắt có thể là **chính sản phẩm**.

**Sửa (2 lớp):**

1. **`object-fit: contain`** cho `.card img` và `.gallery .main-img` — giữ
   100% ảnh. Khung **vẫn vuông cố định** để lưới đều (đã thử cho khung co
   theo tỉ lệ thật: lưới **so le**, thẻ ảnh dọc 369px cạnh thẻ vuông 277px).
2. **Nền mờ** (`.card-media::before` / `.main-wrap::before`): ảnh đã có phía
   sau, `filter: blur(16px)`, `opacity: .35` — lấp 2 dải trống, kỹ thuật
   Apple/Spotify dùng. Dùng biến thể `-600` (31 KB) chứ không tải thêm ảnh gốc.

**Lưu kích thước ảnh (nền tảng cho tương lai):**

`products.json` có `media[].width/height = null` (scraper không đo), nhưng
**`image-manifest.json` CÓ** (images.mjs chạy `ffprobe`). `build.mjs` join
2 nguồn:

```js
const imageManifest = JSON.parse(readFileSync(.../image-manifest.json)).images;
function mediaSize(m) {
  const hit = m && m.src ? imageManifest[m.src] : null;
  return { w: Number(m.width) || Number(hit.width) || 0, ... };
}
```

`catalog.json` giờ có `cover.{w, h, ratio, wide, tall}` — **490/516 SP**
(26 SP không có ảnh). Client dùng được cho: chọn layout (ảnh ngang rộng →
2 cột), chặn layout shift, thống kê ảnh lệch chuẩn.

**Biến thể ảnh giờ TỰ SINH trong CI:** `sync.yml` chạy
`images.mjs` (tải + WebP) → **`thumbs.mjs`** (cắt -600/-800/-88) → `check.mjs`
(gate đòi đủ biến thể). Trước đây bước `thumbs.mjs` **không có** trong
workflow, phải chạy tay — sync thêm ảnh mới là PR đỏ vì thiếu biến thể
(đo 12/2026: **142/632 ảnh** thiếu vì lý do này).

**3 bug đã gặp ở phần này (đã ghi vào AGENTS §11):**

1. `url()` trong CSS **không** resolve theo `<base href="/">` — resolve theo
   `/assets/css/` → `/assets/css/assets/img/...` **404**. Phải dùng đường dẫn
   tuyệt đối `/assets/...` (hàm `absAssetUrl`).
2. Khai `aspect-ratio` ở **2 nơi** (`.card > a` và `.card-media`) → cái sau
   ghi đè, khung luôn `1/1` dù `--ratio: 0.75`.
3. `clamp(var(--x))` trong CSS — Chrome **không tính được**, trả mặc định.
   Clamp trong JS rồi ghi biến.

### 3.8 Giao diện

- **Mobile-first**, CSS thuần 765 dòng, không framework.
- **Header 3 dòng** ở tablet (721–1023px): logo + "Gọi showroom" / tìm kiếm
  full-width / nav ngang. Không drawer ở dải này.
- **Menu mobile:** drawer trượt từ phải + vuốt mở/đóng, accordion 2 tầng
  (6 nhóm gốc → danh mục con), chỉ 1 nhóm mở tại 1 thời điểm.
- **Menu tablet:** cầu hover `padding-bottom: 30px; margin-bottom: -30px` để
  di chuột từ link xuống panel không bị sập.
- **Thư viện ảnh:** nút Trước/Sau, lightbox tự viết, dải thumb trượt ngang.
- **Fallback ảnh 3 cấp:** ảnh tự lưu (`docs/assets/`) → `source_url` (nguồn)
  → placeholder SVG data-URI.
- **Giá:** hiển thị **giá gốc** (`compare_at_price`); giá 0 hiện "Liên hệ",
  không hiện "0đ".
- **Biến thể:** suy trục từ dữ liệu thật (`variantAxes`), nút không tồn tại
  tổ hợp thì `disabled` (`hasVariantFor`).
- **Nút liên hệ nổi:** 1 nút tròn → 4 lựa chọn (Zalo 0911, Zalo 0363, Gọi
  0911, Gọi 0363).

---

## 4. Gate `check.mjs` — 782 assertion

Chạy mỗi PR + mỗi push `main` (`.github/workflows/check.yml`). Không cần
browser, không gọi mạng.

| Nhóm | Nội dung |
|---|---|
| Tĩnh | không lộ `dreamland.vn` trong file giao diện, link ngoài chỉ Zalo/bản đồ/tên miền mình, footer 8 link chính sách, logo/favicon SVG |
| CSS | 29 assertion: breakpoint, drawer, dropdown 3 cột, chip, lightbox… |
| Render | chạy `app.js` trong DOM shim: trang chủ, danh mục, chi tiết, lọc, sắp xếp, biến thể, thư viện ảnh, fallback ảnh |
| SEO | canonical, OG/Twitter, JSON-LD tĩnh + động, `?q=` canonical, SP giá 0 không khai giá |
| Prerender | 645 trang đồng bộ (`--check`), nội dung thật cho crawler, `/danh-muc/index.html`, `<base href="/">`, JSON-LD có `id` |
| Router | popstate, pushState + scrollY, escape hatch, chỉ chặn link nội bộ, fallback, prefetch, chuẩn hoá URL, đóng drawer, focus, hero |
| Dữ liệu | 516 SP / 4.785 biến thể / 1.246 ảnh / 128 danh mục / 71 SP giá 0 |

**Bài học:** assertion kiểm **chuỗi code** ("có chữ `heroHTML`") không đủ —
phải kiểm từng hành vi. Lần đầu tôi viết vậy, gỡ code sửa mà gate vẫn xanh.
Đã sửa thành kiểm cả 3 mắt xích và test ngược lại.

**Bug từng có trong chính `check.mjs`:** lọc file bằng `!f.includes("/data/")`
trên đường dẫn **tuyệt đối** → khi repo ở `/data/dreamland` thì mọi file bị
loại, kiểm tra tĩnh **rỗng** mà vẫn báo PASS. Đo được: `/tmp` → 468 check,
`/data/dreamland` → 188 check (mất 280). Đã sửa sang đường dẫn tương đối +
`exit 1` nếu rỗng, và workflow có ngưỡng tối thiểu.

---

## 5. Sync pipeline

`.github/workflows/sync.yml` — **4 lần/năm**, 03:00 VN ngày 1/1, 1/4, 1/7,
1/10 (cron UTC 20:00 ngày 31/12, 31/3, 30/6, 30/9). Mỗi lần chạy theo lịch
đều **quét toàn bộ**.

Thứ tự: scrape → images → validate (+ safety gate) → **build** →
**prerender** → diff → mô tả PR → mở PR (**không tự merge**).

- **Tín hiệu thay đổi:** trường `modified` từ WP REST API
  `/wp-json/wp/v2/product` (Store API không trả `date_modified`). Sitemap
  `lastmod` thiếu ~4 SP nên không dùng làm tín hiệu chính.
- **Safety gate** (`validate.mjs`): chặn nếu mất >10% catalog, có giá âm,
  hoặc SP giá 0 ngoài `zero-price-allowed.json`.
- **`keep-products.json`:** 4 SP không còn trên nguồn nhưng quyết giữ lại.
- **Ảnh:** tải mới/thay đổi, thu ≤1200px, WebP q70, ghi vào
  `docs/assets/img/products/` qua `DOCS_ROOT`.

---

## 6. Deploy

GitHub Pages, **source = `main` / `/docs`**, build type `legacy` nhưng có
`.nojekyll` nên Pages phục vụ file tĩnh trực tiếp (Jekyll xử lý 645 thư mục
sẽ rất chậm).

Deploy fail với `Ensure GITHUB_TOKEN has permission "id-token: write"` là
lỗi hạ tầng tạm thời — trigger lại bằng
`gh api -X POST repos/diepxuan/dreamland/pages/builds`.

---

## 7. Điều cần biết khi làm tiếp

1. **Đừng sửa `docs/`** — sửa `src/`, chạy `build` + `prerender`.
2. **Sau khi sửa `src/assets/js/app.js`** phải chạy `prerender` lại (nội dung
   prerender sinh từ chính `app.js`).
3. **Mọi thay đổi logic cần assertion** trong `check.mjs`, và **test ngược**
   (gỡ code sửa → gate phải đỏ).
4. **Kiểm tra thật bằng Chromium** (`/usr/bin/chromium` + Playwright có sẵn)
   cho các luồng phụ thuộc hành vi: menu, drawer, biến thể, Back/Forward.
5. **Prerender phải deterministic** — không dùng `Date.now()`, `Math.random()`,
   hay bất cứ thứ gì đổi giữa các lần chạy.
6. **URL có dấu `/` cuối là bắt buộc** — GitHub Pages chỉ phục vụ thư mục qua
   `<dir>/index.html` khi có `/`.
7. **`<base href="/">` trong mọi trang** — thiếu là mất CSS ở URL nhiều cấp.
8. Còn nợ: **redirect 301 thật** (cần Cloudflare Redirect Rule), **analytics**
   (chưa có, không đo được traffic và lượt bấm Zalo).

---

## 8. Lịch sử

Xem `git log`. Các mốc lớn:

| Ngày | Việc |
|---|---|
| 23–25/11 | Catalog 516 SP, giao diện, style theo diepxuan.com, 8 trang chính sách |
| 26–27/11 | Menu mobile drawer, menu tablet 3 dòng, logo MetallicBrown, sync 4 lần/năm |
| 28/11 | PR #20: CI gate + SEO đầy đủ + tách catalog nhẹ (92 KB → 20 KB gzip) |
| 29/11 | PR #21: prerender 645 trang · PR #22: router client + 5 bug fix · PR #23: tách `src/` ↔ `docs/` |
| 30/11 | PR #24: sửa prerender không deterministic |
