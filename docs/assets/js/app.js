/* dreamlandvn.com — tầng dữ liệu + render giao diện.
   Plain JavaScript, không framework. Một điểm đọc dữ liệu duy nhất:
   toàn bộ trang đều lấy dữ liệu từ thư mục data/*.json; sau này
   chuyển sang DB chỉ cần thay hàm fetchJSON, không đổi cấu trúc site.
   Lưu ý: không có link nào trong giao diện trỏ ra ngoài site.
   Quy tắc giá: hiển thị GIÁ GỐC (compare_at_price); giá 0 hiện
   "Liên hệ", không hiện 0đ. Ảnh: ưu tiên ảnh tự lưu trong repo,
   lỗi thì fallback sang ảnh nguồn, cả 2 lỗi thì hiện ảnh placeholder.
   Không dùng ?v= chống cache: asset tự revalidate qua Cache-Control +
   ETag của CDN, nên cứ sửa file là máy khách nhận bản mới. */
(function () {
  "use strict";

  var ROOT = window.__ROOT__ || "./";
  var DATA_BASE = window.__DATA_BASE__ || "data/";

  /* ---------- tiện ích ---------- */
  function vnd(n) {
    return Number(n || 0).toLocaleString("vi-VN") + "đ";
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  function decodeEntities(s) {
    var t = document.createElement("textarea");
    t.innerHTML = String(s || "");
    return t.value;
  }
  /* Bỏ dấu tiếng Việt để tìm kiếm không phân biệt dấu. */
  function norm(s) {
    return String(s || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  }
  /* Mô tả nguồn đôi khi kèm phần rác sau nội dung chính (đánh giá,
     chính sách giao hàng, form tư vấn...). Chỉ giữ phần mô tả thật. */
  var DESC_CUT_MARKERS = [
    "Đánh giá (",
    "Chính sách giao hàng",
    "Nhận tư vấn sản phẩm",
    "Thông tin sản phẩm",
    "- Chất liệu vải:",
    "Thêm vào giỏ",
    "Mua ngay",
    "Tìm cửa hàng"
  ];
  function cleanDescription(text) {
    var d = decodeEntities(text || "").replace(/\s+/g, " ").trim();
    var cut = d.length;
    DESC_CUT_MARKERS.forEach(function (m) {
      var i = d.indexOf(m);
      if (i > 0 && i < cut) cut = i;
    });
    d = d.slice(0, cut).trim();
    if (d.length > 900) d = d.slice(0, 900).replace(/\s+\S*$/, "") + "…";
    return d;
  }

  /* Ảnh placeholder nội bộ (SVG data URI, không tải ngoài): dùng khi
     sản phẩm không có ảnh và khi cả ảnh tự lưu lẫn ảnh nguồn đều lỗi. */
  var PLACEHOLDER = "data:image/svg+xml;utf8," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">' +
    '<rect width="600" height="600" fill="#eef1f4"/>' +
    '<text x="300" y="285" font-family="system-ui,sans-serif" font-size="120" font-weight="700" fill="#10233a" text-anchor="middle">D</text>' +
    '<text x="300" y="345" font-family="system-ui,sans-serif" font-size="28" fill="#5b6572" text-anchor="middle">Chưa có ảnh</text>' +
    "</svg>"
  );

  /* ---------- tầng đọc dữ liệu (điểm duy nhất) ---------- */
  /* Trang chủ + danh mục chỉ cần BẢN NHẸ data/catalog.json (id, tên, giá,
     trạng thái, danh mục, ảnh bìa, số biến thể) — ~20 KB gzip thay vì tải
     trọn products.json ~93 KB gzip. Trang chi tiết tải thêm đúng 1 file
     data/product/<id>.json (~2 KB) cho sản phẩm đang xem.
     data/products.json (bản đầy đủ) vẫn là nguồn sự thật cho sync + build;
     giao diện không tải nó nữa. */
  var cache = null;
  function fetchJSON(rel) {
    return fetch(DATA_BASE + rel).then(function (r) {
      if (!r.ok) throw new Error("Không tải được " + rel + " (" + r.status + ")");
      return r.json();
    });
  }
  /* Trang chủ + danh mục + chi tiết cần catalog (danh sách SP).
     Trang chính sách KHÔNG cần catalog — chỉ cần site.json (hotline,
     địa chỉ) + categories.json (menu header). Trước đây policy vẫn gọi
     loadData() nên tải thừa 20 KB gzip cho ~4 KB nội dung; giờ tách
     loadShell() riêng. */
  function loadShell() {
    if (cache) return Promise.resolve(cache);
    return Promise.all([fetchJSON("site.json"), fetchJSON("categories.json")]).then(function (res) {
      var cats = res[1].categories || res[1];
      cache = { products: [], site: res[0], categories: cats };
      return cache;
    });
  }
  function loadData() {
    if (cache && cache.products.length) return Promise.resolve(cache);
    return Promise.all([
      fetchJSON("catalog.json"),
      fetchJSON("site.json"),
      fetchJSON("categories.json")
    ]).then(function (res) {
      var cats = res[2].categories || res[2];
      cache = { products: res[0], site: res[1], categories: cats };
      return cache;
    });
  }
  /* Tải bản ĐẦY ĐỦ của 1 sản phẩm (có mô tả, biến thể, toàn bộ ảnh) cho
     trang chi tiết. Truyền bản nhẹ từ catalog làm dự phòng: nếu file riêng
     lỗi thì vẫn dựng được trang với thông tin tối thiểu. */
  function loadProduct(id, light) {
    return fetchJSON("product/" + encodeURIComponent(id) + ".json")
      .catch(function () { return light; });
  }

  /* ---------- liên kết nội bộ + Zalo ---------- */
  /* Khóa sản phẩm trên URL là id (slug) vì 72 sản phẩm không có SKU
     chuẩn; trang chi tiết chấp nhận cả id, sku và slug. */
  function productKey(p) { return p.id || p.slug || p.sku || ""; }
  /* URL sản phẩm / danh mục dạng path (không query) để prerender được
     HTML tĩnh cho từng trang — xem scripts/prerender.mjs. Dấu "/" cuối là
     BẮT BUỘC: GitHub Pages chỉ phục vụ thư mục qua <dir>/index.html khi có
     dấu "/" (đã kiểm: /data/product → 301, /data/product/ → 404 vì thiếu
     index.html; nếu có index.html thì trả 200). Không có "/" thì Pages
     trả 301 rồi 404, deep link chết. */
  function productUrl(p) {
    return ROOT + "san-pham/" + encodeURIComponent(productKey(p)) + "/";
  }
  function categoryUrl(catId) {
    return ROOT + "danh-muc/" + encodeURIComponent(catId) + "/";
  }
  /* Đọc id từ path dạng /san-pham/<id>/ hoặc /danh-muc/<id>/.
     Trả "" nếu URL không khớp — đây là NGUỒN DUY NHẤT để biết đang xem gì
     (URL cũ ?sku=/?cat= đã bỏ hoàn toàn). */
  function pathSegment(prefix) {
    var m = String(window.location.pathname || "").match(
      new RegExp("/(?:" + prefix + ")/([^/]+)/?$")
    );
    return m ? decodeURIComponent(m[1]) : "";
  }
  function findProduct(products, key) {
    var k = String(key || "").toLowerCase();
    if (!k) return null;
    return products.find(function (x) {
      return String(x.id || "").toLowerCase() === k ||
        String(x.slug || "").toLowerCase() === k ||
        String(x.sku || "").toLowerCase() === k;
    }) || null;
  }
  function zaloUrl(phone, message) {
    var u = "https://zalo.me/" + String(phone).replace(/\s/g, "");
    if (message) u += "?text=" + encodeURIComponent(message);
    return u;
  }
  function variantLabel(v) {
    if (!v) return "";
    var parts = [];
    if (v.set_type) parts.push(v.set_type);
    if (v.size) parts.push(v.size);
    return parts.join(" ");
  }
  function zaloMessage(p, variant) {
    var code = p.sku || p.id;
    var msg = "Chào Điệp Xuân, em muốn hỏi về sản phẩm " + p.name + " (Mã: " + code + ")";
    var vl = variantLabel(variant);
    if (vl) msg += " — " + vl;
    return msg;
  }
  function zaloButtonsHTML(site, p, variant) {
    return (site.zalo || [])
      .map(function (z) {
        return (
          '<a class="btn btn-zalo" href="' +
          esc(zaloUrl(z.phone, p ? zaloMessage(p, variant) : "")) +
          '" target="_blank" rel="noopener">Nhắn Zalo ' +
          esc(z.phone) +
          "</a>"
        );
      })
      .join("\n");
  }
  function hotlinePhone(site) {
    var loc = (site.locations || [])[0];
    if (loc && loc.phone) return loc.phone;
    var z = (site.zalo || [])[1] || (site.zalo || [])[0];
    return z ? z.phone : "";
  }

  /* ---------- ảnh: tự lưu -> nguồn -> placeholder ---------- */
  /* Bản nhẹ (data/catalog.json) không có mảng media, chỉ có `cover` gọn;
     bản đầy đủ (data/product/<id>.json) có `media`. Đọc được cả hai. */
  function coverMedia(p) {
    if (p.cover) return p.cover;
    var m = (p.media || []).find(function (x) { return x.role === "cover"; }) || (p.media || [])[0];
    return m || null;
  }
  /* Đường dẫn ảnh hiển thị: ưu tiên ảnh tự lưu trong repo (m.src),
     chưa có thì dùng source_url. Không hardcode tên miền nguồn ở đây —
     source_url lấy từ dữ liệu, nên giao diện không chứa link ra ngoài. */
  function localSrc(m) { return m ? (m.src || m.source_url || "") : ""; }
  /* Ảnh bìa THU NHỎ cho thẻ sản phẩm. Ảnh gốc 1200px (109 KB trung bình) là
     lãng phí cho ô 600×600: thumbnail 600px q68 nhẹ hơn ~70% (52 MB → 15 MB
     cho 490 ảnh, đo bằng scripts/thumbs.mjs). Trang chi tiết VẪN dùng ảnh
     gốc 1200px cho lightbox, nên chỉ đổi ở đây.
     Nếu chưa có thumbnail (sync mới, chưa chạy thumbs.mjs) thì rơi về ảnh
     gốc — không vỡ ảnh. */
  function thumbSrc(m) {
    var s = localSrc(m);
    if (!s || !/\.webp$/.test(s)) return s;
    return s.replace(/\.webp$/, "-600.webp");
  }
  /* Biến thể ảnh theo kích thước hiển thị THẬT (đo bằng Chromium):
       ảnh chính gallery: hiện ~640px (mobile 586) → -800; 1200 chỉ cho lightbox
       thumb gallery    : hiện 54-68px             → -88 (2x retina)
     Thumb là phần lãng phí lớn nhất: 9 ảnh gốc ~150 KB = 1,3 MB chỉ để hiện
     9 ô 60×60. Tổng 3 biến thể: 133 MB → 1,8 MB cho thumbs (giảm 99%). */
  /* URL TUYỆT ĐỐI cho giá trị CSS `url()`.
     VÌ SAO: `background-image: url(assets/...)` khai trong style.css được
     trình duyệt resolve TƯƠNG ĐỐI với CSS file (/assets/css/) → thành
     /assets/css/assets/img/... (sai, 404). Đo thật: beforeBg =
     "http://.../assets/css/assets/img/products/...".
     `<img src>` thì resolve theo <base href="/"> nên KHÔNG bị.
     Hàm này ghép gốc site để url() luôn đúng bất kể CSS nằm đâu. */
  function absAssetUrl(rel) {
    var s = String(rel || "");
    if (!s) return "";
    if (/^(https?:)?\/\//.test(s) || s.charAt(0) === "/") return s;
    /* PHẢI bắt đầu bằng "/" — KHÔNG dùng ROOT ("./") vì `url()` trong CSS
       KHÔNG resolve theo <base href="/">, nó resolve theo vị trí file CSS
       (/assets/css/style.css) → ra /assets/css/assets/... (404). */
    return "/" + s.replace(/^\.?\//, "");
  }
  function sizedSrc(m, suffix) {
    var s = localSrc(m);
    if (!s || !/\.webp$/.test(s)) return s;
    return s.replace(/\.webp$/, suffix + ".webp");
  }
  function fallbackSrc(m) {
    var s = localSrc(m);
    return m && m.source_url && m.source_url !== s ? m.source_url : "";
  }
  /* Thẻ <img>: lỗi ảnh tự lưu -> đổi sang source_url 1 lần;
     lỗi cả source_url -> hiện ảnh placeholder nội bộ (không ẩn,
     không vỡ giao diện). Sản phẩm không có media thì hiện
     placeholder ngay từ đầu. */
  /* mode: undefined = ảnh gốc (lightbox, og:image)
            "card"    = -600 (thẻ sản phẩm)
            "main"    = -800 (ảnh chính trang chi tiết, hiện ~640px)
            "thumb"   = -88  (thumb gallery, hiện 54-68px) */
  function imgHTML(m, alt, extra, mode) {
    if (!m) {
      return '<img src="' + PLACEHOLDER + '" alt="' + esc(alt) + '"' + (extra || "") + ">";
    }
    var src = localSrc(m);
    if (mode === "card") src = thumbSrc(m);
    else if (mode === "main") src = sizedSrc(m, "-800");
    else if (mode === "thumb") src = sizedSrc(m, "-88");
    var fb = fallbackSrc(m);
    return '<img src="' + esc(src) + '"' +
      (fb ? ' data-fallback="' + esc(fb) + '"' : "") +
      ' alt="' + esc(alt) + '"' + (extra || "") + ">";
  }
  function onImgError(e) {
    var img = e && e.target ? e.target : null;
    if (!img || !img.getAttribute) return;
    var fb = img.getAttribute("data-fallback");
    if (fb && !(img.dataset && img.dataset.fbTried)) {
      if (img.dataset) img.dataset.fbTried = "1";
      img.src = fb;
      return;
    }
    /* Cả ảnh tự lưu lẫn ảnh nguồn đều lỗi (hoặc không có ảnh nguồn):
       hiện placeholder nội bộ, không đổi src nữa. */
    if (!(img.dataset && img.dataset.phTried)) {
      if (img.dataset) img.dataset.phTried = "1";
      img.removeAttribute("data-fallback");
      img.src = PLACEHOLDER;
    }
  }
  /* Gắn bắt lỗi ảnh (capture, vì sự kiện error không nổi bọt) cho mọi
     <img data-fallback> trong một khối vừa render xong. Gọi ngay sau
     mỗi lần gán innerHTML chứa ảnh — ảnh tải bất đồng bộ nên listener
     gắn kịp trước khi lỗi xảy ra. */
  function bindImageFallbacks(root) {
    if (!root || !root.querySelectorAll) return;
    var imgs = root.querySelectorAll("img[data-fallback]");
    for (var i = 0; i < imgs.length; i++) {
      imgs[i].addEventListener("error", onImgError, true);
    }
  }

  /* ---------- dữ liệu sản phẩm ---------- */
  function isOOS(p) {
    return p.status === "out_of_stock";
  }
  function defaultVariant(p) {
    var vs = p.variants || [];
    var d = vs.find(function (v) { return v.price && v.price.amount === (p.price && p.price.amount); });
    return d || vs[0] || null;
  }
  /* GIÁ HIỂN THỊ TRÊN SITE LÀ GIÁ GỐC (compare_at_price), không phải giá
     sau khuyến mãi. Dữ liệu DreamLand hiện không có sản phẩm sale
     (compare_at_price = price) nhưng vẫn giữ logic này cho tương lai. */
  function displayPriceAmount(v, fallbackAmount) {
    var sale = v && v.price ? v.price.amount : null;
    var orig = v && v.compare_at_price ? v.compare_at_price.amount : null;
    if (orig != null && sale != null && orig > sale) return orig;
    if (sale != null) return sale;
    return fallbackAmount != null ? fallbackAmount : 0;
  }
  function displayPriceOfProduct(p) {
    var sale = p && p.price ? p.price.amount : null;
    var orig = p && p.compare_at_price ? p.compare_at_price.amount : null;
    if (orig != null && sale != null && orig > sale) return orig;
    return sale != null ? sale : 0;
  }
  /* Giá 0 (hàng trưng bày, chưa nhập giá) hiện "Liên hệ", không hiện 0đ. */
  function priceText(amount) {
    return amount > 0 ? vnd(amount) : "Liên hệ";
  }

  /* ---------- cây danh mục ---------- */
  function categoryById(categories, id) {
    return (categories || []).find(function (c) { return c.id === id; }) || null;
  }
  function childCategories(categories, parentId) {
    return (categories || []).filter(function (c) { return c.parent_id === parentId; });
  }
  function subtreeIds(categories, rootId) {
    var out = [rootId];
    var queue = [rootId];
    while (queue.length) {
      var cur = queue.shift();
      childCategories(categories, cur).forEach(function (c) {
        out.push(c.id);
        queue.push(c.id);
      });
    }
    return out;
  }
  function productsInCategory(products, categories, catId) {
    var ids = subtreeIds(categories, catId);
    return products.filter(function (p) {
      return (p.category_ids || []).some(function (c) { return ids.indexOf(c) !== -1; });
    });
  }
  /* Danh mục lá sâu nhất của sản phẩm (để làm breadcrumb + liên quan). */
  function leafCategory(p, categories) {
    var best = null;
    var bestDepth = -1;
    (p.category_ids || []).forEach(function (id) {
      var c = categoryById(categories, id);
      if (!c) return;
      var d = 0;
      var cur = c;
      while (cur && cur.parent_id) { d++; cur = categoryById(categories, cur.parent_id); }
      if (d > bestDepth) { bestDepth = d; best = c; }
    });
    return best;
  }
  function rootCategoryOf(cat, categories) {
    var cur = cat;
    while (cur && cur.parent_id) {
      var par = categoryById(categories, cur.parent_id);
      if (!par) break;
      cur = par;
    }
    return cur;
  }

  /* ---------- trục biến thể (suy ra từ biến thể thật) ---------- */
  /* Trục lấy từ attributes.variation_axes, nhưng giá trị lấy từ các
     biến thể thật (không tin mù vào danh sách trục): có biến thể có
     size không nằm trong trục, có biến thể set_type null, và trục
     "Độ Dày" của dem-bong-my-dream chỉ có 1 giá trị thật (9 cm).
     set_type lưu dạng "<Tên trục> <giá trị>", ví dụ "Độ Dày 9 cm",
     "Bộ sản phẩm Ga chun", "Mã sản phẩm T1". */
  function otherValueOf(v, axisName) {
    var st = v.set_type;
    if (!st) return null;
    var prefix = axisName + " ";
    return st.indexOf(prefix) === 0 ? st.slice(prefix.length) : st;
  }
  function variantAxes(p) {
    var axes = (p.attributes && p.attributes.variation_axes) || [];
    var otherAxis = axes.find(function (a) { return a.name !== "Kích thước"; }) || null;
    var sizes = [];
    var otherVals = [];
    (p.variants || []).forEach(function (v) {
      if (v.size && sizes.indexOf(v.size) === -1) sizes.push(v.size);
      if (otherAxis) {
        var ov = otherValueOf(v, otherAxis.name);
        if (ov && otherVals.indexOf(ov) === -1) otherVals.push(ov);
      }
    });
    return { otherAxis: otherAxis, sizes: sizes, otherVals: otherVals };
  }
  function matchVariant(variants, size, other, otherAxisName) {
    if (!variants.length) return null;
    var exact = variants.find(function (v) {
      var sizeOk = !size || v.size === size;
      var otherOk = !other || !otherAxisName || otherValueOf(v, otherAxisName) === other;
      return sizeOk && otherOk;
    });
    if (exact) return exact;
    if (size) {
      var bySize = variants.find(function (v) { return v.size === size; });
      if (bySize) return bySize;
    }
    return variants[0];
  }
  function hasVariantFor(variants, size, other, otherAxisName) {
    return variants.some(function (v) {
      var sizeOk = !size || v.size === size;
      var otherOk = !other || !otherAxisName || otherValueOf(v, otherAxisName) === other;
      return sizeOk && otherOk;
    });
  }

  /* ---------- thẻ sản phẩm ---------- */
  function cardHTML(p, site, categories) {
    var coverM = coverMedia(p);
    var oos = isOOS(p)
      ? '<span class="badge badge-oos">Hết hàng</span>'
      : "";
    var leaf = categories ? leafCategory(p, categories) : null;
    /* variant_count: bản nhẹ chỉ có số lượng; bản đầy đủ có mảng variants. */
    var variantCount = typeof p.variant_count === "number" ? p.variant_count : (p.variants || []).length;
    /* Khung ảnh thẻ: 86,8% ảnh là vuông, 13,2% là chữ nhật (96 ngang +
       68 dọc). `object-fit: cover` cắt 26–39% với ảnh ngang, 33% với ảnh
       dọc — có thể mất chính sản phẩm.
       Nay: `contain` (giữ 100% ảnh) + nền MỜ lấy từ chính ảnh đó, để thẻ
       không trông trống. Kỹ thuật Apple/Spotify dùng.
       `--cover` chỉ là URL, không tải thêm — trình duyệt dùng lại ảnh đã có
       trong cache khi <img> cùng src. */
    /* Nền mờ dùng biến thể -600 (31 KB TB) thay ảnh gốc (109 KB) — nó bị
       blur(16px) nên độ nét không quan trọng. */
    /* Dùng kích thước THẬT để khung ảnh đúng tỉ lệ — không bóp méo, không
       cắt, và KHÔNG layout shift (biết trước tỉ lệ nên chừa đúng chỗ).
       Ưu tiên data từ catalog (w/h/ratio do build.mjs join từ manifest);
       thiếu thì mặc định 1 (vuông) như cũ.
       `.card-media` nhận --cover (nền mờ) + --shift (khung chừa chỗ). */
    var cw = coverM && coverM.w ? coverM.w : 0;
    var ch = coverM && coverM.h ? coverM.h : 0;
    /* Clamp 0.75–1.6 NGAY Ở ĐÂY (không dùng CSS clamp(var()) — Chrome trả
       1/1). Ảnh quá dọc/ngang vẫn giữ khung hợp lý cho lưới 1 cột. */
    var ratio = cw && ch ? Math.min(1.6, Math.max(0.75, cw / ch)) : 1;
    var coverCss = coverM && coverM.src
      ? ' style="--cover:url(' + esc(absAssetUrl(thumbSrc(coverM))) + ');--ratio:' + (Math.round(ratio * 100) / 100) + '"'
      : "";
    return (
      '<article class="card">' +
      '<a class="card-media"' + coverCss + ' href="' + esc(productUrl(p)) + '" aria-label="' + esc(p.name) + '">' +
      imgHTML(coverM, p.name + " — " + (p.sku || p.id), ' loading="lazy" width="600" height="600"' + (isOOS(p) ? ' class="oos-img"' : ""), "card") +
      "</a>" +
      oos +
      '<div class="card-body">' +
      '<h3><a href="' + esc(productUrl(p)) + '">' + esc(p.name) + "</a></h3>" +
      '<p class="sku">Mã: ' + esc(p.sku || p.id) + "</p>" +
      '<p class="price">' + esc(priceText(displayPriceOfProduct(p))) + "</p>" +
      "<ul class=\"attrs\">" +
      (leaf ? "<li><b>Danh mục:</b> " + esc(leaf.name) + "</li>" : "") +
      "<li><b>Biến thể:</b> " + variantCount + " lựa chọn</li>" +
      "</ul>" +
      '<div class="cta">' +
      '<a class="btn btn-zalo" href="' + esc(zaloUrl((site.zalo || [])[0] ? site.zalo[0].phone : "", zaloMessage(p, null))) + '" target="_blank" rel="noopener">Nhắn Zalo</a>' +
      '<a class="btn btn-ghost" href="' + esc(productUrl(p)) + '">Xem chi tiết</a>' +
      "</div>" +
      "</div></article>"
    );
  }

  /* Thẻ 2 showroom (địa chỉ + giờ theo Google Business Profile).
     HTML tĩnh trong trang đã có sẵn 2 thẻ giống hệt để xem được khi
     chưa tải xong dữ liệu; hàm này vẽ lại từ site.locations để dữ
     liệu và giao diện không lệch nhau. */
  function locationsHTML(site) {
    return (site.locations || []).map(function (loc) {
      var phone = String(loc.phone || "").replace(/\s/g, "");
      return '<article class="loc-card">' +
        "<h3>" + esc(loc.name) + "</h3>" +
        "<p><b>Địa chỉ:</b> " + esc(loc.address) + "</p>" +
        "<p><b>Giờ mở cửa:</b> " + esc(loc.hours) + " hằng ngày.</p>" +
        '<p><b>Điện thoại:</b> <a href="tel:' + esc(phone) + '">' + esc(loc.phone) + "</a>" +
        (loc.maps_url ? ' · <a href="' + esc(loc.maps_url) + '" target="_blank" rel="noopener">Xem bản đồ</a>' : "") + "</p>" +
        (loc.rating ? "<p><b>Đánh giá:</b> " + esc(String(loc.rating).replace(".", ",")) + "★ (" + esc(String(loc.reviews || 0)) + " đánh giá trên Google)</p>" : "") +
        "</article>";
    }).join("");
  }

  /* ---------- gắn thông tin showroom / Zalo từ site.json ---------- */
  function bindSite(site) {
    document.querySelectorAll("[data-site-address]").forEach(function (el) {
      el.textContent = site.showroom.address;
    });
    document.querySelectorAll("[data-site-hours]").forEach(function (el) {
      el.textContent = site.hours.open + "–" + site.hours.close;
    });
    document.querySelectorAll("[data-locations]").forEach(function (el) {
      el.innerHTML = locationsHTML(site);
    });
    document.querySelectorAll("[data-site-distributor]").forEach(function (el) {
      el.textContent = site.distributor;
    });
    document.querySelectorAll("[data-zalo-buttons]").forEach(function (el) {
      el.innerHTML = zaloButtonsHTML(site, null, null);
    });
    document.querySelectorAll("[data-hotline]").forEach(function (el) {
      var phone = hotlinePhone(site);
      el.setAttribute("href", "tel:" + String(phone).replace(/\s/g, ""));
      el.textContent = String(phone).replace(/(\d{4})(\d{3})(\d{3})/, "$1 $2 $3");
    });
  }

  /* ---------- nút liên hệ nổi (1 nút, mẫu đã xác minh) ---------- */
  /* 1 nút tròn trắng góc dưới-phải, hiện mọi trang (kể cả 8 trang chính
     sách, vì mọi trang đều chạy app.js). Bấm mở chồng dọc 4 lựa chọn
     theo đúng thứ tự: Nhắn Zalo 0911825151, Nhắn Zalo 0363 089 565,
     Gọi 0911 825 151, Gọi 0363 089 565. Không thêm Messenger/Facebook.
     Chèn bằng JS để 1 chỗ duy nhất phục vụ cả 11 trang; chèn ngay khi
     init (trước khi tải dữ liệu) nên vẫn hiện cả khi dữ liệu lỗi.
     Nút Zalo trên trang chi tiết (kèm tên + mã SP) là CTA mua hàng,
     giữ nguyên, không liên quan tới nút này. */
  var CONTACT_FAB_OPTIONS = [
    { kind: "zalo", href: "https://zalo.me/0911825151", label: "Nhắn Zalo 0911825151", icon: "Z", iclass: "fab-ic-zalo" },
    { kind: "zalo", href: "https://zalo.me/0363089565", label: "Nhắn Zalo 0363 089 565", icon: "Z", iclass: "fab-ic-zalo" },
    { kind: "call", href: "tel:0911825151", label: "Gọi 0911 825 151", icon: "☎", iclass: "fab-ic-call" },
    { kind: "call", href: "tel:0363089565", label: "Gọi 0363 089 565", icon: "☎", iclass: "fab-ic-call" }
  ];
  function contactFabHTML() {
    var opts = CONTACT_FAB_OPTIONS.map(function (o) {
      return '<a class="contact-fab-opt" href="' + o.href + '"' +
        (o.kind === "zalo" ? ' target="_blank" rel="noopener"' : "") +
        '><span class="fab-label">' + o.label + '</span><span class="fab-ic ' + o.iclass + '">' + o.icon + "</span></a>";
    }).join("");
    return '<div class="contact-fab-options">' + opts + "</div>" +
      '<button class="contact-fab-main" id="contact-fab-main" type="button" aria-label="Liên hệ" aria-expanded="false">' +
      '<svg class="fab-open" width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3C6.5 3 2 6.9 2 11.8c0 2.7 1.4 5.1 3.7 6.7L5 21l3.5-1.8c1.1.3 2.3.5 3.5.5 5.5 0 10-3.9 10-8.9S17.5 3 12 3z"/></svg>' +
      '<span class="fab-close" aria-hidden="true">✕</span></button>';
  }
  function mountContactFab() {
    if (!document.body || !document.body.appendChild || !document.createElement) return;
    if (document.getElementById("contact-fab")) return;
    var fab = document.createElement("div");
    fab.className = "contact-fab";
    fab.setAttribute("id", "contact-fab");
    fab.innerHTML = contactFabHTML();
    document.body.appendChild(fab);
    var main = fab.querySelector ? fab.querySelector(".contact-fab-main") : null;
    function setOpen(open) {
      if (fab.classList) {
        if (open) fab.classList.add("open");
        else fab.classList.remove("open");
      }
      if (main) main.setAttribute("aria-expanded", open ? "true" : "false");
    }
    if (main) {
      main.addEventListener("click", function () {
        setOpen(!(fab.classList && fab.classList.contains("open")));
      });
    }
    if (document.addEventListener) {
      document.addEventListener("click", function (e) {
        var t = e.target;
        if (fab.classList && fab.classList.contains("open") && t && t.closest && !t.closest(".contact-fab")) setOpen(false);
      });
      document.addEventListener("keydown", function (e) {
        if (e && e.key === "Escape") setOpen(false);
      });
    }
  }

  /* ---------- menu header: dropdown Sản phẩm ---------- */
  /* Tham khảo menu "Sản phẩm" của trang nguồn DreamLand (tiêu đề nhóm +
     danh sách danh mục con theo cột) và mega-menu của Everon (các
     nhóm xếp cột). Nhóm gốc dùng tên gọn như menu nguồn: "Ruột chăn",
     "Ruột gối"; 4 nhóm còn lại giữ đúng tên trong dữ liệu. Chỉ hiện
     2 tầng (danh mục cháu không hiện trong menu, xem được ở trang
     danh mục con). Nhóm nhiều con (Bộ sưu tập, 37 con) được xếp
     class nav-group--wide để CSS chia 3 cột. */
  var MENU_LABELS = {
    "cac-loai-ruot-chan": "Ruột chăn",
    "cac-loai-ruot-goi": "Ruột gối"
  };
  function menuLabel(c) {
    return MENU_LABELS[c.id] || c.name;
  }
  function renderNavMenu(categories) {
    var panel = document.getElementById("nav-panel");
    if (!panel) return;
    var roots = (categories || []).filter(function (c) { return !c.parent_id; });
    var html = roots.map(function (r) {
      var kids = childCategories(categories, r.id);
      var wide = kids.length > 12 ? " nav-group--wide" : "";
      /* Link "Xem tất cả <nhóm>" đứng đầu danh sách con: trên mobile,
         bấm tiêu đề nhóm chỉ mở/đóng các con (không chuyển trang) nên
         trang của nhóm tới được qua link này. Trên desktop link này
         ẩn bằng CSS, tiêu đề nhóm vẫn là link bình thường. */
      var links = '<a class="nav-group-all" href="' + esc(categoryUrl(r.id)) + '">Xem tất cả ' + esc(menuLabel(r)) + ' →</a>' +
        kids.map(function (k) {
          return '<a href="' + esc(categoryUrl(k.id)) + '">' + esc(k.name) + "</a>";
        }).join("");
      /* Số lượng trong .nav-count và dấu ▾ trong .nav-caret chỉ hiện
         ở mobile (CSS ẩn trên desktop); số lượng để khách thấy ngay
         nhóm có bao nhiêu danh mục con trước khi mở. */
      return '<div class="nav-group' + wide + '">' +
        '<a class="nav-group-title" href="' + esc(categoryUrl(r.id)) + '" aria-expanded="false">' + esc(menuLabel(r)) + ' <span class="nav-count">(' + kids.length + ')</span><span class="nav-caret">▾</span></a>' +
        '<div class="nav-group-links">' + links + "</div></div>";
    }).join("");
    html += '<a class="nav-all" href="' + esc(ROOT + "danh-muc/") + '">Xem tất cả sản phẩm →</a>';
    panel.innerHTML = html;
  }
  /* Mobile (≤720px) mới chặn điều hướng ở tiêu đề nhóm; desktop tiêu
     đề là link bình thường, các con luôn hiện nên không cần chặn. */
  function isMobileNav() {
    return typeof window !== "undefined" && window.matchMedia && window.matchMedia("(max-width: 720px)").matches;
  }
  function closeAllNavGroups() {
    var groups = document.querySelectorAll(".nav-group.open");
    for (var i = 0; i < groups.length; i++) {
      groups[i].classList.remove("open");
      var t = groups[i].querySelector ? groups[i].querySelector(".nav-group-title") : null;
      if (t) t.setAttribute("aria-expanded", "false");
    }
  }
  function closeNavMenu() {
    var drop = document.querySelector(".nav-drop");
    if (drop && drop.classList) drop.classList.remove("open");
    var link = document.querySelector('[data-nav="products"]');
    if (link) link.setAttribute("aria-expanded", "false");
    closeAllNavGroups(); /* mobile: thu hết các nhóm con khi đóng panel */
  }
  /* Mục đang xem: trang chủ thì "Trang chủ" active, trang danh mục /
     chi tiết thì "Sản phẩm" active. Trang chủ giữ class active tĩnh
     trong HTML; 2 trang còn lại JS tự set. */
  /* Đánh dấu mục menu đang xem. KHÔNG chỉ đổi màu CSS — phải set
     aria-current="page" để screen reader đọc "trang hiện tại". Trước đây
     chỉ thêm class .active: người dùng bàn phím / trình đọc màn hình không
     biết mình đang ở đâu (chỉ người nhìn thấy màu mới biết).
     Tham khảo cách diepxuan.com làm: `.dx-nav__link[aria-current="page"]`. */
  function setNavActive(page) {
    var home = document.querySelector('[data-nav="home"]');
    var prod = document.querySelector('[data-nav="products"]');
    function mark(el, on) {
      if (!el) return;
      if (el.classList) {
        if (on) el.classList.add("active");
        else el.classList.remove("active");
      }
      /* aria-current chỉ có hoặc không có, không đặt "false". */
      if (on) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    }
    mark(home, page === "home");
    mark(prod, page === "category" || page === "detail");
  }
  /* Router gọi lại sau MỖI lần chuyển trang, nhưng header không nằm trong
     <main> nên không bị thay — gắn listener lại sẽ khiến chúng tích luỹ
     (đo thực tế: 5 lần điều hướng → 6 listener click trên link "Sản phẩm").
     Cờ này bảo đảm bindNavMenu chỉ chạy một lần cho toàn bộ vòng đời trang.
     Nếu sau này header được render lại động thì phải reset cờ này. */
  var navBound = false;
  /* setDrawer nằm trong closure của bindNavMenu nhưng router cần gọi nó để
     đóng drawer khi chuyển trang (xem closeDrawerIfOpen). Giữ tham chiếu ở
     scope module. */
  var closeDrawerFn = null;
  function bindNavMenu() {
    if (navBound) return;
    navBound = true;
    var link = document.querySelector('[data-nav="products"]');
    var drop = document.querySelector(".nav-drop");
    if (link && drop) {
      link.addEventListener("click", function (e) {
        /* Bấm / chạm thì mở-đóng panel (màn cảm ứng không có hover).
           Link danh-muc.html giữ làm đường dự phòng khi JS lỗi; khi
           JS chạy, đường tới toàn bộ sản phẩm là nút "Xem tất cả
           sản phẩm" trong panel. */
        e.preventDefault();
        var isOpen = drop.classList.contains("open");
        closeNavMenu();
        if (!isOpen) {
          drop.classList.add("open");
          link.setAttribute("aria-expanded", "true");
        }
      });
    }
    /* Accordion 2 tầng ở mobile: bấm "Sản phẩm" chỉ hiện 6 tiêu đề
       nhóm; bấm 1 tiêu đề nhóm mới mở các mục con của nhóm đó, đồng
       thời đóng các nhóm khác (một lúc chỉ 1 nhóm mở). Desktop không
       chặn: tiêu đề nhóm là link bình thường, các con luôn hiện. */
    var panel = document.getElementById("nav-panel");
    if (panel) {
      panel.addEventListener("click", function (e) {
        var t = e.target;
        var title = t && t.closest ? t.closest(".nav-group-title") : null;
        if (!title || !isMobileNav()) return;
        e.preventDefault();
        var group = title.parentNode;
        var wasOpen = group && group.classList ? group.classList.contains("open") : false;
        closeAllNavGroups();
        if (!wasOpen && group && group.classList) {
          group.classList.add("open");
          title.setAttribute("aria-expanded", "true");
        }
      });
    }
    /* ---------- Drawer trượt từ phải (mobile ≤720px) ---------- */
    /* Kiểu menu Facebook trên điện thoại / menu app Muse: nav thành
       drawer fixed neo mép phải, trượt vào bằng transform; backdrop
       mờ; khoá cuộn body khi mở. Mở bằng: nút ☰, vuốt từ mép phải
       sang trái. Đóng bằng: vuốt drawer sang phải, bấm backdrop /
       nút ✕ / nút ☰, phím Esc. Trạng thái nằm ở class nav-open trên
       .site-header để CSS điều khiển cả drawer lẫn backdrop cùng lúc.
       Nút ☰ đổi thành ✕ khi drawer mở. Desktop không dùng. */
    function drawerHeader() {
      var h = document.querySelector(".site-header");
      return h && h.classList ? h : null;
    }
    function isDrawerOpen() {
      var h = drawerHeader();
      return !!h && h.classList.contains("nav-open");
    }
    function lockBodyScroll(lock) {
      var b = document.body;
      if (b && b.style) b.style.overflow = lock ? "hidden" : "";
    }
    function setDrawer(open) {
      var header = drawerHeader();
      if (!header) return;
      var nav = document.getElementById("main-nav");
      var toggle = document.getElementById("nav-toggle");
      if (nav) { nav.style.transform = ""; nav.style.transition = ""; }
      var bd = document.getElementById("nav-backdrop");
      if (bd) bd.style.opacity = "";
      /* Drawer mở thì ẩn nút liên hệ nổi (nút đã bị backdrop che nhờ
         z-index thấp hơn header, ẩn hẳn để chắc chắn không chặn chạm). */
      if (document.body && document.body.classList) {
        if (open) document.body.classList.add("fab-hidden");
        else document.body.classList.remove("fab-hidden");
      }
      if (open) {
        header.classList.add("nav-open");
        if (toggle) {
          toggle.textContent = "✕";
          toggle.setAttribute("aria-expanded", "true");
          toggle.setAttribute("aria-label", "Đóng menu");
        }
        lockBodyScroll(true);
      } else {
        header.classList.remove("nav-open");
        header.classList.remove("nav-dragging");
        if (toggle) {
          toggle.textContent = "☰";
          toggle.setAttribute("aria-expanded", "false");
          toggle.setAttribute("aria-label", "Mở menu");
        }
        lockBodyScroll(false);
        closeAllNavGroups(); /* đóng drawer thì thu hết các nhóm con */
      }
    }
    var toggle = document.getElementById("nav-toggle");
    if (toggle) {
      toggle.addEventListener("click", function () {
        setDrawer(!isDrawerOpen());
      });
    }
    var drawerClose = document.getElementById("drawer-close");
    if (drawerClose) {
      drawerClose.addEventListener("click", function () { setDrawer(false); });
    }
    var backdrop = document.getElementById("nav-backdrop");
    if (backdrop) {
      backdrop.addEventListener("click", function () { setDrawer(false); });
    }
    /* Vuốt mở/đóng (touch, không thư viện). Chỉ can thiệp vuốt NGANG:
       - Mở: bắt đầu trong ~30px mép phải, kéo sang trái.
       - Đóng: drawer đang mở, bắt đầu trên drawer/backdrop, kéo sang phải.
       Vuốt dọc (cuộn trang / cuộn drawer) không bị chặn: listener
       passive, không preventDefault, chỉ theo dõi khi ngang thắng dọc.
       Kéo theo tay: translateX bám ngón tay; thả thì mở/đóng theo
       quãng kéo + vận tốc. */
    var swipe = null;
    /* Đọc điểm chạm qua changedTouches (ngón tay vừa thay đổi), không
       qua touches[0]: nếu trình duyệt còn giữ một điểm chạm cũ chưa
       kết thúc sạch (đa chạm / chuỗi touch bị ngắt), touches[0] có
       thể là điểm cũ đó, còn changedTouches luôn là ngón tay đang
       vuốt. */
    function touchPoint(e) {
      if (e.changedTouches && e.changedTouches[0]) return e.changedTouches[0];
      if (e.touches && e.touches[0]) return e.touches[0];
      return null;
    }
    function swipeStart(e) {
      if (!isMobileNav()) return;
      var t = touchPoint(e);
      if (!t) return;
      if (t.target && t.target.closest && (t.target.closest(".nav-toggle") || t.target.closest(".drawer-close"))) return;
      if (isDrawerOpen()) {
        if (t.target && t.target.closest && (t.target.closest(".main-nav") || t.target.closest(".nav-backdrop"))) {
          swipe = { x0: t.clientX, y0: t.clientY, t0: Date.now(), mode: "close" };
        }
      } else if (typeof window !== "undefined" && window.innerWidth && t.clientX >= window.innerWidth - 30) {
        swipe = { x0: t.clientX, y0: t.clientY, t0: Date.now(), mode: "open" };
      }
    }
    function swipeMove(e) {
      if (!swipe) return;
      var t = touchPoint(e);
      if (!t) return;
      var dx = t.clientX - swipe.x0;
      var dy = t.clientY - swipe.y0;
      if (swipe.dir === undefined) {
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { swipe = null; return; }
        if (Math.abs(dx) < 8) return;
        swipe.dir = "x";
        var header = drawerHeader();
        if (header) header.classList.add("nav-dragging");
        var nav0 = document.getElementById("main-nav");
        if (nav0) nav0.style.transition = "none";
      }
      var nav = document.getElementById("main-nav");
      if (!nav) return;
      var w = (nav.getBoundingClientRect && nav.getBoundingClientRect().width) || 320;
      var off;
      if (swipe.mode === "open") off = Math.min(w, Math.max(0, w + dx));
      else off = Math.min(w, Math.max(0, dx));
      nav.style.transform = "translateX(" + off + "px)";
      var bd = document.getElementById("nav-backdrop");
      if (bd) bd.style.opacity = String(0.5 * (1 - off / w));
      swipe.off = off;
      swipe.w = w;
      swipe.x = t.clientX;
    }
    function swipeEnd() {
      if (!swipe) return;
      var s = swipe;
      swipe = null;
      var header = drawerHeader();
      if (header) header.classList.remove("nav-dragging");
      var nav = document.getElementById("main-nav");
      if (nav) { nav.style.transform = ""; nav.style.transition = ""; }
      var bd = document.getElementById("nav-backdrop");
      if (bd) bd.style.opacity = "";
      if (s.dir !== "x" || s.off === undefined) return;
      var dt = Math.max(1, Date.now() - s.t0);
      var vx = (s.x - s.x0) / dt; /* px/ms: âm = sang trái, dương = sang phải */
      var progress = s.mode === "open" ? 1 - s.off / s.w : s.off / s.w;
      /* Thả tay: mở/đóng khi kéo quá 30% chiều rộng drawer, hoặc vuốt
         nhanh đúng hướng (vận tốc > 0.4 px/ms) khi đã kéo quá 10%. */
      if (s.mode === "open") setDrawer(progress > 0.3 || (vx < -0.4 && progress > 0.1));
      else setDrawer(!(progress > 0.3 || (vx > 0.4 && progress > 0.1)));
    }
    if (document.addEventListener) {
      document.addEventListener("touchstart", swipeStart, { passive: true });
      document.addEventListener("touchmove", swipeMove, { passive: true });
      document.addEventListener("touchend", swipeEnd, { passive: true });
      document.addEventListener("touchcancel", swipeEnd, { passive: true });
      document.addEventListener("click", function (e) {
        var t = e.target;
        if (!t || !t.closest || !t.closest(".nav-drop")) closeNavMenu();
      });
      document.addEventListener("keydown", function (e) {
        if (e && e.key === "Escape") {
          closeNavMenu();
          setDrawer(false);
        }
      });
    }
    /* Đổi khổ màn hình sang desktop khi drawer đang mở thì đóng drawer
       (tránh khoá cuộn body kẹt lại). */
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("resize", function () {
        if (!isMobileNav() && isDrawerOpen()) setDrawer(false);
      });
    }
    /* Router gọi hàm này sau mỗi lần chuyển trang: drawer đang mở thì phải
       đóng, nếu không trang mới bị che và body.overflow="hidden" khoá cuộn. */
    closeDrawerFn = function () {
      if (isDrawerOpen()) setDrawer(false);
      closeNavMenu();
    };
  }

  /* ---------- trang chủ ---------- */
  /* ---------- load bất tận dùng chung (trang chủ + trang danh mục) ----------
     Tách khỏi initCategory để trang chủ dùng lại được. `state` là object
     {list, shown, pageSize}; `onMore` được gọi khi cần thêm thẻ.
     Trả về hàm render() để caller điều khiển (reset khi đổi bộ lọc). */
  function mountInfinite(opts) {
    var grid = opts.grid;
    var state = opts.state;
    var cardOf = opts.cardOf;
    var onCount = opts.onCount || function () {};
    var observer = null;

    function render(reset) {
      if (reset) {
        grid.innerHTML = "";
        state.shown = 0;
      }
      var next = state.list.slice(state.shown, state.shown + state.pageSize);
      if (next.length) {
        grid.insertAdjacentHTML("beforeend", next.map(cardOf).join("\n"));
        bindImageFallbacks(grid);
        state.shown += next.length;
      }
      onCount(state);
      var more = state.shown < state.list.length;
      if (opts.sentinel) opts.sentinel.style.display = more ? "block" : "none";
      if (opts.moreBtn) opts.moreBtn.style.display = more ? "inline-block" : "none";
      return more;
    }

    /* IntersectionObserver + rootMargin 600px: nạp TRƯỚC khi user chạm đáy
       để gần như không thấy khoảng trắng. Không có observer (WebView cũ
       trong Zalo/Facebook) thì nút "Xem thêm" thay thế. */
    if (opts.sentinel && typeof IntersectionObserver === "function") {
      observer = new IntersectionObserver(
        function (entries) {
          for (var i = 0; i < entries.length; i++) {
            if (entries[i].isIntersecting && state.shown < state.list.length) {
              render(false);
              break;
            }
          }
        },
        { rootMargin: "600px 0px" }
      );
      observer.observe(opts.sentinel);
    }
    if (opts.moreBtn) {
      opts.moreBtn.addEventListener("click", function () {
        render(false);
        if (opts.moreBtn.scrollIntoView) opts.moreBtn.scrollIntoView({ block: "nearest" });
      });
    }
    return render;
  }

  /* Trang chủ: 8 SP "tiêu biểu" + load bất tận tiếp nối.
     THỨ TỰ ƯU TIÊN (dùng chung thuật toán với "Phù hợp với bạn" ở trang danh
     mục — cùng seed nên một khách thấy nhất quán giữa các trang):
       1. Cá nhân hoá theo seed (khách quay lại) — như trang danh mục
       2. Khách mới: giữ thứ tự prerender để không giật
     Trước đây trang chủ LUÔN lấy 8 SP đầu theo tên A–Z → mọi khách thấy y hệt
     nhau và 508 SP còn lại không bao giờ xuất hiện trên trang chủ.
     Nay: 8 SP đầu là "gu" của khách, cuộn xuống nạp tiếp 24/lần tới hết 516. */
  function initHome(data) {
    var site = data.site;
    var products = data.products || [];
    /* Nút "Xem tất cả ... sản phẩm": số lượng lấy từ catalog thay vì ghi cứng
       trong HTML (sync thêm/gỡ SP là số này lệch ngay trên trang chủ). */
    var more = document.getElementById("more-products");
    if (more) more.textContent = "Xem tất cả " + products.length + " sản phẩm →";

    var grid = document.getElementById("featured-grid");
    if (!grid) return;

    /* Danh sách ưu tiên: cùng seed với trang danh mục. */
    var ps = ensureSeed();
    var ordered = ps.existed ? applyPersonalOrder(products, ps.seed) : products;

    /* 8 thẻ đầu là "tiêu biểu" (ưu tiên 1-8 của danh sách đã xếp), phần còn
       lại nạp dần khi cuộn — KHÔNG trùng 8 thẻ đầu. */
    var state = { list: ordered, shown: 0, pageSize: 8 };
    var render = mountInfinite({
      grid: grid,
      state: state,
      sentinel: document.getElementById("load-sentinel"),
      moreBtn: document.getElementById("load-more"),
      cardOf: function (p) { return cardHTML(p, site, data.categories); }
    });
    /* Trang đầu = 8 SP tiêu biểu. Các lần nạp sau 24 thẻ/lần như trang danh
       mục. KHÔNG gọi render() lần 2 ở đây — làm vậy là nạp 32 thẻ ngay từ
       đầu, mất ý nghĩa "tiêu biểu 8". */
    render(true);
    state.pageSize = 24;
  }

  /* ---------- trang danh mục ---------- */
  function initCategory(data) {
    var site = data.site;
    var products = data.products;
    var categories = data.categories;
    var params = new URLSearchParams(window.location.search);
    /* Chỉ đọc id từ PATH /danh-muc/<id>/. URL cũ `?cat=` đã bị bỏ hoàn toàn
       (file khuôn danh-muc.html không còn được publish → 404), nên không còn
       lý do giữ nhánh query. */
    var catId = (pathSegment("danh-muc") || "").trim();
    var qParam = (params.get("q") || "").trim();
    var cat = catId ? categoryById(categories, catId) : null;
    var isSearch = !!qParam && !cat;

    var titleEl = document.getElementById("page-title");
    var leadEl = document.getElementById("page-lead");
    var crumbEl = document.getElementById("breadcrumb-cat");
    var subWrap = document.getElementById("subcat-wrap");
    var subRow = document.getElementById("subcat-row");

    var baseList;
    var pageTitle;
    var pageLead;
    if (cat) {
      baseList = productsInCategory(products, categories, cat.id);
      pageTitle = cat.name;
      /* Rút gọn: bỏ câu "Sản phẩm hết hàng vẫn hiển thị..." — nhãn "Hết
         hàng" đã có trên từng thẻ, không cần nhắc lại. */
      pageLead = "Có " + baseList.length + " mẫu trong danh mục này (kể cả danh mục con), giá niêm yết theo hãng.";
      var root = rootCategoryOf(cat, categories);
      var crumb = '<a href="index.html">Trang chủ</a>';
      if (root && root.id !== cat.id) crumb += ' / <a href="' + esc(categoryUrl(root.id)) + '">' + esc(root.name) + "</a>";
      crumb += " / " + esc(cat.name);
      if (crumbEl) crumbEl.innerHTML = crumb;
      /* Danh mục con (chỉ khi xem nhóm gốc hoặc danh mục có con). */
      var kids = childCategories(categories, cat.id);
      if (kids.length && subWrap && subRow) {
        subWrap.style.display = "block";
        subRow.innerHTML = kids.map(function (k) {
          var n = productsInCategory(products, categories, k.id).length;
          return '<a class="chip" href="' + esc(categoryUrl(k.id)) + '">' + esc(k.name) + " (" + n + ")</a>";
        }).join("");
      }
    } else if (isSearch) {
      baseList = products;
      pageTitle = 'Kết quả tìm kiếm: "' + qParam + '"';
      pageLead = "Tìm theo tên hoặc mã sản phẩm, không phân biệt dấu.";
      if (crumbEl) crumbEl.innerHTML = '<a href="index.html">Trang chủ</a> / Tìm kiếm';
    } else {
      baseList = products;
      pageTitle = "Tất cả sản phẩm";
      pageLead = "Đầy đủ " + products.length + " mẫu, giá niêm yết theo hãng.";
      if (crumbEl) crumbEl.innerHTML = '<a href="index.html">Trang chủ</a> / Tất cả sản phẩm';
    }
    if (titleEl) titleEl.textContent = pageTitle;
    if (leadEl) leadEl.textContent = pageLead;
    document.title = pageTitle + " | DreamLand Điệp Xuân";
    setCategoryMeta(cat, pageTitle, pageLead);

    var grid = document.getElementById("product-grid");
    var countEl = document.getElementById("result-count");
    var emptyEl = document.getElementById("empty-state");
    var qInput = document.getElementById("filter-q");
    var stockSelect = document.getElementById("filter-stock");
    var sortSelect = document.getElementById("filter-sort");

    if (qInput) qInput.value = qParam;

    /* ---------- load bất tận (xem README §3.9) ----------
       Toàn bộ danh sách SP đã có trong RAM (catalog.json) nên "tải thêm"
       KHÔNG gọi mạng — chỉ render thêm từ mảng. Trang 326 SP: render 326 thẻ
       một lần = 5.524 DOM node, re-render 376ms; render 24 thẻ/lần giữ DOM
       nhỏ và user vẫn cuộn liền mạch như Facebook.
       State tách khỏi data (PAGE_SIZE, shown) và PHẢI reset khi đổi danh mục
       / bộ lọc — nếu không sẽ dính state cũ (đúng loại bug listener-leak đã
       gặp ở PR #22). */
    var PAGE_SIZE = 24;
    var currentList = [];   /* danh sách ĐÃ lọc + sắp xếp */
    var shown = 0;          /* đã render bao nhiêu thẻ */

    function computeList() {
      var q = norm(qInput.value.trim());
      var stock = stockSelect.value;
      var sort = sortSelect.value;
      /* Gọi 1 lần/lần render: tạo seed nếu chưa có, và biết khách mới hay cũ.
         `ps.existed === false` (lần đầu) ⇒ không xáo, giữ thứ tự prerender. */
      var ps = ensureSeed();
      var list = baseList.filter(function (p) {
        if (q && norm(p.name + " " + (p.sku || "") + " " + p.id).indexOf(q) === -1) return false;
        if (stock === "in" && isOOS(p)) return false;
        if (stock === "out" && !isOOS(p)) return false;
        return true;
      });
      /* Sắp xếp theo GIÁ GỐC hiển thị. Sản phẩm giá 0 ("Liên hệ") xếp cuối
         khi tăng dần, và vẫn cuối khi giảm dần cho khỏi lẫn hàng có giá. */
      if (sort === "price-asc") {
        list.sort(function (a, b) {
          return (displayPriceOfProduct(a) || Infinity) - (displayPriceOfProduct(b) || Infinity);
        });
      } else if (sort === "price-desc") {
        list.sort(function (a, b) {
          return (displayPriceOfProduct(b) || 0) - (displayPriceOfProduct(a) || 0);
        });
      } else if (sort === "name-asc") {
        list.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
      } else if (sort === "default" && ps.existed) {
        /* "Phù hợp với bạn": chỉ ĐỔI THỨ TỰ, không lọc — không SP nào bị ẩn
           nên khách không sợ mất hàng. Lần đầu (ps.existed=false) giữ nguyên
           thứ tự prerender để không giật; lần sau thấy "gu riêng". */
        list = applyPersonalOrder(list, ps.seed);
      }
      return list;
    }

    /* Dòng đếm: chỉ "N / M sản phẩm".
       Trước đây thêm "Hiển thị" ở đầu và 2 câu giải thích dài phía sau
       ("sản phẩm hết hàng vẫn hiển thị..."). Nay rút gọn — nhãn "Hết hàng"
       đã có sẵn trên từng thẻ nên không cần nhắc lại bằng câu. */
    function updateCount() {
      var total = currentList.length;
      countEl.textContent = Math.min(shown, total) + " / " + total + " sản phẩm";
    }

    /* Render thêm một trang. initial=true thì XOÁ lưới trước (đổi danh mục /
       đổi bộ lọc); false thì NỐI thêm (cuộn tới cuối). */
    function renderPage(initial) {
      if (initial) {
        grid.innerHTML = "";
        shown = 0;
      }
      var next = currentList.slice(shown, shown + PAGE_SIZE);
      if (next.length) {
        var frag = next.map(function (p) { return cardHTML(p, site, categories); }).join("\n");
        grid.insertAdjacentHTML("beforeend", frag);
        bindImageFallbacks(grid);
        shown += next.length;
      }
      updateCount();
      emptyEl.style.display = currentList.length ? "none" : "block";
      syncSentinel();
    }

    /* Nút "Tải thêm" hiện khi còn SP và browser không hỗ trợ observer. */
    function syncSentinel() {
      var more = shown < currentList.length;
      if (sentinel) sentinel.style.display = more ? "block" : "none";
      if (moreBtn) moreBtn.style.display = more ? "inline-block" : "none";
    }

    function applyFilters() {
      currentList = computeList();
      renderPage(true);
    }

    /* ---------- cơ chế "tải thêm" khi cuộn ----------
       IntersectionObserver + rootMargin 600px: bắt đầu render TRƯỚC khi user
       chạm đáy, nên gần như không thấy khoảng trắng. Không có observer
       (trình duyệt cũ / WebView Zalo cũ) thì dùng nút bấm — vẫn dùng được. */
    var sentinel = document.getElementById("load-sentinel");
    var moreBtn = document.getElementById("load-more");
    var observer = null;
    if (sentinel && typeof IntersectionObserver === "function") {
      observer = new IntersectionObserver(
        function (entries) {
          for (var i = 0; i < entries.length; i++) {
            if (entries[i].isIntersecting && shown < currentList.length) {
              renderPage(false);
              break;
            }
          }
        },
        { rootMargin: "600px 0px" }
      );
      observer.observe(sentinel);
    }
    if (moreBtn) {
      moreBtn.addEventListener("click", function () {
        renderPage(false);
        /* Nút bị đẩy xuống sau khi thêm thẻ — đưa lại vào tầm nhìn. */
        if (moreBtn.scrollIntoView) moreBtn.scrollIntoView({ block: "nearest" });
      });
    }

    [qInput, stockSelect, sortSelect].forEach(function (el) {
      el.addEventListener("input", applyFilters);
      el.addEventListener("change", applyFilters);
    });
    applyFilters();
  }

  /* ---------- "Phù hợp với bạn" — cá nhân hoá có kiểm soát ----------
     MỤC TIÊU: mỗi khách thấy thứ tự SP khác nhau, nhưng KHÔNG random thuần
     (random thuần làm prerender đổi output mỗi lần build → gate đỏ, và khách
     F5 là thấy danh sách nhảy loạn, mất cảm giác "được chọn cho mình").

     CÁCH LÀM: một SEED ổn định cho mỗi khách, sinh từ:
       1. localStorage "dl_seed" — đã có thì dùng lại (khách quay lại thấy
          cùng thứ tự ⇒ cảm giác "gu của tôi"), chưa có thì tạo 1 lần.
       2. Nếu localStorage bị chặn (chế độ riêng tư) → dùng seed theo NGÀY
          (YYYYMMDD) để ít nhất trong ngày ổn định.
     Thứ tự = hash(seed + id SP) ⇒ cùng seed luôn ra cùng thứ tự (deterministic
     theo seed, KHÁC NHAU giữa các khách).

     VÌ SAO KHÔNG dùng Math.random(): prerender.mjs chạy chính file này để
     sinh 645 trang. Math.random() ở đó sẽ làm mỗi lần build ra HTML khác →
     `prerender --check` báo lệch 645 file. Nên khi cờ `window.__PRERENDER__`
     bật, hàm dưới trả về thứ tự GỐC (không đổi gì) — HTML tĩnh vẫn ổn định,
     cá nhân hoá chỉ chạy trong browser thật.

     Đây là cá nhân hoá NHẸ (chỉ đổi thứ tự, không ẩn SP nào) nên không có
     rủi ro "khách không tìm thấy hàng". Muốn cá nhân hoá sâu hơn (theo danh
     mục đã xem) thì cần thêm dữ liệu hành vi — xem MEMORY.md. */
  /* Đảm bảo có seed, và cho biết khách đã TỪNG ghé hay chưa.
     Gọi 1 lần ở mỗi lần render danh mục (rẻ: 1 lần đọc localStorage).
     - Lần đầu:  tạo seed + lưu, existed=false  ⇒ KHÔNG xáo (giữ thứ tự
                 prerender, khách không thấy giật so với HTML tĩnh).
     - Lần sau:  dùng seed cũ, existed=true      ⇒ xáo theo "gu" của khách.
     Trước đây bug: seed chỉ được tạo bên trong nhánh "đã có seed" nên
     KHÔNG BAO GIỜ được tạo → không khách nào được cá nhân hoá.
     localStorage bị chặn (chế độ riêng tư) → seed theo NGÀY, vẫn ổn định
     trong ngày và coi như khách cũ (existed=true). */
  function ensureSeed() {
    if (window.__PRERENDER__) return { seed: null, existed: false };
    var k = "dl_seed";
    try {
      var v = window.localStorage && window.localStorage.getItem(k);
      if (v && /^\d{1,12}$/.test(v)) return { seed: parseInt(v, 10), existed: true };
      /* Lần đầu: tạo seed bằng Math.random — CHỈ ở client, không bao giờ ở
         build. Lưu lại để lần ghé sau thứ tự ổn định ("gu của tôi"). */
      /* Seed PHẢI ≤ 10 chữ số (dưới 2^32) để khớp regex kiểm tra bên trên.
         Trước đây công thức (Date.now()%1e9)*1000 sinh 12 chữ số → lần sau
         regex không nhận → seed bị tạo lại MỖI reload, khách không bao giờ
         được cá nhân hoá. Nay: 9 chữ số, cố định. */
      var seed = Math.floor(Math.random() * 899999999) + 100000000;
      if (window.localStorage) window.localStorage.setItem(k, String(seed));
      return { seed: seed, existed: false };
    } catch (e) {
      var d = new Date();
      return {
        seed: d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(),
        existed: true
      };
    }
  }
  /* Hash chuỗi → số nguyên dương. FNV-1a: rẻ, phân bố đủ đều cho mục đích
     xáo thứ tự, không cần thư viện. */
  function hashStr(str, seed) {
    var h = 2166136261 ^ (seed >>> 0);
    var s = String(str) + "|" + seed;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
    }
    return h >>> 0;
  }
  /* Đổi thứ tự theo seed — KHÔNG lọc, KHÔNG bỏ SP nào. */
  function applyPersonalOrder(list, seed) {
    if (seed == null) return list;                 /* prerender / lần đầu */
    return list.slice().sort(function (a, b) {
      return hashStr(a.id, seed) - hashStr(b.id, seed);
    });
  }

  /* ---------- trang chi tiết ---------- */
  /* Tìm sản phẩm trong bản nhẹ trước (để biết id + dựng trang ngay khi file
     riêng chưa về), rồi tải bản đầy đủ data/product/<id>.json. */
  function initDetail(data) {
    /* Chỉ đọc id từ PATH /san-pham/<id>/. URL cũ `?sku=` đã bị bỏ hoàn toàn
       (file khuôn san-pham.html không còn được publish → 404). */
    var key = (pathSegment("san-pham") || "").trim();
    var box = document.getElementById("product-detail");
    var notFound = document.getElementById("not-found");
    var light = findProduct(data.products, key);
    if (!light) {
      if (box) box.style.display = "none";
      if (notFound) {
        notFound.style.display = "block";
        var q = notFound.querySelector("[data-missing-sku]");
        if (q) q.textContent = key || "(không có mã)";
      }
      return;
    }
    return loadProduct(light.id || light.slug, light).then(function (full) {
      renderDetail(data, full || light);
    });
  }

  /* ---------- SEO động cho trang chi tiết ---------- */
  /* Trang chi tiết được prerender thành file HTML riêng cho từng SP
     (/san-pham/<id>/index.html), nên meta tĩnh CÓ THỂ mô tả sản phẩm — và
     đúng là có. Hàm này cập nhật lại khi SPA chuyển trang (không reload) và
     cho trường hợp dữ liệu đổi sau khi tải. Hàm này cập nhật og:/twitter:/
     canonical theo SP đang xem, và chèn JSON-LD Product + BreadcrumbList
     để Google hiểu giá, tình trạng hàng, đường dẫn danh mục.
     SP giá 0 ("Liên hệ") không khai báo Offer giá — chỉ khai availability,
     tránh khai báo giá 0đ cho Google. */
  function upsertMeta(attr, key, content) {
    var sel = "meta[" + attr + '="' + key + '"]';
    var el = document.head && document.head.querySelector ? document.head.querySelector(sel) : null;
    if (!el) {
      el = document.createElement("meta");
      el.setAttribute(attr, key);
      if (document.head) document.head.appendChild(el);
    }
    el.setAttribute("content", content);
  }
  function upsertLink(rel, href) {
    var sel = 'link[rel="' + rel + '"]';
    var el = document.head && document.head.querySelector ? document.head.querySelector(sel) : null;
    if (!el) {
      el = document.createElement("link");
      el.setAttribute("rel", rel);
      if (document.head) document.head.appendChild(el);
    }
    el.setAttribute("href", href);
  }
  /* Bỏ hẳn thẻ meta — dùng khi giá trị TĨNH trong HTML không còn đúng với
     trang đang xem (thà thiếu còn hơn khai sai, xem og:image:width bên dưới). */
  function removeMeta(attr, key) {
    var sel = "meta[" + attr + '="' + key + '"]';
    var el = document.head && document.head.querySelector ? document.head.querySelector(sel) : null;
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }
  function upsertJsonLd(id, obj) {
    var el = document.getElementById(id);
    if (!el) {
      el = document.createElement("script");
      el.type = "application/ld+json";
      el.id = id;
      if (document.head) document.head.appendChild(el);
    }
    el.textContent = JSON.stringify(obj);
  }
  var SITE_ORIGIN = "https://dreamlandvn.com";
  function absProductUrl(p) {
    return SITE_ORIGIN + "/" + productUrl(p).replace(/^\.\//, "");
  }
  function absPageUrl(rel) {
    return SITE_ORIGIN + "/" + String(rel || "index.html").replace(/^\.\//, "");
  }
  /* canonical + og/twitter cho trang danh mục (1 file khuôn dùng chung cho
     128 URL ?cat=...). Không có hàm này thì cả 128 danh mục đều khai
     canonical về /danh-muc.html trần và Google gộp hết thành 1 trang —
     đúng lỗi làm 654 URL trong sitemap thành vô nghĩa.
     Trang tìm kiếm (?q=...) thì canonical về /danh-muc.html: kết quả tìm
     kiếm là nội dung động, không phải trang riêng cần index. */
  function setCategoryMeta(cat, pageTitle, pageLead) {
    /* Không có cat (trang "Tất cả sản phẩm") hoặc đang tìm kiếm (?q=):
       canonical về /danh-muc/ — trang đó TỒN TẠI thật (prerender sinh
       danh-muc/index.html). Trỏ về "danh-muc.html" là trỏ tới file khuôn
       không có nội dung tĩnh, còn /danh-muc/ có 48 thẻ + canonical riêng. */
    var canonical = cat ? categoryUrl(cat.id) : "danh-muc/";
    var url = absPageUrl(canonical);
    var ogImg = SITE_ORIGIN + "/assets/img/og-dreamlandvn.png";
    var title = pageTitle + " | DreamLand Điệp Xuân";

    /* ---------- KHÔNG ghi đè meta description trên trang ĐÃ prerender ----------
       Prerender viết description riêng cho từng danh mục, ví dụ:
         "Bộ sưu tập chính hãng DreamLand — 326 mẫu, giá niêm yết theo hãng.
          Nhắn Zalo đặt hàng tại showroom Đồng Hới, Quảng Bình."
       (120 ký tự — vừa khung mobile ~120, đủ tên + số mẫu + CTA + địa chỉ).
       Trước đây hàm này GHI ĐÈ bằng `pageLead` dài 202 ký tự → Google cắt
       giữa câu ở ~155 ký tự, mất phần CTA/địa chỉ. Đó là bug thật: bản tĩnh
       viết cho SEO tốt hơn nhưng bị JS phá ngay khi trang tải xong.
       Nay: nếu trang đã có meta description TĨNH (do prerender sinh) thì giữ
       nguyên. Chỉ tạo mới khi THIẾT THẬT (trang tìm kiếm ?q= không được
       prerender, hoặc bản build cũ thiếu thẻ). */
    var hasStaticDesc = false;
    try {
      var md = document.head && document.head.querySelector
        ? document.head.querySelector('meta[name="description"]')
        : null;
      hasStaticDesc = !!(md && String(md.getAttribute("content") || "").trim());
    } catch (e) { hasStaticDesc = false; }

    var desc = String(pageLead || "").slice(0, 300);
    if (!hasStaticDesc) {
      /* Trang tìm kiếm / trang không prerender: cần mô tả riêng. */
      upsertMeta("name", "description", desc);
    }
    upsertMeta("property", "og:title", title);
    if (!hasStaticDesc) upsertMeta("property", "og:description", desc);
    upsertMeta("property", "og:url", url);
    upsertMeta("property", "og:type", "website");
    upsertMeta("property", "og:image", ogImg);
    upsertMeta("name", "twitter:title", title);
    if (!hasStaticDesc) upsertMeta("name", "twitter:description", desc);
    upsertMeta("name", "twitter:image", ogImg);
    upsertLink("canonical", url);
  }
  function productDescriptionText(p, categories) {
    var d = cleanDescription(String(p.description || ""));
    if (d) return d.slice(0, 300);
    /* Không có mô tả: dựng câu tự nhiên từ danh mục + số lựa chọn. */
    var leaf = leafCategory(p, categories || []);
    var n = typeof p.variant_count === "number" ? p.variant_count : (p.variants || []).length;
    return (
      (leaf ? leaf.name + " chính hãng DreamLand. " : "") +
      "Giá niêm yết theo hãng" + (n > 1 ? ", " + n + " lựa chọn kích thước/loại bộ" : "") +
      ". Nhắn Zalo đặt hàng tại showroom Đồng Hới — Công ty TNHH Điệp Xuân."
    );
  }
  function setDetailMeta(data, p) {
    var url = absProductUrl(p);
    var title = p.name + " (" + (p.sku || p.id) + ") | DreamLand Điệp Xuân";
    var desc = productDescriptionText(p, data.categories);
    var cover = coverMedia(p);
    var coverUrl = cover && cover.src ? SITE_ORIGIN + "/" + String(cover.src).replace(/^\.\//, "") : "";
    /* Ảnh chia sẻ mạng xã hội (Zalo/Facebook) phải là định dạng phổ thông và
       ĐÚNG kích thước đã khai. Ảnh bìa sản phẩm là WebP 1200×1200/1798 —
       Zalo/Facebook đọc WebP rất kém, và khai width=1200/height=630 cho một
       ảnh 1200×1798 là sai sự thật. Nên: ảnh bìa dùng cho og:image chỉ khi
       là JPG/PNG (khi đó bỏ width/height tĩnh vì không biết chắc kích thước);
       còn WebP thì dùng ảnh chia sẻ chung 1200×630 đã tạo sẵn.
       JSON-LD `image` thì vẫn dùng ảnh bìa thật — Google đọc WebP tốt. */
    var coverIsShareable = /\.(jpe?g|png)$/i.test(coverUrl);
    var ogImage = coverIsShareable ? coverUrl : SITE_ORIGIN + "/assets/img/og-dreamlandvn.png";
    var ldImage = coverUrl || SITE_ORIGIN + "/assets/img/og-dreamlandvn.png";

    /* meta name="description" là thẻ Google ĐỌC để làm snippet (khác
       og:description chỉ dùng cho mạng xã hội) — phải cập nhật cùng. */
    upsertMeta("name", "description", desc);
    upsertMeta("property", "og:title", title);
    upsertMeta("property", "og:description", desc);
    upsertMeta("property", "og:url", url);
    upsertMeta("property", "og:type", "product");
    upsertMeta("property", "og:image", ogImage);
    if (coverIsShareable) {
      removeMeta("property", "og:image:width");
      removeMeta("property", "og:image:height");
    }
    upsertMeta("name", "twitter:title", title);
    upsertMeta("name", "twitter:description", desc);
    upsertMeta("name", "twitter:image", ogImage);
    upsertLink("canonical", url);

    /* JSON-LD Product. `price` phải khớp ĐÚNG giá đang hiển thị trên trang
       (displayPriceAmount = giá gốc khi có giảm giá), nếu lệch Google sẽ
       gắn cờ "giá không khớp". Giá 0 ("Liên hệ") thì KHÔNG khai price —
       tránh Google hiểu là 0đ. */
    var dv = defaultVariant(p);
    var offerPrice = displayPriceAmount(dv, displayPriceOfProduct(p));
    if (!(offerPrice > 0)) offerPrice = null;
    /* `variants` rỗng là bình thường với bản nhẹ catalog.json (dùng khi file
       data/product/<id>.json lỗi mạng): khi đó KHÔNG có biến thể nào để nói
       hết hàng, phải dựa vào p.status. Trước đây [].every(...) === true làm
       mọi SP thành OutOfStock ở đúng nhánh fallback này. */
    var vs = p.variants || [];
    var inStock = !isOOS(p) && (vs.length === 0 || vs.some(function (v) { return v.status !== "out_of_stock"; }));
    var product = {
      "@context": "https://schema.org",
      "@type": "Product",
      "name": p.name,
      "sku": p.sku || p.id,
      "url": url,
      "description": desc,
      "image": ldImage,
      "brand": { "@type": "Brand", "name": "DreamLand" }
    };
    /* offers CHỈ được tạo khi có giá thật.
       Sự cố thật (Search Console, 12/2026): 71 SP "Liên hệ" sinh `offers`
       thiếu `price` → Google báo CRITICAL "Either price or priceSpecification
       should be specified (in offers)" cho toàn site, làm mất rich snippet
       Merchant listing.
       Schema.org cho phép Product KHÔNG có offers — đó là cách đúng để nói
       "chưa công bố giá". KHÔNG khai price: 0 (Google coi là sai dữ liệu) và
       KHÔNG dùng AggregateOffer (sẽ hiển thị khoảng giá không đúng với
       chính sách "Liên hệ" của shop).
       Thà mất rich snippet giá của 71 trang còn hơn 1 lỗi critical áp lên
       toàn bộ 516 trang sản phẩm. */
    var sellerName = data.site && data.site.distributor ? data.site.distributor : "Công ty TNHH Điệp Xuân";
    if (offerPrice != null) {
      /* Neo vào NĂM thay vì ngày hiện tại: trước đây tính bằng Date.now()
         nên mỗi ngày prerender sinh giá trị khác → `prerender --check` lệch
         445 file (đã gặp thật). Nay ổn định trong suốt 1 năm.
         validFrom + priceValidUntil: Google Merchant khuyến nghị cả 2; thiếu
         validFrom là cảnh báo non-critical (không chặn hiển thị). */
      var y = new Date().getUTCFullYear();
      product.offers = {
        "@type": "Offer",
        "url": url,
        "availability": inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        "itemCondition": "https://schema.org/NewCondition",
        "priceCurrency": "VND",
        "price": offerPrice,
        "validFrom": y + "-01-01",
        "priceValidUntil": y + "-12-31",
        "seller": { "@type": "Organization", "name": sellerName }
      };
    }
    upsertJsonLd("ld-product", product);

    /* BreadcrumbList: Trang chủ / nhóm gốc / danh mục lá / sản phẩm. */
    var leafCat = leafCategory(p, data.categories);
    var rootCat = leafCat ? rootCategoryOf(leafCat, data.categories) : null;
    var items = [{ "@type": "ListItem", "position": 1, "name": "Trang chủ", "item": SITE_ORIGIN + "/" }];
    if (rootCat) items.push({ "@type": "ListItem", "position": items.length + 1, "name": rootCat.name, "item": SITE_ORIGIN + "/" + categoryUrl(rootCat.id).replace(/^\.\//, "") });
    if (leafCat && (!rootCat || leafCat.id !== rootCat.id)) items.push({ "@type": "ListItem", "position": items.length + 1, "name": leafCat.name, "item": SITE_ORIGIN + "/" + categoryUrl(leafCat.id).replace(/^\.\//, "") });
    items.push({ "@type": "ListItem", "position": items.length + 1, "name": p.name });
    upsertJsonLd("ld-breadcrumb", { "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": items });
  }

  function renderDetail(data, p) {
    var site = data.site;
    var box = document.getElementById("product-detail");
    document.title = p.name + " (" + (p.sku || p.id) + ") | DreamLand Điệp Xuân";
    setDetailMeta(data, p);

    var variants = p.variants || [];
    var axes = variantAxes(p);
    var otherAxis = axes.otherAxis;
    var selected = defaultVariant(p) || variants[0];
    var state = {
      size: selected ? selected.size : null,
      other: selected && otherAxis ? otherValueOf(selected, otherAxis.name) : null
    };
    function currentVariant() {
      return matchVariant(variants, state.size, state.other, otherAxis ? otherAxis.name : null) || selected;
    }

    /* Breadcrumb: Trang chủ / nhóm gốc / danh mục lá / tên sản phẩm. */
    var leaf = leafCategory(p, data.categories);
    var root = leaf ? rootCategoryOf(leaf, data.categories) : null;
    var crumbEl = document.getElementById("breadcrumb-detail");
    if (crumbEl) {
      var crumb = '<a href="index.html">Trang chủ</a>';
      if (root) crumb += ' / <a href="' + esc(categoryUrl(root.id)) + '">' + esc(root.name) + "</a>";
      if (leaf && leaf.id !== (root && root.id)) crumb += ' / <a href="' + esc(categoryUrl(leaf.id)) + '">' + esc(leaf.name) + "</a>";
      crumb += " / " + esc(p.name);
      crumbEl.innerHTML = crumb;
    }

    var media = p.media || [];
    var coverM = coverMedia(p);
    /* Thư viện ảnh sản phẩm: nút Trước/Sau, bấm ảnh chính để xem lớn
       (lightbox tự viết, không framework), dải ảnh nhỏ trượt ngang.
       Sản phẩm không có ảnh thì hiện placeholder, không có nút
       chuyển ảnh hay xem lớn. galIndex là ảnh đang xem (0 = ảnh bìa). */
    var galIndex = 0;
    function galCount() { return media.length; }
    function galleryInner() {
      if (!galCount()) {
        return (
          '<div class="main-wrap">' +
          imgHTML(null, p.name + " — " + (p.sku || p.id), ' class="main-img"') +
          "</div>"
        );
      }
      var m = media[galIndex] || coverM;
      var nav = galCount() > 1
        ? '<button type="button" class="gal-nav gal-prev" data-gal="prev" aria-label="Ảnh trước">‹</button>' +
          '<button type="button" class="gal-nav gal-next" data-gal="next" aria-label="Ảnh sau">›</button>' +
          '<span class="gal-count">' + (galIndex + 1) + " / " + galCount() + "</span>"
        : "";
      /* Nền mờ cùng ảnh (xem CSS .gallery .main-wrap::before). Ảnh chữ nhật
         hiển thị `contain` nên thừa 2 bên — nền mờ lấp khoảng trống.
         `--main-cover` chỉ là URL, dùng lại ảnh đã cache, 0 request thêm. */
      var coverCss = m && localSrc(m) ? ' style="--main-cover:url(' + esc(absAssetUrl(sizedSrc(m, "-800"))) + ')"' : "";
      return (
        '<div class="main-wrap"' + coverCss + '>' +
        '<button type="button" class="main-btn" data-gal="zoom" aria-label="Bấm để xem ảnh lớn">' +
        imgHTML(m, p.name + " — " + (p.sku || p.id), ' id="main-img" class="main-img" data-full="' + esc(localSrc(m)) + '"', "main") +
        "</button>" +
        nav +
        "</div>" +
        (galCount() > 1
          ? '<div class="thumbs">' +
            media.map(function (x, i) {
              return (
                '<button type="button" data-gal-idx="' + i + '" class="' + (i === galIndex ? "active" : "") + '" aria-label="Ảnh ' + (i + 1) + '">' +
                imgHTML(x, "", ' loading="lazy"', "thumb") + "</button>"
              );
            }).join("") +
            "</div>"
          : "")
      );
    }
    function showImage(i) {
      var n = galCount();
      if (!n) return;
      galIndex = ((i % n) + n) % n;
      var gal = document.getElementById("gallery");
      if (gal) {
        gal.innerHTML = galleryInner();
        bindImageFallbacks(gal);
        var active = gal.querySelector(".thumbs button.active");
        if (active && active.scrollIntoView) active.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
    /* Xem ảnh lớn: lớp phủ toàn màn hình với ảnh hiện tại, nút Trước/Sau,
       nút đóng, bấm ra nền thì đóng, Esc / phím mũi tên cũng dùng được. */
    var lbKeyOn = false;
    function lightboxHTML() {
      var m = media[galIndex] || coverM;
      return (
        '<button type="button" class="lb-close" data-lb="close" aria-label="Đóng">×</button>' +
        '<button type="button" class="lb-nav lb-prev" data-lb="prev" aria-label="Ảnh trước">‹</button>' +
        imgHTML(m, p.name + " — " + (p.sku || p.id), ' class="lb-img"') +
        '<button type="button" class="lb-nav lb-next" data-lb="next" aria-label="Ảnh sau">›</button>' +
        '<span class="lb-count">' + (galIndex + 1) + " / " + galCount() + "</span>"
      );
    }
    function refreshLightbox() {
      var lb = document.getElementById("lightbox");
      if (lb) {
        lb.innerHTML = lightboxHTML();
        bindImageFallbacks(lb);
      }
    }
    /* Giữ Tab TRONG lightbox (focus trap).
       Đo thực tế trước khi có bước này: mở lightbox rồi Tab 6 lần →
       skip-link, brand, input, nav — focus đi lòng vòng phía sau lớp che,
       không phần tử nào trong dialog. Screen reader + người dùng bàn phím
       không biết dialog đang mở.
       Kỹ thuật: lấy danh sách nút focus được trong dialog; Tab ở phần tử
       CUỐI → quay về ĐẦU; Shift+Tab ở ĐẦU → nhảy về CUỐI. */
    function lbFocusables() {
      var lb = document.getElementById("lightbox");
      if (!lb || !lb.querySelectorAll) return [];
      return Array.prototype.slice.call(lb.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])"))
        .filter(function (el) { return !el.disabled && el.offsetParent !== null; });
    }
    function onLbKey(e) {
      if (!e) return;
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft") { showImage(galIndex - 1); refreshLightbox(); }
      else if (e.key === "ArrowRight") { showImage(galIndex + 1); refreshLightbox(); }
      else if (e.key === "Tab") {
        var f = lbFocusables();
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        var active = document.activeElement;
        if (e.shiftKey && (active === first || active === document.getElementById("lightbox"))) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault(); first.focus();
        }
      }
    }
    /* Trả focus về nút đã mở lightbox (a11y).
       Không có bước này: đóng lightbox bằng Esc → focus rơi về <body>,
       người dùng bàn phím mất chỗ, phải Tab lại từ đầu trang. */
    var lbReturnFocus = null;
    function closeLightbox() {
      var lb = document.getElementById("lightbox");
      if (lb && lb.parentNode && lb.parentNode.removeChild) lb.parentNode.removeChild(lb);
      if (lbKeyOn && document.removeEventListener) {
        document.removeEventListener("keydown", onLbKey);
        lbKeyOn = false;
      }
      /* Trả focus về nút mở. `isConnected` kiểm phần tử còn trong DOM —
         SPA nav có thể đã thay <main> trong lúc lightbox mở. */
      if (lbReturnFocus && lbReturnFocus.isConnected !== false) {
        try { lbReturnFocus.focus(); } catch (e) {}
      }
      lbReturnFocus = null;
    }
    function openLightbox() {
      if (!galCount()) return;
      var body = document.body;
      if (!body || !body.appendChild || !document.createElement) return;
      closeLightbox();
      var lb = document.createElement("div");
      lb.className = "lightbox";
      lb.setAttribute("id", "lightbox");
      lb.setAttribute("role", "dialog");
      lb.setAttribute("aria-label", "Xem ảnh lớn");
      /* tabindex=-1 để focus được bằng JS mà không thêm vào thứ tự Tab. */
      lb.setAttribute("tabindex", "-1");
      lb.innerHTML = lightboxHTML();
      bindImageFallbacks(lb);
      lb.addEventListener("click", function (e) {
        var t = e.target && e.target.closest ? e.target.closest("[data-lb]") : null;
        if (!t) {
          if (e.target === lb) closeLightbox();
          return;
        }
        var a = t.getAttribute("data-lb");
        if (a === "close") closeLightbox();
        else if (a === "prev") { showImage(galIndex - 1); refreshLightbox(); }
        else if (a === "next") { showImage(galIndex + 1); refreshLightbox(); }
      });
      /* Lưu nút đã mở để trả focus khi đóng. */
      lbReturnFocus = document.activeElement && document.activeElement !== document.body
        ? document.activeElement
        : document.querySelector(".main-btn");
      body.appendChild(lb);
      /* Đưa focus VÀO lightbox. Không có bước này: Tab vẫn đi qua các link
         của trang phía sau (đo thực tế: Tab 6 lần → skip-link, brand, input,
         nav — KHÔNG phần tử nào trong lightbox), screen reader không biết
         dialog đã mở. */
      try { lb.focus({ preventScroll: true }); } catch (e) { try { lb.focus(); } catch (e2) {} }
      if (document.addEventListener) {
        document.addEventListener("keydown", onLbKey);
        lbKeyOn = true;
      }
    }

    function renderInfo() {
      var v = currentVariant();
      /* Giá hiển thị là giá gốc của biến thể đang chọn; giá 0 hiện
         "Liên hệ". */
      var price = displayPriceAmount(v, displayPriceOfProduct(p));
      var oos = isOOS(p);
      var attrs = p.attributes || {};
      var sizesText = axes.sizes.length ? axes.sizes.join(" · ") : null;
      var specRows = [
        ["Mã sản phẩm", esc(p.sku || p.id)],
        ["Danh mục", leaf ? '<a href="' + esc(categoryUrl(leaf.id)) + '">' + esc(leaf.name) + "</a>" : '<span class="missing">chưa có trên nguồn</span>'],
        ["Kích thước", sizesText ? esc(sizesText) : '<span class="missing">chưa có trên nguồn</span>'],
        ["Chất liệu", attrs.material ? esc(attrs.material) : '<span class="missing">N/A</span>'],
        ["Màu sắc", (attrs.colors || []).length ? esc(attrs.colors.join(" / ")) : '<span class="missing">chưa có trên nguồn</span>'],
        ["Họa tiết", attrs.pattern_type ? esc(attrs.pattern_type + (attrs.pattern ? " — " + attrs.pattern : "")) : '<span class="missing">chưa có trên nguồn</span>'],
        ["Xuất xứ", attrs.origin ? esc(attrs.origin) : '<span class="missing">chưa có trên nguồn</span>']
      ].map(function (r) {
        return "<tr><th>" + r[0] + "</th><td>" + r[1] + "</td></tr>";
      }).join("");

      /* Hàng chọn biến thể: mỗi trục có giá trị thật mới hiện.
         Nút nào không có biến thể đi kèm lựa chọn trục kia thì mờ
         (disabled) để khách không chọn phải tổ hợp không bán. */
      var pickerHTML = "";
      if (otherAxis && axes.otherVals.length > 1) {
        var otherBtns = axes.otherVals.map(function (ov) {
          var ok = hasVariantFor(variants, state.size, ov, otherAxis.name);
          /* aria-pressed: screen reader đọc được nút nào ĐANG CHỌN. Trước
             đây chỉ thêm class .active — chỉ người nhìn thấy màu mới biết. */
          return '<button type="button" class="opt' + (ov === state.other ? " active" : "") + '" aria-pressed="' + (ov === state.other ? "true" : "false") + '" data-other="' + esc(ov) + '"' + (ok ? "" : " disabled") + ">" + esc(ov) + "</button>";
        }).join("");
        pickerHTML += '<h3>Chọn ' + esc(otherAxis.name.toLowerCase()) + '</h3><div class="opt-row" id="other-picker">' + otherBtns + "</div>";
      }
      if (axes.sizes.length > 1) {
        var sizeBtns = axes.sizes.map(function (s) {
          var ok = hasVariantFor(variants, s, state.other, otherAxis ? otherAxis.name : null);
          return '<button type="button" class="opt' + (s === state.size ? " active" : "") + '" aria-pressed="' + (s === state.size ? "true" : "false") + '" data-size="' + esc(s) + '"' + (ok ? "" : " disabled") + ">" + esc(s) + "</button>";
        }).join("");
        pickerHTML += '<h3>Chọn kích thước</h3><div class="opt-row" id="size-picker">' + sizeBtns + "</div>";
      }
      var tableHTML = "";
      if (variants.length > 1) {
        var headCells = "";
        if (otherAxis) headCells += "<th>" + esc(otherAxis.name) + "</th>";
        headCells += "<th>Kích thước</th><th>Giá gốc</th>";
        var tableRows = variants.map(function (x) {
          var cur = v && x.sku === v.sku && x.set_type === v.set_type && x.size === v.size;
          var cells = "";
          if (otherAxis) cells += "<td>" + esc(otherValueOf(x, otherAxis.name) || "—") + "</td>";
          cells += "<td>" + esc(x.size || "—") + "</td><td>" + esc(priceText(displayPriceAmount(x, null))) + "</td>";
          return '<tr class="' + (cur ? "current" : "") + '">' + cells + "</tr>";
        }).join("");
        tableHTML = "<h3>Bảng giá theo biến thể</h3>" +
          '<table class="price-table"><thead><tr>' + headCells + "</tr></thead><tbody>" + tableRows + "</tbody></table>";
      }

      var desc = cleanDescription(p.description);

      return (
        '<div class="detail-info">' +
        '<h1>' + esc(p.name) + "</h1>" +
        '<p class="sku">Mã: ' + esc(p.sku || p.id) + (v && v.sku && v.sku !== (p.sku || p.id) ? " · Biến thể: " + esc(v.sku) : "") + "</p>" +
        (oos
          ? '<span class="stock-note oos">Hết hàng — nhắn Zalo để hỏi khi nào có hàng</span>'
          : '<span class="stock-note in">Còn hàng</span>') +
        '<p class="detail-price">' + esc(priceText(price)) + "</p>" +
        (pickerHTML ? '<div class="variant-box">' + pickerHTML + "</div>" : "") +
        '<div class="detail-cta">' +
        zaloButtonsHTML(site, p, v) +
        '<a class="btn btn-call" data-hotline href="tel:">Gọi showroom</a>' +
        "</div>" +
        '<table class="spec">' + specRows + "</table>" +
        (desc ? '<h3>Mô tả</h3><p class="desc">' + esc(desc) + "</p>" : '<h3>Mô tả</h3><p class="desc muted">Sản phẩm chưa có mô tả trên nguồn.</p>') +
        tableHTML +
        "</div>"
      );
    }
    /* Khối "Sản phẩm liên quan" — render riêng để gắn vào #related-mount.
       Có header 2 phần (tiêu đề + "Xem tất cả") để khách đi tiếp sang danh mục
       khi không ưng SP nào — everon cũng làm vậy. */
    function relatedHTML(p, data) {
      var rel = relatedProducts(p, data);
      if (!rel.length) return "";
      var catId = (p.category_ids || [])[0];
      var more = catId ? '<a class="more" href="' + esc(categoryUrl(catId)) + '">Xem tất cả →</a>' : "";
      return '<section class="section related" aria-labelledby="related-title">' +
        '<div class="section-head"><h2 id="related-title">Sản phẩm liên quan</h2>' + more + "</div>" +
        '<div class="grid">' + rel.map(function (rp) { return cardHTML(rp, data.site, data.categories); }).join("\n") + "</div></section>";
    }
    /* 4 SP, bù 3 tầng — dùng CÂY danh mục của dreamland (everon phẳng nên họ
       dùng `group`):
         1. Cùng danh mục LÁ (chính xác nhất)
         2. Thiếu thì bù cùng danh mục GỐC (cùng nhóm lớn)
         3. Vẫn thiếu thì bù SP CÙNG TẦM GIÁ ±30% — cải tiến so với everon:
            SP cùng tầm tiền dễ được khách cân nhắc hơn SP ngẫu nhiên khác nhóm.
       Sắp theo tên để prerender --check ổn định (deterministic). */
    function relatedProducts(p, data) {
      var all = data.products || [];
      var byName = function (a, b) { return a.name < b.name ? -1 : 1; };
      var picked = [];
      var push = function (list, n) {
        for (var i = 0; i < list.length && picked.length < n; i++) {
          if (list[i].id !== p.id && picked.indexOf(list[i]) === -1) picked.push(list[i]);
        }
      };
      /* Tầng 1: cùng danh mục lá. */
      var leafCat = leafCategory(p, data.categories);
      if (leafCat) {
        push(all.filter(function (x) {
          return (x.category_ids || []).indexOf(leafCat.id) !== -1;
        }).sort(byName), 4);
      }
      /* Tầng 2: cùng danh mục gốc. */
      if (picked.length < 4 && leafCat) {
        var root = rootCategoryOf(leafCat, data.categories);
        if (root && root.id !== leafCat.id) {
          push(all.filter(function (x) {
            return (x.category_ids || []).indexOf(root.id) !== -1;
          }).sort(byName), 4);
        }
      }
      /* Tầng 3: cùng tầm giá ±30% (bỏ SP "Liên hệ" vì giá 0). */
      if (picked.length < 4) {
        var base = displayPriceOfProduct(p);
        if (base && base > 0) {
          var lo = base * 0.7;
          var hi = base * 1.3;
          push(all.filter(function (x) {
            var px = displayPriceOfProduct(x);
            return px && px >= lo && px <= hi;
          }).sort(function (a, b) {
            var da = Math.abs(displayPriceOfProduct(a) - base);
            var db = Math.abs(displayPriceOfProduct(b) - base);
            return da === db ? byName(a, b) : da - db;
          }), 4);
        }
      }
      return picked;
    }

    box.innerHTML = '<div class="gallery" id="gallery">' + galleryInner() + '</div>' + '<div id="detail-info-wrap">' + renderInfo() + "</div>";
    /* Gắn "Sản phẩm liên quan" vào #related-mount (NGOÀI .detail) — xem
       comment trong page-detail.html. Cách everon làm, đã sửa đúng 2 lỗi
       tương tự (grid 2 cột + gallery sticky đè). */
    var relatedBox = document.getElementById("related-mount");
    if (relatedBox) relatedBox.innerHTML = relatedHTML(p, data);
    bindImageFallbacks(box);
    bindSite(site);

    box.addEventListener("click", function (e) {
      var t = e.target;
      /* Thư viện ảnh: nút Trước/Sau / xem lớn / chọn ảnh nhỏ. */
      var galBtn = t && t.closest ? t.closest("[data-gal]") : null;
      if (galBtn) {
        var g = galBtn.getAttribute("data-gal");
        if (g === "prev") showImage(galIndex - 1);
        else if (g === "next") showImage(galIndex + 1);
        else if (g === "zoom") openLightbox();
        return;
      }
      var thumbBtn = t && t.closest ? t.closest("[data-gal-idx]") : null;
      if (thumbBtn) {
        showImage(parseInt(thumbBtn.getAttribute("data-gal-idx"), 10) || 0);
        return;
      }
      var otherBtn = e.target.closest("[data-other]");
      var sizeBtn = e.target.closest("[data-size]");
      if (otherBtn) {
        state.other = otherBtn.getAttribute("data-other");
        if (!hasVariantFor(variants, state.size, state.other, otherAxis.name)) {
          var first = variants.find(function (x) { return otherValueOf(x, otherAxis.name) === state.other; });
          state.size = first ? first.size : state.size;
        }
      } else if (sizeBtn) {
        state.size = sizeBtn.getAttribute("data-size");
        if (otherAxis && !hasVariantFor(variants, state.size, state.other, otherAxis.name)) {
          var firstO = variants.find(function (x) { return x.size === state.size; });
          state.other = firstO ? otherValueOf(firstO, otherAxis.name) : state.other;
        }
      } else {
        return;
      }
      var wrap = document.getElementById("detail-info-wrap");
      if (wrap) wrap.innerHTML = renderInfo();
      bindSite(site);
    });
  }

  /* ---------- khởi động ---------- */
  /* bootPage() tách riêng để router (Phase 2) gọi lại được sau mỗi lần
     chuyển trang mà không reload. */
  function bootPage(data, page) {
    bindSite(data.site);
    renderNavMenu(data.categories);
    if (page === "home") initHome(data);
    else if (page === "category") initCategory(data);
    else if (page === "detail") initDetail(data);
  }
  function init() {
    var page = document.body ? document.body.getAttribute("data-page") : null;
    setNavActive(page);
    bindNavMenu();
    mountContactFab();
    /* Trang chính sách: HTML đã đủ nội dung, chỉ cần shell (site + menu)
       — không tải catalog 20 KB không dùng tới. */
    var loader = page === "policy" ? loadShell : loadData;
    loader()
      .then(function (data) {
        bootPage(data, page);
      })
      .catch(function (err) {
        var el = document.getElementById("load-error");
        if (el) {
          el.style.display = "block";
          el.textContent = "Không tải được dữ liệu sản phẩm. Vui lòng thử tải lại trang hoặc nhắn Zalo cho showroom.";
        }
        if (window.console) console.error(err);
      });
  }
  /* Router gọi sau mỗi lần chuyển trang: đóng drawer mobile + panel dropdown
     nếu đang mở. Không có bước này, bấm link trong menu mobile khiến trang
     mới bị drawer che và body.overflow="hidden" khoá cuộn (đo thực tế:
     nav-open=true, overflow=hidden sau khi điều hướng). */
  function closeDrawerIfOpen() {
    if (closeDrawerFn) closeDrawerFn();
  }

  /* Router gọi lại sau mỗi lần hoán đổi <main>: body[data-page] đã được
     router cập nhật, cache dữ liệu còn nguyên (cache var ở trên) nên không
     fetch lại lần 2. */
  function reboot() {
    var page = document.body ? document.body.getAttribute("data-page") : null;
    setNavActive(page);
    bindNavMenu();
    mountContactFab();
    var loader = page === "policy" ? loadShell : loadData;
    loader()
      .then(function (data) {
        /* Hoán đổi <main> làm mất listener gắn vào phần tử cũ; bindNavMenu
           ở trên đã gắn lại cho các phần tử mới (header có thể bị thay). */
        bootPage(data, page);
      })
      .catch(function (err) {
        var el = document.getElementById("load-error");
        if (el) {
          el.style.display = "block";
          el.textContent = "Không tải được dữ liệu sản phẩm. Vui lòng thử tải lại trang hoặc nhắn Zalo cho showroom.";
        }
        if (window.console) console.error(err);
      });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  /* API phục vụ kiểm thử (không dùng trong giao diện). */
  window.DreamLandUI = {
    cleanDescription: cleanDescription,
    reboot: reboot,
    closeDrawerIfOpen: closeDrawerIfOpen,
    bootPage: bootPage,
    loadData: loadData,
    loadShell: loadShell,
    norm: norm,
    vnd: vnd,
    priceText: priceText,
    defaultVariant: defaultVariant,
    displayPriceOfProduct: displayPriceOfProduct,
    displayPriceAmount: displayPriceAmount,
    locationsHTML: locationsHTML,
    onImgError: onImgError,
    localSrc: localSrc,
    fallbackSrc: fallbackSrc,
    variantAxes: variantAxes,
    matchVariant: matchVariant,
    contactFabHTML: contactFabHTML,
    findProduct: findProduct,
    productsInCategory: productsInCategory,
    subtreeIds: subtreeIds,
    PLACEHOLDER: PLACEHOLDER
  };
})();
