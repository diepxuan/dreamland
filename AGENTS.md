# AGENTS.md — quy tắc làm việc trên dreamlandvn.com

Đọc `README.md` trước để hiểu kiến trúc. File này là **quy tắc bắt buộc** khi
sửa repo.

---

## 0a. Ngôn ngữ: LUÔN TIẾNG VIỆT

**Mọi thứ viết cho người đọc đều bằng tiếng Việt** — trả lời, commit message,
PR, CHANGELOG, README, AGENTS, comment trong code, tên biến/hàm nếu là từ
tiếng Việt không có tương đương ngắn.

| Chỗ | Dùng | Không dùng |
|---|---|---|
| Trả lời người dùng | tiếng Việt | tiếng Anh |
| Commit message | tiếng Việt | tiếng Anh |
| PR title/body | tiếng Việt | tiếng Anh |
| CHANGELOG | tiếng Việt | tiếng Anh |
| Comment trong code | tiếng Việt | tiếng Anh |
| Tài liệu dự án | tiếng Việt | tiếng Anh |

**Được phép giữ nguyên tiếng Anh** (không phải dịch):

- Tên lệnh, file, API: `git`, `npm`, `pushState`, `DOMContentLoaded`,
  `IntersectionObserver`, `aria-current`, `sitemap.xml`.
- Thuật ngữ kỹ thuật không có tương đương tiếng Việt ngắn gọn: `SPA`,
  `prerender`, `gzip`, `CLS`, `JSON-LD`, `content hash`.
- Tên riêng, thương hiệu: `DreamLand`, `Everon`, `Cloudflare`.
- Fragment trong code block: `const`, `function`, hoisted keys.

**Quy tắc viết:**

- Thuật ngữ tiếng Anh **lần đầu** thì kèm giải thích tiếng Việt — vd
  "prerender (rend trang HTML sẵn lúc build)".
- Số liệu + đơn vị theo kiểu Việt: `1.246 ảnh`, `516 sản phẩm`, `12,1 KB`.
- Kết luận bằng tiếng Việt, không kết thúc bằng câu tiếng Anh.

**Vì sao:** đã xảy ra lỗi — 3 lượt trả lời bằng tiếng Anh dù anh yêu cầu rõ
"tiếng việt". Session sau đọc tài liệu phải thấy quy tắc này trước khi viết.

---

## 0. Đây là SPA + prerender (mô hình lai) — hiểu trước khi sửa

Site **là SPA** (điều hướng nội bộ không reload) nhưng **mỗi URL vẫn là file
HTML thật** trên đĩa. Ba tầng, đừng phá tầng nào:

| Tầng | File | Vai trò |
|---|---|---|
| Prerender (build-time) | `scripts/prerender.mjs` | 645 trang HTML thật → Google đọc được, deep link 200 OK |
| Router (runtime) | `src/assets/js/router.js` | chặn click, `fetch`, đổi `<main>`, `pushState` → **không reload** |
| Progressive enhancement | mọi `<a href>` | JS lỗi/tắt → chạy như MPA bình thường |

**Hệ quả bắt buộc khi sửa:**

- Đụng `router.js` / `app.js` (phần render) → **phải test bằng Chromium thật**
  (xem §5). `check.mjs` chạy DOM shim, **không bắt được** lỗi listener,
  layout, history, focus.
- Sửa `app.js` → **phải chạy lại `prerender.mjs`** (prerender sinh từ chính
  `app.js`).
- Đừng "tối ưu" bằng cách bỏ prerender hay chuyển sang SPA thuần: HTML rỗng +
  GitHub Pages không rewrite = **mất SEO và deep link 404** (đã đo).

---

## 1. Ranh giới nguồn ↔ output

| Đường dẫn | Được sửa tay? | Ghi chú |
|---|---|---|
| `src/**` | ✅ **CÓ** | Nguồn duy nhất |
| `docs/**` | ❌ **KHÔNG** | Output sinh tự động |
| `scripts/**` | ✅ CÓ | |
| `.github/**` | ✅ CÓ | |
| `CNAME`, `.nojekyll` (root) | ✅ CÓ | build chép sang `docs/` |

Sửa xong `src/` phải chạy:

```bash
node scripts/build.mjs && node scripts/prerender.mjs
```

**Không bao giờ** commit thay đổi chỉ có trong `docs/` — nếu `build --check`
hoặc `prerender --check` báo lệch, chạy lại script chứ đừng sửa tay output.

---

## 1a. URL cũ `?sku=` / `?cat=` đã bỏ — đừng thêm lại

- 2 khuôn nằm ở `src/templates/page-detail.html` + `page-category.html`,
  **KHÔNG publish** ra `docs/`. URL cũ trả **404** (anh đã chốt).
- `app.js` chỉ đọc id từ **path** (`/san-pham/<id>/`): `pathSegment("san-pham")`.
  KHÔNG đọc query `sku`/`cat`.
- `router.js` KHÔNG còn `canonicalizeLegacyUrl()`.
- `check.mjs` có 3 assertion chặn tái xuất hiện — thêm lại là gate đỏ.

**Prerender đọc khuôn từ `src/templates/`** nên phải tự làm 2 việc mà
`build.mjs` từng làm hộ: `applyIncludes()` (chèn header/footer) và
`versionAssets()` (gắn `?v=`). Thiếu include → 645 trang mất header.

---

## 1b. Header/footer chỉ định nghĩa 1 chỗ

`src/templates/layout.mjs` chứa `HEADER`, `FOOTER`, `FOOTER_404`. Cả **12**
file HTML (10 trang publish + 2 khuôn prerender) chỉ có marker
`<!-- @include header -->` / `<!-- @include footer -->`.

- Sửa header/footer → sửa **layout.mjs**, không sửa 12 file.
- KHÔNG copy-paste `<header>`/`<footer>` vào file HTML — `check.mjs` sẽ FAIL.
- Assertion header/footer phải kiểm trên **`docs/`** (sau include), không
  phải `src/` (`src/` không còn nội dung đó).

---

## 1c. Cache-bust bằng content hash

`build.mjs` tính `sha1` 10 ký tự từ nội dung file → `?v=<hash>`.

- KHÔNG dùng `?v=6` viết tay — sẽ lệch giữa các trang.
- `prerender.mjs` đọc khuôn từ **`src/templates/`** nên phải TỰ gọi
  `versionAssets()` (build.mjs và prerender.mjs cùng tính hash từ
  `src/assets/...` nên ra cùng giá trị) — thiếu là 645 trang tải CSS/JS cũ.
- Không gắn `?v=` cho ảnh sản phẩm (hàng nghìn file, có ETag riêng).

---

## 1d. `shell.js` cho 9 trang policy — đừng cho chúng nạp `app.js`

9 trang `data-page="policy"` (`chinh-sach-*`, `dieu-khoan`, `huong-dan`,
`cau-hoi`, `he-thong-cua-hang`, `404`) nạp **`shell.js`**, KHÔNG nạp `app.js`.

- `shell.js` chỉ có hàm shell: `esc`, `zalo*`, `hotlinePhone`, `categoryUrl`,
  `childCategories`, `locationsHTML`, `bindSite`, `mountContactFab`,
  `renderNavMenu`, `setNavActive`, `bindNavMenu`.
- **Thiếu 1 hàm là menu/fab vỡ**, và vì `boot()` có `.catch` nên **không có
  JS error** — phải test Chromium, đếm `.nav-group` + `.loc-card`.
- Thêm hàm shell mới → phải thêm vào CẢ `app.js` và `shell.js`.
- `check.mjs` kiểm: mỗi trang nạp **đúng một** trong `app.js`/`shell.js`,
  9 trang policy dùng `shell.js`, `shell.js` có đủ 14 hàm, không chứa code
  sản phẩm, không tải `catalog.json`.

---

## 2. Sửa `app.js` thì phải prerender lại

`prerender.mjs` chạy **chính `app.js`** trong DOM shim để sinh 645 trang.
Nên mọi thay đổi render trong `app.js` **đều làm output prerender lệch** —
phải chạy lại `prerender.mjs`, không chỉ `build.mjs`.

Thứ tự bắt buộc: `build.mjs` → `prerender.mjs` → `check.mjs`.

`sync.yml` TỰ chạy `thumbs.mjs` (sinh -600/-800/-88) sau `images.mjs`. Chỉ
cần chạy tay khi thêm ảnh ngoài luồng sync: `node scripts/thumbs.mjs`
(gate `check.mjs` đỏ nếu thiếu biến thể).

---

## 3. Trước khi commit

```bash
node scripts/build.mjs --check      # OK — file dẫn xuất đồng bộ
node scripts/prerender.mjs --check  # OK — 645 trang prerender đồng bộ
node scripts/check.mjs              # 782 PASS, 0 FAIL
```

Ba lệnh trên phải xanh. `check.mjs` cũng tự gọi 2 lệnh `--check` nên chạy
`check.mjs` là đủ, nhưng chạy riêng giúp khoanh vùng lỗi nhanh hơn.

---

## 4. Viết assertion mới

Mọi thay đổi logic **phải** có assertion trong `scripts/check.mjs`, và phải
**test ngược**:

```bash
# 1. Gỡ code sửa (hoặc comment dòng xử lý)
# 2. Chạy check → phải FAIL đúng chỗ
# 3. Khôi phục code → phải PASS
```

**Assertion kiểm chuỗi code là chưa đủ.** Ví dụ sai:

```js
// ❌ Lỏng: gỡ dòng chèn hero mà vẫn PASS
check("có xử lý hero", routerJs.includes("heroHTML"));
```

```js
// ✅ Chặt: kiểm từng mắt xích hành vi
check("thu hero khi parse", /hero\.outerHTML/.test(routerJs));
check("xoá hero cũ", /cur\.remove\(\)/.test(routerJs));
check("chèn hero mới", /insertAdjacentHTML\("beforebegin", page\.heroHTML\)/.test(routerJs));
```

---

## 5. Kiểm tra hành vi bằng Chromium thật

`check.mjs` chạy trong DOM shim — **không bắt được** bug về listener, layout,
CSS, focus, history. Với thay đổi đụng tới menu / drawer / router / biến thể /
Back-Forward, **phải test bằng browser thật**:

```python
# Chromium + Playwright có sẵn trên máy này
from playwright.async_api import async_playwright
b = await p.chromium.launch(args=["--no-sandbox"])
```

Cách phát hiện "SPA có reload không": đặt marker rồi kiểm sau khi điều hướng.

```python
await pg.evaluate("window.__m = 'KEEP'")
await link.click()
# nếu window.__m mất => trang đã reload => router hỏng
```

Cách phát hiện **rò rỉ listener**: instrument `addEventListener` qua
`add_init_script`, đếm số lần gắn trên cùng element sau nhiều lần điều hướng.

---

## 6. Prerender phải deterministic

**Không dùng** trong đường render của `app.js`:

- `Date.now()` / `new Date()` lấy ngày cụ thể → đã gây lỗi lệch **445 file**
  mỗi ngày (`priceValidUntil`).
- `Math.random()`
- Bất cứ gì phụ thuộc thời gian chạy / thứ tự object không ổn định.

Kiểm tra: chạy `prerender.mjs` **2 lần liên tiếp**, lần 2 `--check` phải OK.

---

## 7. URL và đường dẫn

- **Dấu `/` cuối là bắt buộc**: `/san-pham/<id>/`, `/danh-muc/<id>/`. GitHub
  Pages chỉ phục vụ `<dir>/index.html` khi URL có `/`; thiếu `/` → 301 rồi 404.
- **`<base href="/">` phải có trong mọi file HTML** trong `src/`. Thiếu là
  mất CSS ở URL nhiều cấp (`/san-pham/assets/...`).
- Đường dẫn trong `src/*.html` và trong `app.js` (`productUrl`,
  `categoryUrl`) đều **tương đối** (`./`, `assets/...`) — dựa vào `<base>`.

---

## 8. Không chặn `/assets/` trong `robots.txt`

Toàn bộ nội dung sản phẩm do `app.js` dựng. Googlebot chỉ render JS từ file
**được phép crawl** — chặn `/assets/` là Google thấy trang rỗng và mất toàn
bộ ảnh. Chỉ chặn `/data/product/`.

---

## 9. Commit

- Message tiếng Việt, mô tả **nguyên nhân** không chỉ việc đã làm.
- Nêu số liệu đo được nếu có bug (`5 lần nav → 6 listener`).
- Ghi rõ phần **chưa làm** / đánh đổi có chủ ý.
- Không gộp refactor lớn với sửa bug.

---

## 10. Push và PR

```bash
# Kiểm tra đang ở nhánh nào TRƯỚC khi push
git branch --show-current

# Push bằng refspec tường minh — KHÔNG dùng `git push` trần
git push origin HEAD:refs/heads/<tên-nhánh>
```

**Đã từng push nhầm lên `main` 2 lần** vì dùng `git push` trần khi upstream
là `main`. Luôn kiểm tra nhánh và dùng refspec đầy đủ.

Repo dùng **squash merge** — mọi commit trên `main` có 1 parent + hậu tố
`(#N)`.

---

## 11. Cạm bẫy đã gặp (đừng lặp lại)

| Cạm bẫy | Hậu quả |
|---|---|
| `!f.includes("/data/")` lọc trên đường dẫn **tuyệt đối** | Repo ở `/data/dreamland` → mọi file bị loại → kiểm tra tĩnh **rỗng** mà vẫn PASS (xanh giả) |
| `robots.txt` chặn `/assets/` | Googlebot thấy trang rỗng, mất toàn bộ ảnh |
| Canonical tĩnh trên file khuôn | 644 URL khai là bản trùng của 1 trang, sitemap vô nghĩa |
| JSON-LD prerender ghi **không kèm `id`** | Hydrate tạo thẻ thứ hai → 2 Product/BreadcrumbList trùng |
| Hero nằm ngoài `<main>` | Router chỉ đổi `<main>` → hero trang chủ dính sang trang SP |
| `getElementById` trong shim luôn trả element | `upsertJsonLd` không bao giờ append JSON-LD |
| Gọi `bindNavMenu()` mỗi lần nav | Listener tích luỹ → menu không mở được |
| `?v=` chống cache **viết tay** | Bump đồng loạt nhiều file, dễ lệch (8 trang kẹt ?v=5). Nay dùng content hash tự động |
| Comment chứa `*/` (vd `docs/**/index.html`) | Đóng comment sớm → syntax error |
| `Date.now()` trong prerender | `--check` lệch mỗi ngày, CI đỏ vô cớ |
| **Script sync trỏ `data/` gốc thay `src/data/`** | Tự tạo lại `data/` lọt vào PR; sync-state không đọc được → cào lại 517/517 SP; allowlist/keep rỗng → 71 SP giá 0 mất "Liên hệ" + 4 SP keep bị gỡ. Đã xảy ra suốt từ PR #23 tới #27 |
| **File tạm sync không bị gitignore** | `products.full.jsonl`, `discovery.json`, `run-stats.json` lọt vào PR. Đã thêm vào `.gitignore` |
| **Thêm lại `?sku=` / `?cat=`** | Đã bỏ hoàn toàn; URL cũ phải 404. 3 assertion chặn. Prerender đọc khuôn từ `src/templates/` nên phải tự `applyIncludes` + `versionAssets` |
| **`offers` thiếu `price` cho SP giá 0** | Google Merchant báo **critical** cho toàn site → mất rich snippet cả 516 trang. Sự cố thật 12/2026 với 71 SP "Liên hệ". Nay: không giá thì KHÔNG có `offers` |
| **Quên thêm hàm vào `shell.js`** | Menu/fab trang policy không render nhưng KHÔNG có JS error (bị `.catch` nuốt). Đã xảy ra với `locationsHTML` |
| **`url()` trong CSS không dùng `<base>`** | `style="--cover:url(assets/...)"` resolve theo `/assets/css/` → `/assets/css/assets/...` 404. Phải dùng `/assets/...` (hàm `absAssetUrl`) |
| **Khai `aspect-ratio` ở 2 nơi** | `.card > a` và `.card-media` cùng set → cái sau ghi đè, khung luôn 1/1 dù `--ratio:0.75`. Một nguồn sự thật duy nhất |
| **`clamp(var(--x))` trong CSS** | Chrome không tính được → trả giá trị mặc định. Clamp trong JS rồi ghi biến |
| **Router chạy trên trang không có `app.js`** | Trang policy chỉ nạp `shell.js` → router chặn click + swap `<main>` nhưng không listener nào → tìm kiếm/cuộn/`aria-current` chết, **không có JS error**. Nay `if (!window.DreamLandUI) return;` đầu `start()` |
| **Lightbox không trap focus** | Tab đi vòng phía sau lớp che; Esc xong focus về `<body>` (người dùng bàn phím mất chỗ). Nay `tabindex=-1` + `lb.focus()` + `lbFocusables()` trap + trả focus |
| **Quên chạy `thumbs.mjs` sau khi thêm ảnh** | Ảnh không có -600/-800/-88 → `check.mjs` đỏ → PR sync không merge được. Đo 12/2026: 142/632 ảnh thiếu. Nay `sync.yml` tự chạy, assertion chặn thứ tự images → thumbs → check |
| **`rm -rf docs` khi test** | **Xoá 1.246 ảnh crawl** (output duy nhất, không sinh lại được) → production 404 toàn bộ ảnh. Đã xảy ra ở PR #26 |

---

## 11b. JSON-LD `offers` — quy tắc bắt buộc

| Trường hợp | `offers` |
|---|---|
| Giá > 0 | **Phải** có `price`, `priceCurrency`, `validFrom`, `priceValidUntil`, `availability`, `seller` |
| Giá 0 ("Liên hệ") | **Không được** có `offers` |

Google Merchant yêu cầu `offers` có `price` hoặc `priceSpecification`. Thiếu
là lỗi **critical** áp lên toàn site (không chỉ trang đó) → mất rich snippet
mọi trang sản phẩm. `check.mjs` quét cả 516 trang để chặn.

`validFrom`/`priceValidUntil` phải deterministic (neo năm, không `Date.now()`).

---

## 12. Còn nợ

- ~~Redirect 301 từ `?sku=`/`?cat=`~~ — **đã xử lý bằng cách bỏ hẳn**:
  2 khuôn không publish → URL cũ 404, không cần redirect.
- **Analytics** — chưa có, không đo được traffic và lượt bấm Zalo.
- ~~Trang chính sách tải `app.js`~~ — **đã xử lý**: tách `shell.js`
  (88,5 → 35 KB JS, payload 184 → 119 KB).
- **Sync chưa được verify end-to-end trên CI** — sau khi sửa path phải chạy
  thật 1 lần `workflow_dispatch` và xác nhận 0 file lạc, state cập nhật đúng.
