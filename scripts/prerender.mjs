// scripts/prerender.mjs — sinh HTML TĨNH cho từng sản phẩm và danh mục.
//
// Chạy: node scripts/prerender.mjs            (ghi đè /san-pham/<id>/index.html …)
//       node scripts/prerender.mjs --check    (chỉ so, exit 1 nếu lệch)
//
// Vì sao cần: trang chi tiết hiện là 1 file khuôn san-pham.html?sku=… và TOÀN
// BỘ nội dung do app.js dựng sau khi tải. Googlebot không chạy JS sẽ thấy
// trang rỗng — 516 sản phẩm không có gì để index. Prerender ghi sẵn HTML thật
// (tên, giá, biến thể, ảnh, mô tả, JSON-LD) vào /san-pham/<id>/index.html.
//
// Cách làm: dùng CHÍNH app.js trong một DOM shim tối giản (cùng lớp shim mà
// scripts/check.mjs đang dùng để test) — không thêm dependency, không cần
// Chrome headless. Nhờ vậy HTML sinh ra luôn khớp với thứ app.js render.
//
// Đánh đổi có chủ ý:
//   - Trang sản phẩm: render ĐẦY ĐỦ (mỗi SP 1 trang riêng, ~10 KB).
//   - Trang danh mục: render META + N thẻ đầu (CATEGORY_CARDS). Danh mục lớn
//     nhất có 326 SP × ~690 B/thẻ = 221 KB HTML — nhồi hết sẽ phình trang và
//     chậm first paint. Phần còn lại app.js render tiếp ngay sau khi hydrate,
//     và HTML tĩnh vẫn đủ để Google thấy danh mục + các SP tiêu biểu.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, rmSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = resolve(join(dirname(fileURLToPath(import.meta.url)), ".."));
/* Mô hình src/ (nguồn) ↔ docs/ (output). Template + app.js đọc từ src/;
   645 trang sinh ra ghi vào docs/ (GitHub Pages phục vụ từ /docs). */
const SRC = join(root, "src");
const DOCS = join(root, "docs");
const CHECK_ONLY = process.argv.includes("--check");

/* Số thẻ sản phẩm render sẵn trong trang danh mục. */
const CATEGORY_CARDS = 48;

const SITE_ORIGIN = "https://dreamlandvn.com";

const products = JSON.parse(readFileSync(join(SRC, "data/products.json"), "utf8"));
const catalog = JSON.parse(readFileSync(join(DOCS, "data/catalog.json"), "utf8"));
const categories = JSON.parse(readFileSync(join(SRC, "data/categories.json"), "utf8")).categories;
const siteJson = JSON.parse(readFileSync(join(SRC, "data/site.json"), "utf8"));

/* ---------- template: đọc từ src/templates/ ----------
   Trước đây 2 khuôn nằm ở src/*.html và được build chép ra docs/, nên tồn
   tại 2 URL khuôn rỗng (phải noindex để Google không index). Nay chuyển hẳn
   vào src/templates/ — KHÔNG publish, URL cũ ?sku=/?cat= trả 404.
   Đổi này kéo theo 2 việc phải làm ở đây:
     1. KHÔNG còn noindex để strip (template không có meta robots nữa).
     2. Template trong src/ CHƯA có ?v=<content-hash> — build.mjs mới gắn khi
        ghi ra docs/. Nên prerender phải tự gắn, nếu không 645 trang sẽ tải
        CSS/JS cũ tới 4 giờ sau deploy (đúng lý do cache-bust tồn tại).
   Ràng buộc thứ tự: prerender.mjs vẫn PHẢI chạy SAU build.mjs, vì cần
   docs/data/catalog.json + docs/assets/* (bản đã versioned) để render. */
/* shell.js cũng cần ?v= — 9 trang policy nạp nó thay app.js. */
const ASSET_RE = /((?:src|href)=")(assets\/(?:css|js)\/[^"?]+)(")/g;
function versionAssets(html) {
  return html.replace(ASSET_RE, (m, pre, rel, post) =>
    pre + rel + "?v=" + createHash("sha1").update(readFileSync(join(SRC, rel))).digest("hex").slice(0, 10) + post
  );
}
/* Template trong src/ còn 2 marker `<!-- @include header|footer -->` —
   build.mjs mới thay chúng khi ghi ra docs/. Vì nay prerender đọc thẳng từ
   src/, phải tự chạy include (nếu không 645 trang mất header/footer).
   Sự cố thật khi chuyển template ra khỏi docs/: 644 trang thiếu header. */
const layout = await import("file://" + join(SRC, "templates", "layout.mjs").replace(/\\/g, "/"));
/* Skip link + id cho <main> — PHẢI GIỐNG build.mjs, nếu không 646 trang
   prerender thiếu skip link (a11y không nhất quán giữa các trang).
   Người dùng bàn phím phải Tab qua ~20 link menu trước khi tới nội dung. */
const SKIP_LINK = '<a class="skip-link" href="#main">Bỏ qua điều hướng</a>';
function applyIncludes(html) {
  let out = html
    .replace(/<!--\s*@include header\s*-->/g, layout.HEADER)
    .replace(/<!--\s*@include footer404\s*-->/g, layout.FOOTER_404)
    .replace(/<!--\s*@include footer\s*-->/g, layout.FOOTER);
  out = out.replace(/(<body[^>]*>)/, "$1" + SKIP_LINK);
  out = out.replace(/<main(?![^>]*\bid=)([^>]*)>/, '<main id="main"$1>');
  return out;
}
const TEMPLATE_DETAIL = versionAssets(applyIncludes(readFileSync(join(SRC, "templates/page-detail.html"), "utf8")));
const TEMPLATE_CATEGORY = versionAssets(applyIncludes(readFileSync(join(SRC, "templates/page-category.html"), "utf8")));

/* ---------- DOM shim tối giản ---------- */
/* Bắt chước đủ để app.js chạy: innerHTML lưu chuỗi, getElementById trả
   element ổn định, querySelectorAll trả vài phần tử giả (chỉ dùng để gắn
   event), head ghi lại meta do app.js tạo (canonical/og/JSON-LD). */
class El {
  constructor(tag) {
    this.tagName = (tag || "div").toUpperCase();
    this._handlers = {};
    this.style = {};
    this.dataset = {};
    this._cs = new Set();
    this.classList = {
      add: (c) => this._cs.add(c),
      remove: (c) => this._cs.delete(c),
      contains: (c) => this._cs.has(c)
    };
    this._innerHTML = "";
    this.textContent = "";
    this.value = "";
    this._attrs = {};
    this.children = [];
  }
  get innerHTML() { return this._innerHTML; }
  set innerHTML(v) { this._innerHTML = String(v); }
  /* insertAdjacentHTML: app.js dùng để NỐI thêm thẻ (load bất tận render
     từng trang 24 thẻ). Shim chỉ cần cộng chuỗi — đúng ngữ nghĩa
     "beforeend" mà code dùng. Thiếu hàm này thì prerender crash ở
     renderPage() với 645 trang. */
  insertAdjacentHTML(pos, html) {
    if (pos === "beforeend" || pos === "beforeEnd") this._innerHTML += String(html);
    else if (pos === "afterbegin" || pos === "afterBegin") this._innerHTML = String(html) + this._innerHTML;
    else this._innerHTML += String(html);
  }
  addEventListener(t, fn) { (this._handlers[t] = this._handlers[t] || []).push(fn); }
  dispatch(t, ev) { (this._handlers[t] || []).forEach((fn) => fn(ev || { target: this })); }
  querySelector() { return new El("div"); }
  querySelectorAll() { return []; }
  setAttribute(k, v) { this._attrs[k] = String(v); }
  getAttribute(k) { return this._attrs[k] ?? null; }
  removeAttribute(k) { delete this._attrs[k]; }
  closest() { return null; }
  appendChild(c) { this.children.push(c); return c; }
  removeChild(c) {
    const i = this.children.indexOf(c);
    if (i !== -1) this.children.splice(i, 1);
    return c;
  }
}

function makeHead() {
  const kids = [];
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
    }
  };
  return head;
}

/* Chạy app.js cho 1 trang, trả về registry element + head + title. */
function renderPage({ page, path, search, template }) {
  const byId = {};
  /* Tập id có thật trong template — getElementById chỉ trả element cho
     những id này, còn lại là null (giống DOM thật). */
  const ids = new Set([...String(template).matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const head = makeHead();
  const doc = {
    readyState: "loading",
    title: "",
    body: { getAttribute: (k) => (k === "data-page" ? page : null) },
    _ids: ids,
    _domHandlers: {},
    head,
    addEventListener(t, fn) { (this._domHandlers[t] = this._domHandlers[t] || []).push(fn); },
    /* Trả null cho id KHÔNG có trong template — app.js dựa vào đó để biết
       cần createElement + appendChild (upsertJsonLd). Nếu luôn trả element
       mới thì JSON-LD Product không bao giờ được gắn vào head.
       byId giữ các element thật đã lấy (để ghi lại nội dung sau render). */
    getElementById(id) {
      if (byId[id]) return byId[id];
      if (!ids.has(id)) return null;
      byId[id] = new El("div");
      return byId[id];
    },
    querySelectorAll() { return []; },
    querySelector() { return new El("span"); },
    createElement(tag) { return new El(tag); }
  };
  const sandbox = {
    console,
    URLSearchParams,
    document: doc,
    location: { search: search || "", pathname: path || "/" }
  };
  sandbox.window = sandbox;
  sandbox.window.__ROOT__ = "./";
  sandbox.window.__DATA_BASE__ = "data/";
  /* Cờ cho app.js biết đang chạy trong prerender: tắt mọi thứ KHÔNG
     deterministic (cá nhân hoá "Phù hợp với bạn" dùng localStorage +
     Math.random). Nếu không bật cờ này, mỗi lần build ra thứ tự SP khác nhau
     → prerender --check báo lệch 645 file. */
  sandbox.window.__PRERENDER__ = true;
  sandbox.fetch = async (url) => {
    const rel = String(url).replace(/^(\.\.\/)+/, "");
    const text = readFileSync(join(DOCS, rel), "utf8");
    return { ok: true, status: 200, json: async () => JSON.parse(text) };
  };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(join(SRC, "assets/js/app.js"), "utf8"), sandbox);
  (doc._domHandlers.DOMContentLoaded || []).forEach((fn) => fn());
  return { doc, byId, head, sandbox };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- tiện ích HTML ---------- */
const escAttr = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* Thay nội dung các element đã biết trong template bằng HTML render được. */
function replaceInner(html, id, inner) {
  /* Khớp <tag ... id="X" ...>...</tag> — các element này đều 1 cấp, không lồng
     cùng id, nên biểu thức không tham lam tới thẻ đóng gần nhất là đủ. */
  const re = new RegExp('(<([a-zA-Z][a-zA-Z0-9]*)[^>]*\\bid="' + id + '"[^>]*>)([\\s\\S]*?)(</\\2>)');
  if (!re.test(html)) throw new Error("Template thiếu element id=" + id);
  return html.replace(re, (_, open, _tag, _old, close) => open + inner + close);
}

/* Thay text của 1 element (giữ nguyên thẻ mở/đóng). */
function replaceText(html, id, text) {
  const re = new RegExp('(<([a-zA-Z][a-zA-Z0-9]*)[^>]*\\bid="' + id + '"[^>]*>)([\\s\\S]*?)(</\\2>)');
  if (!re.test(html)) throw new Error("Template thiếu element id=" + id);
  return html.replace(re, (_, open, _tag, _old, close) => open + text + close);
}

/* Ghi đè/thêm thẻ vào <head> của template. */
function setHead(html, { title, description, canonical, ogImage, ogType, robots, extraHead }) {
  let out = html;
  if (title) out = out.replace(/<title>[\s\S]*?<\/title>/, "<title>" + escAttr(title) + "</title>");
  if (description) {
    out = out.replace(
      /<meta name="description" content="[^"]*">/,
      '<meta name="description" content="' + escAttr(description) + '">'
    );
  }
  if (canonical) {
    /* Template gốc cố ý KHÔNG có canonical (vì là khuôn dùng chung) — chèn
       ngay sau thẻ favicon. */
    out = out.replace(/(<link rel="icon"[^>]*>)/, '$1\n<link rel="canonical" href="' + escAttr(canonical) + '">');
  }
  if (ogType) {
    out = out.replace(
      /<meta property="og:type" content="[^"]*">/,
      '<meta property="og:type" content="' + escAttr(ogType) + '">'
    );
  }
  if (title) {
    out = out.replace(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="' + escAttr(title) + '">');
    out = out.replace(/<meta name="twitter:title" content="[^"]*">/, '<meta name="twitter:title" content="' + escAttr(title) + '">');
  }
  if (description) {
    out = out.replace(/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="' + escAttr(description) + '">');
    out = out.replace(/<meta name="twitter:description" content="[^"]*">/, '<meta name="twitter:description" content="' + escAttr(description) + '">');
  }
  if (canonical) {
    out = out.replace(/<meta property="og:url" content="[^"]*">/, '<meta property="og:url" content="' + escAttr(canonical) + '">');
  }
  if (ogImage) {
    out = out.replace(/<meta property="og:image" content="[^"]*">/, '<meta property="og:image" content="' + escAttr(ogImage) + '">');
    out = out.replace(/<meta name="twitter:image" content="[^"]*">/, '<meta name="twitter:image" content="' + escAttr(ogImage) + '">');
  }
  if (robots) {
    out = out.replace(/(<link rel="icon"[^>]*>)/, '<meta name="robots" content="' + robots + '">\n$1');
  }
  if (extraHead) {
    out = out.replace("</head>", extraHead + "\n</head>");
  }
  return out;
}

/* JSON-LD của app.js (Product + BreadcrumbList) đọc từ head shim.
   Lưu ý: app.js gán el.type = "application/ld+json" (property), KHÔNG dùng
   setAttribute — nên phải đọc cả .type lẫn _attrs.type. */
function jsonLdFromHead(head) {
  const out = [];
  for (const el of head._kids) {
    if (el.tagName !== "SCRIPT") continue;
    const type = el.type || (el._attrs && el._attrs.type);
    if (type === "application/ld+json") {
      /* Giữ id: app.js tạo JSON-LD động với id="ld-product" /
         "ld-breadcrumb" và upsertJsonLd() tìm lại theo id. Nếu prerender
         ghi ra KHÔNG kèm id thì lúc hydrate app.js không tìm thấy, tạo thêm
         thẻ thứ hai → mỗi trang có 2 Product + 2 BreadcrumbList mâu thuẫn.
         (Đo thực tế trước khi sửa: đúng 2 bản mỗi loại.) */
      out.push({
        id: el.id || (el._attrs && el._attrs.id) || "",
        json: el.textContent || el._innerHTML || "",
      });
    }
  }
  return out;
}

/* Sinh các thẻ <script type="application/ld+json"> giữ nguyên id (xem
   jsonLdFromHead) — để lúc hydrate app.js upsertJsonLd() cập nhật đúng thẻ
   thay vì tạo bản trùng. */
function jsonLdBlocks(head) {
  return jsonLdFromHead(head)
    .map(({ id, json }) =>
      '<script type="application/ld+json"' + (id ? ' id="' + id + '"' : "") + ">" + json + "</script>"
    )
    .join("\n");
}

/* ---------- mô tả meta ---------- */
function metaDescriptionForProduct(p, categoriesAll) {
  const d = String(p.description || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (d) return d.slice(0, 155);
  const leaf = (p.category_ids || []).map((id) => categoriesAll.find((c) => c.id === id)).find(Boolean);
  const n = (p.variants || []).length;
  return (
    (leaf ? leaf.name + " " : "") +
    p.name +
    " chính hãng DreamLand" +
    (n > 1 ? ", " + n + " lựa chọn" : "") +
    " — giá niêm yết, nhắn Zalo đặt hàng tại Đồng Hới, Quảng Bình."
  );
}

/* ---------- sinh trang CHỦ (index.html) ----------
   Trước đây trang chủ KHÔNG được prerender: `#featured-grid` rỗng trong HTML
   tĩnh, Google thấy 0 sản phẩm trên trang quan trọng nhất. Nay render 8 thẻ
   tiêu biểu (thứ tự GỐC, không cá nhân hoá vì __PRERENDER__ = true) để
   Googlebot có 8 link /san-pham/ ngay trong HTML.
   Trang chủ dùng src/index.html trực tiếp (không qua template như 2 trang
   kia) nên phải tự versionAssets + applyIncludes + ÁP LẠI vào DOM shim bằng
   cách render với chính HTML đó. */
async function buildHomePage() {
  const tpl = versionAssets(applyIncludes(readFileSync(join(SRC, "index.html"), "utf8")));
  const { byId } = renderPage({ page: "home", path: "/", search: "", template: tpl });
  await sleep(30);
  let html = tpl;
  html = replaceInner(html, "featured-grid", byId["featured-grid"].innerHTML);
  html = replaceInner(html, "more-products", byId["more-products"].innerHTML);
  /* meta của trang chủ đã tĩnh trong index.html (canonical, og, JSON-LD
     Organization/WebSite) — không cần ghi đè. */
  return html;
}

/* ---------- sinh 1 trang sản phẩm ---------- */
async function buildProductPage(p) {
  const path = "/san-pham/" + p.id + "/";
  const { byId, head, doc } = renderPage({ page: "detail", path, search: "", template: TEMPLATE_DETAIL });
  await sleep(0);
  /* renderDetail chạy qua loadProduct().then(...) nên cần nhường event loop
     đủ lâu để promise fetch giả (đọc file đồng bộ) hoàn tất. */
  await sleep(30);

  let html = TEMPLATE_DETAIL;
  html = replaceInner(html, "product-detail", byId["product-detail"].innerHTML);
  html = replaceInner(html, "breadcrumb-detail", byId["breadcrumb-detail"].innerHTML);
  /* "Sản phẩm liên quan" nằm NGOÀI #product-detail (id riêng #related-mount)
     nên phải thay riêng. Lưu ý: id này PHẢI khớp với template và app.js —
     trước đây tên là related-wrap, khi đổi sang related-mount mà quên chỗ
     này thì 516 trang có mount RỖNG (gate bắt được: "related: có 4 sản phẩm
     — đếm được 0"). */
  if (byId["related-mount"]) {
    html = replaceInner(html, "related-mount", byId["related-mount"].innerHTML);
  }
  /* Không có element page-title ở san-pham.html: <h1> tên SP nằm trong
     renderInfo() và đã vào product-detail ở trên. */

  const canonical = SITE_ORIGIN + path;
  const desc = metaDescriptionForProduct(p, categories);
  const cover = (p.media || []).find((m) => m.role === "cover") || (p.media || [])[0];
  const ogImage = cover && cover.src ? SITE_ORIGIN + "/" + String(cover.src).replace(/^\.\//, "") : SITE_ORIGIN + "/assets/img/og-dreamlandvn.png";

  html = setHead(html, {
    title: p.name + " (" + (p.sku || p.id) + ") | DreamLand Điệp Xuân",
    description: desc,
    canonical,
    ogImage,
    ogType: "product",
    extraHead: jsonLdBlocks(head)
  });
  return { path, html };
}

/* ---------- sinh 1 trang danh mục ---------- */
function subtreeIds(rootId) {
  const set = new Set();
  const kids = {};
  for (const c of categories) {
    if (c.parent_id) (kids[c.parent_id] = kids[c.parent_id] || []).push(c.id);
  }
  const walk = (id) => {
    if (set.has(id)) return;
    set.add(id);
    (kids[id] || []).forEach(walk);
  };
  walk(rootId);
  return set;
}

async function buildCategoryPage(cat) {
  const path = "/danh-muc/" + cat.id + "/";
  const { byId, head } = renderPage({ page: "category", path, search: "", template: TEMPLATE_CATEGORY });
  await sleep(30);

  let html = TEMPLATE_CATEGORY;
  const ids = subtreeIds(cat.id);
  const count = catalog.filter((p) => (p.category_ids || []).some((c) => ids.has(c))).length;

  /* Chỉ render N thẻ đầu để trang không phình (xem CATEGORY_CARDS). */
  const gridHtml = byId["product-grid"].innerHTML;
  const cardRe = /<article class="card">[\s\S]*?<\/article>/g;
  const cards = gridHtml.match(cardRe) || [];
  const kept = cards.slice(0, CATEGORY_CARDS).join("\n");
  const rest = cards.length - Math.min(cards.length, CATEGORY_CARDS);

  html = replaceText(html, "page-title", escAttr(cat.name));
  html = replaceInner(html, "breadcrumb-cat", byId["breadcrumb-cat"].innerHTML);
  html = replaceInner(html, "product-grid", kept);
  html = replaceInner(html, "subcat-row", byId["subcat-row"].innerHTML);
  /* Dòng đếm chỉ "N / M sản phẩm" — bỏ "Hiển thị" và các câu giải thích
     (nhãn "Hết hàng" đã có trên từng thẻ; hướng dẫn cuộn/lọc đã có ở UI). */
  html = replaceInner(
    html,
    "result-count",
    Math.min(cards.length, CATEGORY_CARDS) + " / " + count + " sản phẩm"
  );
  html = replaceText(
    html,
    "page-lead",
    "Có " + count + " mẫu trong danh mục này (kể cả danh mục con), giá niêm yết theo hãng. " +
      "Bấm vào ảnh hoặc tên sản phẩm để xem chi tiết và bảng giá theo kích thước."
  );
  /* subcat-wrap đang display:none trong template; bật nếu có danh mục con. */
  if (byId["subcat-row"].innerHTML.trim()) {
    html = html.replace(/(<div class="subcat-wrap" id="subcat-wrap"[^>]*style=")display:none/, "$1display:block");
  }
  /* Trang danh mục không cần bộ lọc chạy trước khi hydrate, nhưng giữ để
     app.js gắn sự kiện như thường. */

  const canonical = SITE_ORIGIN + path;
  const desc =
    cat.name + " chính hãng DreamLand — " + count +
    " mẫu, giá niêm yết theo hãng. Nhắn Zalo đặt hàng tại showroom Đồng Hới, Quảng Bình.";

  html = setHead(html, {
    title: cat.name + " | DreamLand Điệp Xuân",
    description: desc,
    canonical,
    ogImage: SITE_ORIGIN + "/assets/img/og-dreamlandvn.png",
    ogType: "website",
    extraHead: jsonLdBlocks(head)
  });
  return { path, html };
}

/* ---------- trang "Tất cả sản phẩm" tại /danh-muc/ ---------- */
/* /danh-muc/
   là URL tự nhiên người dùng gõ và cũng là đích của nút "Xem tất cả sản
   phẩm", nhưng 128 trang prerender chỉ phủ /danh-muc/<id>/. Thiếu trang
   này thì GitHub Pages trả 404 cho /danh-muc/ (đã kiểm: thư mục không có
   index.html → 301 rồi 404). */
async function buildAllProductsPage() {
  const path = "/danh-muc/";
  const { byId, head } = renderPage({ page: "category", path, search: "", template: TEMPLATE_CATEGORY });
  await sleep(30);

  let html = TEMPLATE_CATEGORY;
  const gridHtml = byId["product-grid"].innerHTML;
  const cards = gridHtml.match(/<article class="card">[\s\S]*?<\/article>/g) || [];
  const kept = cards.slice(0, CATEGORY_CARDS).join("\n");

  html = replaceText(html, "page-title", "Tất cả sản phẩm");
  html = replaceInner(html, "breadcrumb-cat", byId["breadcrumb-cat"].innerHTML);
  html = replaceInner(html, "product-grid", kept);
  /* TỔNG sản phẩm phải lấy từ products.length — KHÔNG dùng cards.length.
     `cards` là mảng thẻ đã render xong, mà trang này giờ render 24 thẻ/lần
     (load bất tận) nên cards.length = 24, không phải 516. Bug thật: dòng đếm
     và description từng ghi "Đầy đủ 24 mẫu" trong khi catalog có 516. */
  const totalProducts = products.length;
  html = replaceInner(
    html,
    "result-count",
    Math.min(cards.length, CATEGORY_CARDS) + " / " + totalProducts + " sản phẩm"
  );
  /* page-lead: bỏ 2 câu giải thích dài (nhãn "Hết hàng" đã có trên từng thẻ,
     hướng dẫn cuộn/lọc đã có ở UI). */
  html = replaceText(
    html,
    "page-lead",
    "Đầy đủ " + totalProducts + " mẫu, giá niêm yết theo hãng."
  );

  const canonical = SITE_ORIGIN + path;
  /* Description viết riêng cho SEO, ≤160 ký tự (Google cắt ở ~155-160).
     Số mẫu lấy từ products.length, không phải số thẻ đã render. */
  const desc =
    "Toàn bộ " + totalProducts + " mẫu DreamLand chính hãng: Bộ sưu tập, Chăn, Đệm, " +
    "Ruột gối, Ruột chăn, Phụ kiện — giá niêm yết, nhắn Zalo đặt hàng.";
  html = setHead(html, {
    title: "Tất cả sản phẩm | DreamLand Điệp Xuân",
    description: desc,
    canonical,
    ogImage: SITE_ORIGIN + "/assets/img/og-dreamlandvn.png",
    ogType: "website",
    extraHead: jsonLdBlocks(head)
  });
  return { path, html };
}

/* ---------- chạy ---------- */
const outputs = new Map();
{
  const { path, html } = await buildAllProductsPage();
  outputs.set(join(DOCS, path, "index.html"), html);
}
for (const cat of categories) {
  const { path, html } = await buildCategoryPage(cat);
  outputs.set(join(DOCS, path, "index.html"), html);
}
outputs.set(join(DOCS, "index.html"), await buildHomePage());

for (const p of products) {
  const { path, html } = await buildProductPage(p);
  outputs.set(join(DOCS, path, "index.html"), html);
}

if (CHECK_ONLY) {
  const stale = [];
  for (const [path, html] of outputs) {
    const cur = existsSync(path) ? readFileSync(path, "utf8") : null;
    if (cur !== html) stale.push(path.replace(root + "/", ""));
  }
  if (stale.length) {
    console.error("Trang prerender LỆCH (" + stale.length + " file):");
    console.error("  " + stale.slice(0, 10).join("\n  ") + (stale.length > 10 ? "\n  ..." : ""));
    console.error("Chạy: node scripts/prerender.mjs");
    process.exit(1);
  }
  console.log("OK — " + outputs.size + " trang prerender đồng bộ.");
  process.exit(0);
}

/* Dọn thư mục cũ trước khi ghi (SP bị gỡ thì thư mục phải biến mất). */
for (const dir of ["san-pham", "danh-muc"]) {
  const d = join(DOCS, dir);
  if (existsSync(d)) rmSync(d, { recursive: true, force: true });
}
let bytes = 0;
for (const [path, html] of outputs) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, html);
  bytes += Buffer.byteLength(html);
}
console.log("Đã sinh " + outputs.size + " trang prerender:");
console.log("  /index.html               trang chủ (8 thẻ tiêu biểu)");
console.log("  /danh-muc/                 1 trang (tất cả sản phẩm)");
console.log("  /danh-muc/<id>/index.html   " + categories.length + " trang");
console.log("  /san-pham/<id>/index.html   " + products.length + " trang");
console.log("  tổng " + (bytes / 1024 / 1024).toFixed(1) + " MB");
