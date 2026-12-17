# MEMORY — backlog kỹ thuật dreamlandvn.com

> Chuẩn hoá 2026-12-17: runtime hiện tại DSH; workspace `/data/dreamland/`; Git: task/heartbeat tự tạo PR, chỉ commit + push lên PR mới hoặc PR đang mở liên quan, không push `main`, không tự merge/close. Ghi chú lịch sử giữ nguyên bối cảnh.

Bộ nhớ dài hạn cho các session sau. Vai trò file này (không trùng lặp với các
file khác):

| File | Vai trò |
|---|---|
| `README.md` | Nguồn duy nhất về **kiến trúc** — đọc trước khi sửa code |
| `AGENTS.md` | **Quy tắc bắt buộc** — code scope, gate, test ngược, git |
| `CHANGELOG.md` | **Lịch sử** release theo ngày |
| `MEMORY.md` (file này) | **Backlog** — việc còn phải làm, kèm bằng chứng đã đo |

> **Trạng thái:** tạo 01/12/2026 từ review toàn bộ (không sửa code).
> **Cập nhật 01/12/2026 (PR #28):** đã sửa **P0-1, P0-2, P0-3, P1-1, P1-2, P2-1**
> và phần file tạm sync. Gate **729 PASS / 0 FAIL**. Các mục dưới đây giữ lại
> làm **hồ sơ** (bằng chứng + bài học), đánh dấu ✅ ở mục đã xong.

Quy tắc khi làm xong một mục: **xoá mục đó khỏi file này + ghi vào
`CHANGELOG.md`**. Đừng để backlog trôi thành tài liệu sai.

---

## Trạng thái đo được (baseline để so sánh sau khi sửa)

| Hạng mục | Giá trị |
|---|---|
| Sản phẩm / biến thể / danh mục | 516 / 4.785 / 128 |
| Ảnh crawl `docs/assets/img/products/` | 1.246 WebP, **0 mồ côi** |
| `docs/` | 141 MB (ảnh 130 MB) · `.git` 143 MB |
| Trang `docs/` | 645 prerender + 12 template |
| Sitemap | 655 URL |
| Live | 200 OK: `/`, `/danh-muc/`, `/san-pham/<id>/`, `sitemap.xml`, `robots.txt` |

Đã kiểm chứng bằng Chromium thật (Playwright), không chỉ DOM shim:

- **SPA không reload:** đặt `window.__m='KEEP'` rồi click link nội bộ → marker
  còn nguyên sau khi URL đổi. Router đúng.
- **Không rò rỉ listener:** 5 vòng điều hướng SPA, đếm qua `add_init_script`
  instrument `EventTarget.prototype.addEventListener` → nút menu chỉ 1
  listener, không tích luỹ.
- **Prerender deterministic:** chạy `prerender.mjs` 2 lần liên tiếp → lần 2
  `--check` OK, `git status` sạch.
- **Build giữ ảnh:** chạy `build.mjs` → 1.246 ảnh trước và sau, checksum khớp.

---

## P0 — Sync pipeline đang hỏng (chưa ai biết)

### ✅ ĐÃ SỬA — P0-1. `scrape-full.mjs` trỏ `data/` thay vì `src/data/` — 8 chỗ

**Bằng chứng:** `scripts/sync/scrape-full.mjs` dòng 33-40:

```js
const OUT_FILE = resolve(ROOT, 'data', 'products.json');      // dòng 33
const CATS_FILE = resolve(ROOT, 'data', 'categories.json');   // dòng 34
const STATS_FILE = resolve(ROOT, 'data', 'run-stats.json');   // 35
const JSONL_FILE = resolve(ROOT, 'data', 'products.full.jsonl'); // 36
const DISCOVERY_FILE = resolve(ROOT, 'data', 'discovery.json');  // 37
const STATE_FILE = resolve(ROOT, 'data', 'sync-state.json');     // 38
const ALLOWLIST_FILE = resolve(ROOT, 'data', 'zero-price-allowed.json'); // 39
const KEEP_FILE = resolve(ROOT, 'data', 'keep-products.json');   // 40
```

Thư mục `data/` ở gốc repo **đã bị PR #23 xoá** (tách `src/` ↔ `docs/`).
`sync.yml` đã được sửa đúng sang `src/data/` (16 chỗ), nhưng **script thì chưa**.

**Đây đúng cái bẫy everon đã ghi ở `MEMORY.md` §9.1 của họ** ("PR #44 tách
src/ + docs/ nhưng không cập nhật sync.yml → 16 path `data/`"). Dreamland sửa
workflow, quên script.

Đã chạy thật để xác nhận (rồi dọn):

```
$ node scripts/sync/scrape-full.mjs
- Ghi /data/dreamland/data/categories.json (128 danh mục)
- Sản phẩm toàn catalog: 517
- Chạy tăng dần: 517/517 SP thay đổi/mới, dùng lại 0 SP.
```

**Hậu quả (3 tầng, tầng sau nặng hơn tầng trước):**

1. `mkdirSync` (dòng 641/727/810/879) **tự tạo lại** `data/` ở gốc. Thư mục
   này **KHÔNG bị `.gitignore`** (đã test: `git status` báo `?? data/`) →
   **lọt vào PR sync**, làm rác repo và dễ khiến `build.mjs`/`check.mjs` đọc
   nhầm bản cũ.
2. `readFileSync(STATE_FILE)` không thấy file → sync **coi mọi SP là mới**
   (`517/517 dùng lại 0`) → mỗi lần chạy cào **toàn bộ ~30 phút** thay vì
   tăng dần.
3. `loadZeroPriceAllowlist()` và `loadKeptSlugs()` đều `try/catch` trả **rỗng**
   khi thiếu file → **71 SP giá 0 mất quyền "Liên hệ"**, và **4 SP trong
   `keep-products.json` bị gỡ khỏi site**. Trong khi đó `validate.mjs` (chạy
   sau) lại đọc `src/data/zero-price-allowed.json` **đúng** → nó thấy đủ
   allowlist, không cảnh báo gì. Hai bên lệch nhau, im lặng.

**Vì sao CI không bắt:** đã thử đổi `sync.yml` về `data/` rồi chạy
`check.mjs` → **vẫn 721 PASS**. Không assertion nào kiểm path của sync.

**Cách sửa:** đổi 8 dòng trên thành `resolve(ROOT, 'src', 'data', ...)`.
Nên thêm hằng số dùng chung, ví dụ `const DATA = resolve(ROOT, 'src', 'data')`
rồi các file suy ra từ đó — lần sau tách thư mục chỉ sửa 1 chỗ.

**Test ngược bắt buộc:** gỡ về `data/` → phải FAIL.

---

### ✅ ĐÃ SỬA — P0-2. `images.mjs` prune ảnh sai thư mục (bom hẹn giờ)

**Bằng chứng:** `scripts/sync/images.mjs` dòng 265-266:

```js
const p = resolve(ROOT, old.local_path);                                  // 265
if (p.startsWith(join(ROOT, 'assets', 'img', 'products') + '/') && existsSync(p)) {  // 266
```

Ảnh sống ở `DOCS_ROOT` (`docs/assets/...`), không phải `ROOT`. Đã đo:

```
images.mjs sẽ xoá: /data/dreamland/assets/img/products/.../cover.webp  → KHÔNG tồn tại (no-op)
ảnh thật nằm ở:    /data/dreamland/docs/assets/img/products/.../cover.webp → còn nguyên
guard cho phép xoá? true   ← guard pass nên không ai thấy sai
```

**Hậu quả:** khi nguồn gỡ ảnh của một SP, file cũ **không bao giờ bị dọn** →
ảnh mồ côi tích tụ vĩnh viễn. Hiện **0 ảnh mồ côi** nên chưa ai thấy — đây là
lỗi chờ, không phải lỗi đang lộ. Nhưng đúng loại lỗi đã gây sự cố PR #27
(xoá 1.246 ảnh).

**Cách sửa:** dùng `DOCS_ROOT` cho cả `resolve` và `startsWith`:

```js
const p = resolve(DOCS_ROOT, old.local_path);
if (p.startsWith(join(DOCS_ROOT, 'assets', 'img', 'products') + '/') && existsSync(p)) {
```

**Test ngược:** xoá 1 `src` khỏi media của 1 SP trong `products.json` (bản
nháp) → chạy `images.mjs` → file tương ứng phải bị xoá khỏi `docs/`.

**Cẩn thận:** đừng chạy `images.mjs` thật khi test — nó tải ảnh qua mạng.

---

### ✅ ĐÃ SỬA — P0-3. `sync.yml` không chạy `check.mjs`

`sync.yml` chỉ chạy `build.mjs` + `prerender.mjs` + `validate.mjs`, **không**
chạy `check.mjs`. Nghĩa là PR sync do bot tạo **không đi qua gate 721
assertion**. Chỉ `check.yml` (chạy trên `pull_request` *mọi* PR) mới bắt —
nhưng cấu hình này dễ vỡ nếu sau này sync mở PR bằng token khác hoặc bỏ
trigger.

**Cách sửa:** thêm step `node scripts/check.mjs` sau `prerender.mjs` trong
`sync.yml`, hoặc xác nhận rõ trong README rằng gate đến từ `check.yml` chứ
không từ sync.

---

## P1 — Duplicate content đang trên production

### ✅ ĐÃ SỬA — P1-1. `danh-muc.html` + `san-pham.html` là khuôn rỗng nhưng vẫn được index

Hai file này **không còn canonical tĩnh** (đã bỏ ở PR #20, đúng), nhưng giờ
chúng **không có canonical và không có noindex**, lại **có mặt trong sitemap**.

Đo trên `docs/`:

| File | Bytes | Thẻ SP | Canonical | noindex | Trong sitemap |
|---|---|---|---|---|---|
| `docs/danh-muc.html` | 10.818 | 0 | ❌ | ❌ | ✅ `priority 0.9` |
| `docs/san-pham.html` | 9.577 | 0 | ❌ | ❌ | ✅ |

Đo trên live — 3 URL cùng tồn tại:

| URL | Bytes | Nội dung |
|---|---|---|
| `/danh-muc.html` | 11.631 | khuôn rỗng |
| `/danh-muc` (không slash) | 11.631 | **phục vụ chính `danh-muc.html`** (Pages fallback `.html`, không 301) |
| `/danh-muc/` | 58.363 | 48 thẻ SP, canonical đúng |

Nghĩa là Google được sitemap mời index một trang rỗng, và `/danh-muc` (không
slash) trả 200 với nội dung khuôn rỗng thay vì 301 về `/danh-muc/`.

**Cách sửa (chọn 1, cân nhắc kỹ):**

- **Ưu tiên:** chuyển hướng `/danh-muc.html` → `/danh-muc/` và
  `/san-pham.html` → `/danh-muc/` (hoặc trang chủ) ở tầng Cloudflare Redirect
  Rule. Cần anh quyết vì dùng Cloudflare.
- Nếu chưa làm được redirect: thêm `<meta name="robots" content="noindex,
  follow">` + canonical trỏ về URL sạch vào **`src/danh-muc.html` và
  `src/san-pham.html`** (2 file khuôn), và **bỏ `danh-muc.html` khỏi
  `STATIC_PAGES`** trong `build.mjs` (dòng 86).
- Lưu ý `check.mjs` đang **có** assertion đòi 2 file khuôn này **không** có
  canonical tĩnh — sửa theo hướng canonical thì phải sửa cả assertion đó.

### ✅ ĐÃ SỬA — P1-2. Ảnh bìa quá nặng (109 KB/ảnh, gấp ~4,5 lần everon)

Đo thật:

| Chỉ số | dreamland | everon (cùng loại site) |
|---|---|---|
| Ảnh bìa trung bình | **109 KB** | ~24 KB |
| Tổng ảnh bìa (490 file) | **52,2 MB** | — |
| Tổng toàn bộ ảnh | 130 MB (1.246 file) | 46 MB (1.907 file) |
| Payload trang danh mục | **3,8 MB** (3,4 MB là ảnh) | ~1,2 MB |

`images.mjs` resize max 1200px, q70 — hợp lý cho ảnh gallery, nhưng **quá
nặng cho ảnh bìa** (thẻ sản phẩm chỉ hiện 600×600, `loading="lazy"` đã bật).

**Cách sửa:** sinh thêm biến thể `cover-thumb.webp` 600px q68 cho `role ===
"cover"`, dùng ở `cardHTML`; giữ ảnh 1200px cho trang chi tiết. Đo lại payload
trang danh mục trước/sau — mục tiêu < 1,5 MB.

**Chưa làm:** xem xét `srcset` cho ảnh bìa nếu vẫn nặng.

---

## P2 — Vệ sinh và tài liệu

### ✅ ĐÃ SỬA — P2-1. `CHANGELOG.md` thiếu mục #27

`#27` (KHẨN: khôi phục 1.246 ảnh + gate chặn tái diễn) — **sự cố nghiêm trọng
nhất của dự án lại không có trong CHANGELOG**. Đã grep: **0 lần** xuất hiện
`#27`. Cần bổ sung mục `### #27` với root cause (xoá `docs/` khi test) + bài
học.

### P2-2. 9 branch remote còn sống

`git branch -r` → 9 nhánh (everon 14). Squash-merge không tạo ancestor nên
`git branch --merged` không nhận ra; phải dọn theo `gh pr list --state merged`.

Danh sách hiện tại: `codex/cachebust-template-sitemap`, `codex/docs`,
`codex/hotfix-restore-images`, `codex/prerender-deterministic`,
`codex/prerender-phase1`, `codex/spa-phase2`, `codex/src-docs-split`,
`sync/catalog`, `main`.

### P2-3. Ba mục "Còn nợ" trong `AGENTS.md` §12 vẫn nguyên

Vẫn đúng như ghi, chưa ai làm:

1. **Redirect 301 thật** từ URL cũ `?sku=`/`?cat=` — hiện chỉ có
   `replaceState` phía client. Cần Cloudflare Redirect Rule.
2. **Analytics** — chưa có. Không đo được traffic, không đo được lượt bấm
   Zalo (CTA chính của site).
3. **Trang chính sách tải `app.js` 21 KB gzip** — `loadShell()` đã bỏ được
   `catalog.json` (payload chính sách còn 157 KB, tốt), nhưng vẫn tải toàn bộ
   `app.js` dù chỉ cần render header/footer.

### P2-4. Số liệu trong README cần cập nhật sau khi sửa

`check.mjs` (dòng 1425-1452) tự kiểm số dòng của `app.js`, `router.js`,
`check.mjs`, `build.mjs`, `prerender.mjs` và số SP/biến thể/danh mục trong
README. Sửa bất kỳ file nào trong danh sách → **phải cập nhật README** hoặc
gate sẽ đỏ.

---

## Đã kiểm tra và KHÔNG có vấn đề (đừng làm lại)

Ghi lại để session sau không mất thời gian nghi ngờ:

| Nghi ngờ | Kết quả đo |
|---|---|
| Build làm mất ảnh crawl | **Không** — build giữ 1.246 ảnh, checksum khớp. `PRESERVE` trong `build.mjs` hoạt động đúng |
| Prerender không deterministic | **Không** — chạy 2 lần, `git status` sạch (`priceValidUntil` đã sửa ở #24) |
| JSON-LD bị nhân đôi sau hydrate | **Không** — trang SP có đúng 1 `Product`, 1 `BreadcrumbList` |
| Rò rỉ listener khi điều hướng SPA | **Không** — 5 vòng nav, 1 listener/nút |
| SPA có reload không | **Không** — marker `window.__m` sống sót |
| `?v=` lệch giữa các trang | **Không** — content hash tự động, mọi trang cùng hash |
| `robots.txt` chặn `/assets/` | **Không** — live đã đúng (Cloudflare hết override) |
| Sitemap lệch `docs/` | **Không** — 655 URL khớp |
| Sync-state vs catalog lệch | **Không** — 517 `product_modified` là do merge `chan-long-chon-02` vào `chan-long-chon` (`merged_products`), có chủ ý |
| Thiếu tính năng so với everon | **Không** — 11/11 mục everon port từ dreamland đã xong; dreamland có thêm router SPA + prefetch + content hash |

---

## Đã xong ở PR #28 (01/12/2026)

| Mục | Sửa gì | Test ngược |
|---|---|---|
| P0-1 | 8 path → `DATA_DIR = resolve(ROOT,'src','data')` | đổi về `'data'` → FAIL |
| P0-2 | prune dùng `DOCS_ROOT` | gate kiểm cả `resolve` + `startsWith` |
| P0-3 | `sync.yml` thêm step `check.mjs` | gate kiểm `run: node scripts/check.mjs` |
| P1-1 | `noindex, follow` 2 file khuôn + bỏ khỏi sitemap (655→654) | — |
| P1-2 | `scripts/thumbs.mjs` 490 ảnh 600px: 52,2→15,4 MB (-70%) | xoá 1 thumb → FAIL |
| P2-1 | CHANGELOG có `#27` | — |
| P2 (phụ) | gitignore file tạm sync | tạo file → `git status` sạch |

Đo lại sau khi sửa: `scrape-full.mjs` ghi `src/data/`, **"0/517 SP thay đổi,
dùng lại 517"** (trước: 517/517 cào lại), không tạo `data/` ở gốc.

---

## Còn lại (chưa làm)

### [ ] P2-2. Dọn 9 branch remote

`codex/cachebust-template-sitemap`, `codex/docs`, `codex/hotfix-restore-images`,
`codex/prerender-deterministic`, `codex/prerender-phase1`, `codex/spa-phase2`,
`codex/src-docs-split`, `sync/catalog`, `main`.

Dọn theo `gh pr list --state merged`, KHÔNG dùng `git branch --merged`
(squash-merge không tạo ancestor). Giữ `sync/catalog` (workflow dùng lại).

### [ ] P2-3. Ba nợ trong AGENTS §12

1. **Analytics** — chưa có. Không đo được traffic + lượt bấm Zalo (CTA chính).
2. **Tách `app.js` cho trang chính sách** — vẫn tải 20 KB gzip dù chỉ cần
   `site.json` + `categories.json`.
3. ~~Redirect 301~~ → **anh đã chốt không cần** (noindex + canonical động đủ).

### ✅ ĐÃ VERIFY — P2-4. Sync end-to-end trên CI

**Kết quả 01/12/2026** — chạy `workflow_dispatch` 3 lần, phát hiện thêm **2 bug
mà gate không bắt được**:

| Lần | Kết quả | Bug phát hiện |
|---|---|---|
| 1 | FAIL | `validate.mjs` kiểm ảnh qua `ROOT` thay `DOCS_ROOT` → báo 1.246 ảnh "không tồn tại" → chặn mọi sync (sửa ở PR #29) |
| 2 | FAIL | `fetch failed` giữa lúc cào: RETRIES=3 + 750ms backoff không đủ cho lỗi mạng runner (sửa ở PR #30) |
| 3 | ✅ **SUCCESS** | — |

Bằng chứng lần 3:
- Ghi `src/data/products.json` + `sync-state.json` (**không** tạo `data/` ở gốc)
- **"0/517 SP thay đổi, dùng lại 517"** — incremental hoạt động
- "TẤT CẢ KIỂM TRA ĐẠT" trong step Verification gate
- PR #31 tạo sạch: 5 file, chỉ `synced_at` + `lastmod` + categories (đã đóng vì
  không có thay đổi thật)

**Bài học quan trọng nhất:** gate 733 assertion xanh suốt 2 lần sync hỏng.
Assertion kiểm **chuỗi** (`includes('data/')`) không đủ — phải **chạy thật**
script và kiểm output. Đó là lý do bước "chạy CI thật sau merge" tồn tại.
