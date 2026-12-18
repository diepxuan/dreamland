# CHANGELOG

Ghi lại thay đổi lớn. Định dạng: `Ngày — PR — Việc`. Chi tiết kỹ thuật xem
`README.md`, quy tắc làm việc xem `AGENTS.md`.

---

## 01/12/2026

### #44 — Quy tắc ngôn ngữ: LUÔN TIẾNG VIỆT (vào tài liệu + gate)

Anh yêu cầu "cập nhật tài liệu dự án để luôn sử dụng tiếng Việt". Nguyên nhân:
em đã **3 lượt trả lời bằng tiếng Anh** dù anh yêu cầu rõ.

**Đã thêm quy tắc vào 2 tài liệu:**

| File | Chỗ | Nội dung |
|---|---|---|
| `AGENTS.md` | **§0a** (đầu file, trước §0) | Bảng "Chỗ nào dùng tiếng Việt" + danh sách ĐƯỢC PHÉP giữ tiếng Anh + quy tắc viết |
| `README.md` | ngay sau URL chính | Tóm tắt quy tắc + trỏ về AGENTS §0a |

**Được phép giữ tiếng Anh** (không phải dịch): tên lệnh/file/API (`git`,
`pushState`, `aria-current`), thuật ngữ không có tương đương ngắn (`SPA`,
`prerender`, `gzip`, `CLS`), thương hiệu (`DreamLand`, `Everon`), fragment
trong code block.

**Gate (+5 assertion, 775 → 782):**

- README nêu quy tắc LUÔN TIẾNG VIỆT
- AGENTS có mục `## 0a. Ngôn ngữ` + nói rõ LUÔN TIẾNG VIỆT
- README/AGENTS/CHANGELOG là tiếng Việt: **≥60% dòng có dấu**
  (đo hiện tại: README 81%, AGENTS 74%, CHANGELOG 90%)

**Test ngược 3 hướng:** thay "tiếng Việt"→"English" trong README → FAIL ·
xoá §0a khỏi AGENTS → FAIL · CHANGELOG viết tiếng Anh → FAIL *"0.0% (0/2)"*.

**Đáng chú ý:** gate **không thể** kiểm "đã trả lời người dùng bằng tiếng
Việt chưa" — văn bản đó không nằm trong repo. Gate chỉ chặn được 2 thứ chắc
chắn: tài liệu phải GHI RÕ quy tắc, và tài liệu phải THỰC SỰ là tiếng Việt.


### #43 — Kiểm lại 5 bug SPA + sửa 3 bug mới (a11y)

Anh yêu cầu kiểm lại 5 bug SPA đã sửa ở PR #22, và sửa bug a11y.

## 5 bug cũ: VẪN được sửa đúng

Đo bằng Chromium thật (không đọc code):

| Bug | Đo được | Kết luận |
|---|---|---|
| Rò rỉ listener | 5 lần nav → listener click = **1** (trước là 6) | ✅ |
| JSON-LD tích luỹ | 6 lần nav → **3 thẻ**, 1 Product | ✅ |
| JSON-LD trùng lần đầu | 3 thẻ, 1 Product, 1 Breadcrumb | ✅ |
| Hero dính | sang `/san-pham/tp-12/`: **không hero**, h1 = "TP 12" | ✅ |
| Drawer không đóng | sau nav: header `nav-open` = false, overflow = visible | ✅ |
| SPA không reload | marker `window.__m` = **KEEP** | ✅ |

## 3 bug MỚI phát hiện

### 1. Router chạy trên trang KHÔNG có `app.js` (policy → nội dung)

`shell.js` cho 9 trang policy mới tách ở PR #40. Router vẫn chặn click +
swap `<main>` nhưng **không có listener nào**:

```
vào /danh-muc/bo-suu-tap/ từ trang policy:
  path đổi đúng, 24 thẻ hiện ra (HTML prerender)
  DreamLandUI = undefined
  gõ tìm kiếm 24 → 24 thẻ (KHÔNG lọc)
  cuộn 5 lần → vẫn 24 thẻ (KHÔNG load thêm)
  aria-current = null
  0 JS error
```

Trang "sống" nhưng **chết toàn bộ tính năng**, và **không có lỗi nào báo**.

Sửa: `if (!window.DreamLandUI) return;` đầu `start()` → trình duyệt điều
hướng thật (MPA). Trang đích tự nạp `app.js` của nó.

### 2. Lightbox: focus kẹt ngoài + không trả lại

```
mở lightbox → Tab 6 lần → skip-link, brand, input, nav
                          (KHÔNG phần tử nào trong dialog)
Esc → focus về BODY
```

Sửa: `tabindex="-1"` + `lb.focus()` khi mở · `lbFocusables()` trap
Tab/Shift+Tab (Tab cuối → đầu, Shift+Tab đầu → cuối) · `lbReturnFocus`
trả focus về nút mở.

Đo sau khi sửa: Tab **8 lần** đều trong lightbox · Esc → focus về
`BUTTON.main-btn`.

### 3. Nút biến thể không có `aria-pressed`

`<button class="opt active">160 x 200</button>` — screen reader đọc
"160 x 200" mà **không biết đang chọn**. Sửa: `aria-pressed="true/false"`
cho cả `data-size` và `data-other` (cả HTML prerender: 1 true + 2 false).

## Đính chính về phạm vi test

Lúc đầu nghi **Tab-nhảy-về-đầu-sau-Back** là lỗi router. Em chạy **baseline
MPA** (`__DL_NO_ROUTER__ = true`):

```
MPA: scroll 1151 → Back 1169 → Tab → 0     ← GIỐNG HỆT có router
```

Đó là **hành vi trình duyệt**, không phải lỗi router. Đã đo trước khi kết luận.

## Gate (+9 assertion, 768 → 775)

router chỉ start khi có DreamLandUI · lightbox tabindex · focus vào dialog ·
lưu nút mở · trả focus · `lbFocusables()` · focus trap 2 chiều · aria-pressed
2 nguồn · HTML prerender có aria-pressed.

**Test ngược 3 hướng:** bỏ guard router → FAIL · bỏ focus trap → FAIL ·
bỏ aria-pressed → FAIL.

**Chromium:** policy→danh mục giờ nạp `app.js` (lọc "chăn" → 38 kết quả,
aria-current="page") · SPA trên trang nội dung vẫn KHÔNG reload
(marker KEEP) · lightbox trap + trả focus · aria-pressed hoạt động.


### #42 — Ảnh chữ nhật không bị cắt + lưu kích thước ảnh

Anh báo: "ảnh catalog là chữ nhật, hình vuông hiện tại làm mất ảnh 2 đầu".

**Đo 1.246 ảnh gốc:**
- 1.082 vuông (86,8%) — không bị cắt
- **96 ngang** (7,7%) — `cover` cắt **33–39%** mỗi bên
- **68 dọc** (5,5%) — cắt **33%** trên+dưới

Nếu ảnh chụp cả bộ chăn ga, phần bị cắt có thể là **chính sản phẩm**.

**Sửa 2 lớp:**

1. **`object-fit: contain`** cho `.card img` + `.gallery .main-img` — giữ 100%
   ảnh. Khung **vẫn vuông cố định** để lưới đều (đã thử khung co theo tỉ lệ
   thật: lưới **so le**, thẻ ảnh dọc 369px cạnh thẻ vuông 277px → xấu hơn).
2. **Nền mờ** (`::before` với `blur(16px)`, `opacity .35`) lấp 2 dải trống.
   Dùng biến thể `-600`/`-800` chứ không tải thêm ảnh gốc.

**Lưu kích thước ảnh (việc 2 anh yêu cầu):**

`products.json` có `media[].width/height = null` nhưng **`image-manifest.json`
CÓ** (images.mjs chạy `ffprobe`). `build.mjs` join 2 nguồn → `catalog.json`
giờ có `cover.{w,h,ratio,wide,tall}` cho **490/516 SP**.

Dùng được cho: chọn layout (ảnh ngang rộng → 2 cột), chặn layout shift, thống
kê ảnh lệch chuẩn.

**3 bug đã gặp (ghi vào AGENTS §11):**

1. **`url()` trong CSS KHÔNG resolve theo `<base href="/">`** — nó resolve
   theo `/assets/css/` → `/assets/css/assets/img/...` **404**. Đo thật:
   `beforeBg = "http://.../assets/css/assets/img/products/..."`. Phải dùng
   đường dẫn tuyệt đối `/assets/...` (hàm `absAssetUrl`).
2. **Khai `aspect-ratio` ở 2 nơi** (`.card > a` và `.card-media`) → cái sau
   ghi đè, khung luôn `1/1` dù `--ratio: 0.75`.
3. **`clamp(var(--x))` trong CSS** — Chrome không tính được, trả giá trị mặc
   định. Phải clamp trong JS rồi ghi biến.

**Gate (+15 assertion, 753 → 768):** `contain` ở cả 2 chỗ, khung thẻ vẫn
vuông, có nền mờ ở 2 chỗ, `absAssetUrl` trả đường dẫn tuyệt đối, catalog có
w/h cho ≥95% ảnh, có cờ wide/tall, ratio trong 0.5–2.0, build join manifest.

**Test ngược:** quay lại `cover` → FAIL · bỏ join manifest → FAIL
("catalog có w/h: 0/516").

**Việc 3 — `thumbs.mjs` vào `sync.yml`:**

Anh chỉ ra em diễn đạt sai: `thumbs.mjs` **THÊM** biến thể, không bớt —
càng nhiều càng tốt. Vấn đề thật là sync **không tự sinh** biến thể.

`sync.yml` nay chạy 3 bước theo thứ tự bắt buộc:

```
images.mjs (tải + WebP) → thumbs.mjs (cắt -600/-800/-88) → check.mjs (gate)
```

Sai thứ tự thì `thumbs` chạy trên danh sách ảnh cũ, ảnh mới vẫn thiếu biến
thể. Assertion kiểm cả **thứ tự**, không chỉ sự tồn tại.

**Việc 4 — KHÔNG làm (anh đúng):**

Ảnh đã là WebP (4.228 file, 0 file khác). 72 ảnh >200 KB vì nội dung phức
tạp, q70 không nén thêm được mà không mất chất lượng. **Và trang không tải
ảnh đó** — nó tải `-600` (31 KB). Ảnh gốc chỉ tải khi bấm xem lớn. Cảnh báo
ảnh nặng là không cần thiết.

**Chromium:** ảnh dọc 600×834 hiển thị đầy đủ trong khung 277×277 với nền mờ
2 bên · lưới đều · 0 request 404 · 0 JS error.


### #41 — Accessibility + typography, học từ diepxuan.com

Anh yêu cầu review `diepxuan.com` và áp style. Em đọc site công ty mẹ
(450 dòng CSS, BEM prefix `dx-`) rồi chọn 3 cải tiến **thật sự có giá trị**:

**1. Skip link** — `<a class="skip-link" href="#main">` là phần tử ĐẦU TIÊN
trong `<body>`. Người dùng bàn phím không phải Tab qua ~20 link menu mỗi
trang. Kèm `id="main"` cho `<main>` (trước đây không có id).

**2. `aria-current="page"`** — trước đây menu chỉ đổi **màu CSS**, chỉ người
nhìn thấy mới biết đang ở đâu. Nay screen reader đọc được "trang hiện tại".

**3. `clamp()` cho 4 heading** — thay 4 media query override bằng 4 rule co
giãn liên tục. Đo Chromium: 320px → 25px · 720px → 34,6px · 900px+ → 38px.

**4. `-webkit-text-size-adjust: 100%`** — iOS không phóng chữ khi xoay ngang.

**Bẫy đã tránh:** skip link **phải** dùng `left: -9999px`, KHÔNG dùng
`display:none` / `visibility:hidden` — hai thuộc tính đó làm phần tử không
focus được, skip link thành vô dụng. Đã có assertion kiểm đúng điều này.

**Không học từ diepxuan:**
- Trang chủ họ dùng `<div data-featured-grid>` RỖNG (không prerender →
  Google thấy 0 sản phẩm). Dreamland đã sửa ở #39.
- Chỉ 1 kích thước ảnh. Dreamland có 3 (#36).

**Gate (+28 assertion, 725 → 753):** 10 file HTML có skip link ngay đầu
`<body>`, `<main id="main">`, CSS dùng `left:-9999px` không `display:none`,
`:focus` hiện ra, `setNavActive` set `aria-current` ở cả 2 file, có
`-webkit-text-size-adjust`, 4 heading dùng `clamp()`, không còn override
`font-size` trong media query.

**Test ngược 3 hướng:** bỏ skip link → FAIL · bỏ `aria-current` → FAIL ·
bỏ `clamp()` → FAIL.

**Chromium:** Tab đầu → skip link focus · Enter → `#main` ·
`aria-current` đổi đúng khi sang trang danh mục · 0 JS error.


### #42 — Tách `shell.js` cho 9 trang policy (payload 184 → 119 KB)

9 trang `data-page="policy"` có HTML tĩnh đầy đủ, chỉ cần JS render menu
header + footer động + nút Zalo nổi. Trước đây chúng tải toàn bộ `app.js`
88,5 KB chỉ để làm việc đó.

| | Trước | Sau |
|---|---|---|
| JS trang policy | 88,5 KB (`app.js` + `router.js`) | **35 KB** (`shell.js` + `router.js`) |
| Payload trang policy | **184 KB** | **119 KB (−35%)** |

`shell.js` (22,4 KB) chứa đúng 14 hàm shell cần, không hơn. `app.js` vẫn giữ
các hàm đó vì trang chủ/danh mục/chi tiết cần — **trùng lặp có chủ ý**, vì dự
án không có bundler/ESM import.

**Bẫy thật đã gặp:** `bindSite()` gọi `locationsHTML()` — thiếu hàm này thì
`bindSite` throw → **menu KHÔNG render** (0 `.nav-group`) nhưng **KHÔNG có JS
error** vì `boot()` có `.catch` nuốt lỗi. Chỉ phát hiện khi đếm DOM bằng
Chromium. Đây là lý do assertion phải kiểm **từng hàm shell có mặt**, không
chỉ kiểm file tồn tại.

**Router an toàn:** `router.js` gọi `DreamLandUI.reboot()` với guard
`if (ui && ui.reboot)`. Trang policy không có `DreamLandUI` → SPA nav fallback
về tải trang, đúng vì policy là HTML tĩnh.

**Đo bằng Chromium:** policy/showroom/404 đều `nav=6`, `loc=2`, `fab` có,
`DreamLandShell=object`, JS 35 KB, 0 error.

**Gate (+20 assertion, 705 → 725):** mỗi trang nạp **đúng một** trong
`app.js`/`shell.js`; 9 trang policy dùng `shell.js`; `shell.js` có đủ 14 hàm;
không chứa code sản phẩm; không tải `catalog.json` (kiểm code, bỏ comment);
`build.mjs` có contentHash cho `shell.js`.

**Test ngược:** xoá `locationsHTML` khỏi `shell.js` → FAIL *"shell.js: có
function locationsHTML()"*.


### #41 — Xoá câu "hết hàng vẫn hiển thị" ở trang Tất cả + sửa "24 mẫu" thành 516

Anh yêu cầu xoá câu "Sản phẩm hết hàng vẫn hiển thị kèm nhãn "Hết hàng"." —
lượt trước mới xoá ở `updateCount` và `pageLead` của trang danh mục, **còn sót
ở trang "Tất cả sản phẩm"** (`prerender.mjs` → `buildAllProductsPage`).

**Bug thật phát hiện kèm:** trang `/danh-muc/` ghi **"Đầy đủ 24 mẫu"** trong
khi catalog có **516 sản phẩm**.

Nguyên nhân: dùng `cards.length` — đó là mảng thẻ **đã render** (load bất tận
chỉ render 24 thẻ/lần), không phải tổng sản phẩm. Đúng loại lỗi "đếm cái đang
hiện thay vì đếm cái đang có".

Đã sửa: `totalProducts = products.length` dùng cho dòng đếm, `page-lead`, và
`meta description`.

| | Trước | Sau |
|---|---|---|
| Dòng đếm | `24 / 24 sản phẩm` | **`24 / 516 sản phẩm`** |
| page-lead | "Đầy đủ 24 mẫu... Sản phẩm hết hàng vẫn hiển thị..." | **"Đầy đủ 516 mẫu, giá niêm yết theo hãng."** |
| meta description | 175 ký tự (bị cắt) | **126 ký tự** (vừa khung) |

**Gate (+4 assertion, 701 → 705):** dòng đếm dùng TỔNG (không phải số thẻ),
description ghi đúng 516 (không phải 24), description ≤160 ký tự, page-lead
không còn câu "hết hàng vẫn hiển thị".

**Test ngược:** đổi về `cards.length` → FAIL *"24 / 24 sản phẩm"*.


### #40 — Dòng đếm gọn + ngừng JS ghi đè meta description

**1. Dòng đếm rút gọn** (anh yêu cầu): `"Hiển thị 48 / 326 sản phẩm — sản phẩm
hết hàng vẫn hiển thị kèm nhãn "Hết hàng"."` → **`"48 / 326 sản phẩm"`**.

Sửa 3 chỗ: `updateCount()` trong `app.js` (client), 2 chỗ trong
`prerender.mjs` (trang danh mục + trang tất cả). Bỏ "Hiển thị" ở đầu và 2 câu
giải thích — nhãn "Hết hàng" đã có trên từng thẻ, hướng dẫn cuộn/lọc đã có ở UI.

`pageLead` cũng rút gọn theo (bỏ câu "Sản phẩm hết hàng vẫn hiển thị...").

**2. BUG THẬT: JS ghi đè meta description của prerender**

Đo trên production trước khi sửa:

| | Nội dung | Độ dài |
|---|---|---|
| HTML tĩnh (prerender viết) | "Bộ sưu tập chính hãng DreamLand — 326 mẫu, giá niêm yết theo hãng. Nhắn Zalo đặt hàng tại showroom Đồng Hới, Quảng Bình." | **120** ký tự |
| Sau khi JS chạy | `pageLead` (bản dài) | **202** ký tự |

Google hiển thị snippet ~155–160 ký tự (mobile ~120) → bản 202 bị **cắt giữa
câu**, mất phần CTA + địa chỉ. Bản tĩnh 120 ký tự viết cho SEO tốt hơn nhưng
bị JS phá ngay khi trang tải xong.

**Sửa:** `setCategoryMeta()` kiểm `hasStaticDesc` — nếu trang đã có meta
description tĩnh thì **giữ nguyên**, chỉ tạo mới khi thật sự thiếu (trang tìm
kiếm `?q=` không được prerender). Áp cho cả `og:description` và
`twitter:description`.

**Đo lại sau sửa:** `/danh-muc/bo-suu-tap/` = 120 ký tự (giữ bản tĩnh) ·
`/danh-muc/dem/` = 112 ký tự · JS không ghi đè · 0 error.

**Gate (+3 assertion, 698 → 701):** HTML tĩnh danh mục có description viết
riêng ≤160 ký tự, có guard `hasStaticDesc`, og/twitter cũng được bảo vệ.

**Test ngược:** bỏ guard → FAIL "meta description: app.js có guard KHÔNG ghi
đè bản tĩnh".

**Ghi chú:** `/danh-muc/` (Tất cả sản phẩm) có description **175 ký tự** —
hơi dài so với khuyến nghị. Đây là bản tĩnh hiện có, chưa sửa vì cần anh
quyết nội dung.


### #39 — Trang chủ: 8 SP ưu tiên + load bất tận + prerender

Anh hỏi: "vì sao đã có load vô tận nhưng vào trang chủ không thấy?" — **đúng,
em chỉ làm cho trang danh mục**, trang chủ cố định 8 SP rồi hết.

**3 thiếu sót đã sửa:**

| | Trước | Sau |
|---|---|---|
| 8 SP tiêu biểu | 8 SP đầu **A–Z**, mọi khách y hệt, 508 SP không bao giờ hiện | **Thứ tự ưu tiên** (cùng seed trang danh mục) |
| Cuộn trang chủ | 8 SP rồi hết | nạp thêm **24/lần** tới 516 |
| HTML tĩnh | `#featured-grid` **RỖNG** → Google thấy 0 SP | **8 thẻ + 8 link** tới `/san-pham/` |

`mountInfinite()` tách thành hàm dùng chung cho trang chủ + trang danh mục.

`prerender.mjs` thêm `buildHomePage()` → **646 trang** (trước 645). Đây là
lỗ hổng SEO có từ trước: trang chủ là trang quan trọng nhất nhưng HTML tĩnh
không có sản phẩm nào.

**Đo được:** khách mới 8 thẻ (không trùng) → cuộn 248 thẻ → khách quay lại
thấy thứ tự riêng · 0 JS error · 646 trang hash giống hệt qua 2 lần build.

**Gate (+5 assertion, 690 → 695):** trang chủ có sentinel + nút, HTML tĩnh có
8 thẻ, 8 thẻ là link thật tới `/san-pham/`, không trùng, có `buildHomePage()`,
`initHome` dùng `applyPersonalOrder` (không còn A–Z cứng), dùng chung
`mountInfinite`.

Sửa test cũ "nổi bật đầu là AMAII – 01" → kiểm 8 thẻ không trùng + có giá
(thay đổi hành vi có chủ ý: không còn SP đầu cố định).

**Test ngược:** bỏ `buildHomePage()` khỏi prerender → FAIL.


### #38 — "Sản phẩm liên quan" theo everon + sửa bug layout

Anh yêu cầu đối chiếu với related products của everon.

**Bug đã tìm ra (đo trên dreamland):** section related nằm TRONG
`#product-detail`, mà `.detail` là `display:grid` 2 cột ở desktop → section
thành grid item thứ 3, rơi cột 1 hàng 2, **chỉ rộng 478px / 1400px (34%)**,
cột 2 trống trơn. `.gallery` là `position: sticky` nên còn đè lên card khi
cuộn. Everon đã gặp đúng 2 lỗi này và ghi lại trong comment code của họ —
dreamland mắc y hệt nhưng chưa ai phát hiện.

**Sửa theo cách everon:** tách `#related-mount` ra **ngoài** `.detail`
(`page-detail.html`). Kết quả: **1168px / 1400px (83%)**, không đè, không tràn.

**Cải tiến 3 tầng** (everon chỉ 2 tầng: cùng cat → cùng group):

| Tầng | Tiêu chí |
|---|---|
| 1 | Cùng danh mục **lá** |
| 2 | Cùng danh mục **gốc** (dreamland có cây cha–con, everon phẳng) |
| 3 | Cùng **tầm giá ±30%** — SP cùng tầm tiền dễ được cân nhắc hơn SP ngẫu nhiên khác nhóm |

Thêm header **"Xem tất cả →"** sang danh mục (everon cũng có) — khách không
ưng SP nào thì đi tiếp được. Sắp theo tên để deterministic.

**Bẫy đã gặp:** đổi id `related-wrap` → `related-mount` nhưng quên
`prerender.mjs` đang `replaceInner(html, "related-wrap", ...)` → 516 trang có
mount **rỗng**. Gate bắt được: *"related: có 4 sản phẩm — đếm được 0"*.

**Gate (+3 assertion, 687 → 690):** `#related-mount` phải NGOÀI
`#product-detail` (kiểm vị trí index), có section + tiêu đề + 4 thẻ, có link
"Xem tất cả", `relatedProducts` bù 3 tầng với ±30%, sắp theo tên.

**Test ngược:** đưa related vào trong `.detail` → FAIL *"chi tiết: có mục Sản
phẩm liên quan (ở #related-mount)"*.

**Chromium:** 1400px → 1168px (83%) · 375px → 343px (91%) · 4 thẻ · có
"Xem tất cả" · SPA nav đổi related đúng, marker `window.__m` còn (không
reload) · 0 JS error.

**Ghi chú:** `scrollWidth` trên mobile báo tràn (628 vs 375) nhưng đó là
**false positive** — drawer mobile `visibility:hidden` + `translateX(325px)`;
đo `window.scrollX` sau khi cuộn: **0**, không cuộn ngang được. Lỗi này có từ
trước, không liên quan PR này.


### #37 — Load bất tận (B+C) + cá nhân hoá "Phù hợp với bạn"

Anh yêu cầu cơ chế load bất tận như Facebook nhưng không tốn tài nguyên, và
dữ liệu tự đổi theo khách.

**Đo hiện trạng trước khi làm:** `/danh-muc/bo-suu-tap/` 326 SP render hết
→ **5.524 DOM node**, re-render **376 ms**, heap 10 MB. Ảnh đã lazy đúng
(28/329 tải khi không cuộn) — vấn đề là DOM, không phải ảnh.

**B — Infinite scroll:** render 24 thẻ/lần từ `catalog.json` đã có trong RAM
(**0 network request**). `IntersectionObserver` + `rootMargin 600px` để load
trước khi chạm đáy. Có nút "Xem thêm" làm fallback cho WebView cũ.

**C — `content-visibility: auto`:** thẻ ngoài viewport bỏ qua layout/paint.
Re-render 376 → **118 ms** (−69%). `contain-intrinsic-size: auto 340px` để
scrollbar không nhảy.

Kết quả: lần đầu **24 thẻ / 695 node** (từ 326 / 5.524), re-render 326 thẻ
**54 ms**.

**Cá nhân hoá:** seed 9 chữ số trong `localStorage`, xáo bằng FNV-1a
hash(seed+id). Progressive: lần đầu ghé **không xáo** (giữ thứ tự prerender,
không giật), lần sau mới thấy "gu riêng". Chỉ đổi thứ tự, **không ẩn SP nào**.

**Build vẫn deterministic:** `window.__PRERENDER__ = true` trong shim khiến
`ensureSeed()` trả null → thứ tự gốc. Kiểm chứng: chạy prerender 2 lần, hash
645 trang **giống hệt**.

**2 bug đã gặp và sửa:**

1. **Seed 12 chữ số** — công thức `(Date.now()%1e9)*1000` sinh số 12 chữ số
   trong khi regex chỉ nhận ≤10 → seed **tạo lại mỗi reload**, không khách
   nào được cá nhân hoá. Phát hiện bằng Chromium: reload 3 lần, seed đổi 3 lần.
   Nay seed 9 chữ số + regex `\d{1,12}`.
2. **DOM shim thiếu `insertAdjacentHTML`** — `renderPage` nối thẻ bằng hàm
   này; shim của cả `prerender.mjs` và `check.mjs` chưa có → prerender crash
   và test thấy "0 thẻ". Đã thêm cho cả 2.

**Gate (+13 assertion, 674 → 687):** sentinel + nút fallback, IntersectionObserver
+ rootMargin, PAGE_SIZE=24 + state tách biệt, reset khi đổi danh mục, CSS
content-visibility, seed null khi prerender, seed 9 số khớp regex, chỉ đổi thứ
tự không lọc, lần đầu không xáo, cờ `__PRERENDER__`, shim có
`insertAdjacentHTML`. Sửa 4 test cũ từ "render đủ 516 thẻ" → "24 thẻ + đếm
đúng tổng".

**Test ngược cả 2:** tắt `__PRERENDER__` → FAIL; đặt `PAGE_SIZE = 999` → 3
assertion FAIL.

**Chromium:** 24 thẻ lần đầu / 695 node · cuộn hết → 326 thẻ / 326 · re-render
54 ms · danh mục 19 SP không bị ảnh hưởng · cá nhân hoá: seed ổn định 3 lần
reload, thứ tự đổi sau lần đầu rồi ổn định · 0 JS error.


### #36 — Ảnh: 3 kích thước theo đúng chỗ hiển thị (trang chi tiết −68%)

Sau khi đo bằng Chromium thật, phát hiện 3 chỗ tải ảnh 1200px cho khung nhỏ
hơn nhiều:

| Chỗ hiển thị | Kích thước thật | Ảnh đang tải | Nay |
|---|---|---|---|
| Thẻ sản phẩm | 600×600 | 1200px | `-600` (đã có từ #28) |
| Ảnh chính trang chi tiết | **~640px** (mobile 586) | **1200px** | `-800` |
| Thumb gallery | **54–68px** | **1200px** | `-88` |

**Thumb gallery là lãng phí lớn nhất:** 9 ảnh × ~150 KB = **1,3 MB** chỉ để
hiện 9 ô 60×60. Nay 9 × ~1,5 KB (giảm 99%).

`scripts/thumbs.mjs` mở rộng sinh 3 biến thể (`-600`/`-800`/`-88`), tổng
**2.982 file**, 21 phút, cắt từ ảnh đã có (**không tải lại mạng**).

Ảnh gốc 1200px vẫn dùng cho lightbox qua `data-full`.

**Đo lại trang chi tiết:** **1.882 KB → 604 KB (−68%)**.

**Đã thử và PHẢI REVERT:** bỏ `catalog.json` khỏi trang chi tiết (dùng
`loadShell`) — tưởng tiết kiệm được 244 KB nhưng **mất khối "Sản phẩm cùng
danh mục"** (cần danh sách SP để lọc theo danh mục) → mất nội dung SEO ở cả
516 trang. Đã thử 3 cách (sleep 300ms, chờ đến khi có nội dung, tách
`relatedHTML`) đều không ổn: cách chờ làm prerender **17,5 phút** thay vì 30
giây. Kết luận: **giữ `loadData` cho trang chi tiết**, chỉ tối ưu ảnh.

**Gate:** sửa 4 assertion cho biến thể ảnh + đếm ảnh gốc (loại `-600/-800/-88`,
dùng đúng 3 hậu tố — regex `-\d+` khớp nhầm `img-2.webp`). 674 PASS.

**Test ngược:** trả ảnh chính về 1200px → 2 assertion FAIL đúng chỗ.

**Chromium:** ảnh chính 800px, thumb 88px, lightbox 1200px, SPA không reload,
0 JS error.


### #35 — Bỏ hoàn toàn URL cũ `?sku=` / `?cat=`

Anh chốt: link cũ không cần giữ, xoá triệt để.

**Trước:** `src/danhmuc.html` + `src/san-pham.html` được publish ra `docs/`,
phục vụ `?cat=` / `?sku=`, có `noindex` + `canonicalizeLegacyUrl()` đổi URL
phía client.

**Sau:**

| | Trước | Sau |
|---|---|---|
| 2 khuôn | `src/*.html`, publish | `src/templates/page-*.html`, **không publish** |
| Đọc query | `app.js` đọc `?sku=`/`?cat=` | **0** — chỉ `pathSegment()` |
| `canonicalizeLegacyUrl()` | có | **xoá** |
| URL cũ | 200 + noindex | **404** |
| Số file HTML publish | 12 | **10** |

**Hệ quả phải xử lý:** `prerender.mjs` đọc khuôn từ `src/templates/` (không
còn bản trong `docs/`) nên phải tự làm 2 việc `build.mjs` từng làm hộ:

1. `applyIncludes()` — chèn header/footer. **Thiếu bước này 645 trang mất
   header** — đã xảy ra thật, phát hiện bằng cách so sánh output trước/sau
   (644/644 khác → tìm ra).
2. `versionAssets()` — gắn `?v=<content-hash>`.

**Đối chiếu:** sau khi sửa đủ, **644/644 trang prerender giống hệt** bản cũ
(bỏ qua `?v=` và comment đã xoá có chủ ý).

**Gate:** +3 assertion chặn tái xuất hiện (`app.js` không đọc `sku`/`cat`,
`router.js` không còn `canonicalizeLegacyUrl`), sửa 11 chỗ test harness
`makeEnv` để dùng `pathname` thay vì `search: "?sku=..."`. 742 → 673 PASS
(số giảm vì bỏ 69 assertion kiểm 2 file khuôn không còn publish, và test
harness chuyển sang path-based).

**Chromium:** SPA nav không reload, h1 đúng, 19 thẻ danh mục, URL cũ trả
**404** cả 2, 0 JS error.


### #28–#30 — Sửa toàn bộ tồn đọng từ review MEMORY.md + 2 bug phát hiện khi chạy CI

**#28** — sửa 6 mục review: P0-1 (`scrape-full.mjs` 8 path `data/` → `src/data/`),
P0-2 (`images.mjs` prune dùng `DOCS_ROOT`), P0-3 (`sync.yml` thêm gate), P1-1
(`noindex` 2 file khuôn + bỏ khỏi sitemap), P1-2 (`scripts/thumbs.mjs`: 490 ảnh
bìa 600px, 52,2 → 15,4 MB, −70%), P2-1 (CHANGELOG #27).

**#29 KHẨN** — phát hiện khi chạy `workflow_dispatch` lần 1: `validate.mjs` kiểm
file ảnh qua `ROOT` thay `DOCS_ROOT` → báo **1.246 ảnh "không tồn tại"** →
**chặn mọi lần sync**. Gate cũ chỉ kiểm chuỗi `'data/'`, không kiểm đường dẫn
ảnh.

**#30** — phát hiện ở lần chạy thứ 2: `fetch failed` giữa lúc cào 517 SP.
`RETRIES=3` + backoff 750ms không đủ cho lỗi mạng chập chờn của runner GitHub.
Thêm `NET_RETRIES=6` + backoff luỹ thừa 2→32s, sửa bound vòng lặp (nếu chỉ
tăng hằng số mà không sửa `attempt <= RETRIES` thì không bao giờ đạt tới).

**Lần chạy thứ 3: SUCCESS.** Ghi đúng `src/data/`, "0/517 SP thay đổi, dùng lại
517" (incremental hoạt động), gate pass, PR #31 tạo sạch (5 file, chỉ timestamp
— đã đóng).

**Bài học:** gate 733 assertion xanh suốt 2 lần sync hỏng. Assertion kiểm
**chuỗi** không đủ — phải **chạy thật** script và kiểm output. Đó là lý do phải
chạy CI thật sau merge, không chỉ tin gate.

---

## 30/11/2026

### #27 — KHẨN: khôi phục 1.246 ảnh sản phẩm bị xoá
**Sự cố production:** PR #26 xoá toàn bộ 1.246 ảnh, live trả 404 mọi ảnh ~40
phút.

**Root cause:** khi test ngược assertion cache-bust, tôi chạy `rm -rf docs`.
Nhưng `docs/assets/img/products/` là **output duy nhất** của ảnh crawl —
không có bản trong `src/`, không sinh lại được từ build (chỉ `images.mjs`
tải từ nguồn, cần mạng + ~30 phút). `PRESERVE` trong `build.mjs` chỉ cứu được
khi `docs/` còn tồn tại lúc bắt đầu build.

**Sửa:** khôi phục 1.246/1.246 từ commit trước, verify manifest + `media.src`
khớp 100%. Thêm 2 assertion: đếm file thật trên đĩa, và mọi `media.src` phải
có file. Ghi cạm bẫy vào `AGENTS.md` §11.


### #26 — Cache-bust content hash + template include + sitemap phân tầng
Học từ PR #49 của everon (`TECHNICAL.md` §4.3, §9.2) sau khi đối chiếu 2 repo.

**1. Cache-bust content hash** — rủi ro thật. Pages + Cloudflare trả
`max-age=14400` (4 giờ); không version URL thì khách chạy JS/CSS cũ tới 4
giờ sau deploy. everon đã gặp đúng sự cố này.

- `build.mjs`: `contentHash()` sha1 10 ký tự từ nội dung file → `?v=<hash>`.
- Lịch sử: `?v=6` viết tay gây lệch (8 trang kẹt `?v=5`); PR #20 bỏ hẳn
  `?v=` — đúng một nửa. Nay hash tự động.
- `prerender.mjs` đọc template từ **`docs/`** (đã versioned) thay vì `src/`
  — nếu không, 645 trang thiếu `?v=`.

**2. Template include** — gộp header (1.603 B) + footer (1.501 B) từ 12 file
về `src/templates/layout.mjs`. 12 file chỉ còn `<!-- @include header -->`.
`check.mjs` chặn copy-paste lại.

**3. Sitemap phân tầng** — 1.0 chủ / 0.9 danh mục gốc / 0.8 nhánh con / 0.6
SP. `changefreq` SP đổi `weekly` → `monthly` (đúng nhịp sync 4 lần/năm).

**Bug thật phát hiện trong lúc làm:** nhiều link còn trỏ `danh-muc.html`
(file khuôn rỗng) thay vì `danh-muc/` — trong header nav, `index.html` (nút
"Xem tất cả" + JSON-LD `urlTemplate`), `san-pham.html` ("Quay lại danh mục"),
`FOOTER_404`. Đã sửa hết.

**Gate:** +20 assertion (cache-bust hash khớp sha1 thật + giống nhau giữa mọi
trang; template include + không copy-paste; sitemap 4 tầng priority).
699 → 719 PASS, 0 FAIL. Test ngược: bỏ `versionAssets()` → FAIL; copy-paste
`<header>` lại → FAIL.

**Đối chiếu output trước/sau refactor:** 6/6 trang template + 644/644 trang
prerender **giống hệt** (bỏ qua `?v=`) — refactor không làm đổi nội dung.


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
