/* dreamlandvn.com — router client (Phase 2 của phương án SPA + prerender).
 *
 * Mục tiêu: chuyển trang nội bộ KHÔNG reload — giữ header/footer/CSS đã
 * tải, giảm nháy trắng, giữ vị trí cuộn khi bấm Back.
 *
 * Nguyên tắc thiết kế:
 *   1. KHÔNG phá SEO. Mọi URL vẫn là trang HTML thật (644 trang prerender +
 *      12 trang gốc). Router chỉ tăng tốc điều hướng, không thay thế.
 *   2. Progressive enhancement: JS lỗi hoặc tắt JS → link hoạt động như
 *      MPA bình thường (mỗi link là <a href> thật, không phải onclick).
 *   3. Chỉ hoán đổi <main>, giữ nguyên <head> (đã có meta riêng của trang
 *      đích... không — head phải cập nhật, xem applyHead bên dưới).
 *
 * Cách hoạt động:
 *   click link nội bộ → fetch HTML đích (từ cache nếu có) → parse → đổi
 *   <title>/meta/canonical → thay <main> → pushState → chạy lại
 *   DreamLandUI.bootPage() cho trang mới.
 */
(function () {
  "use strict";

  var CACHE = new Map();        /* url → {html, mainHTML, headNodes, title} */
  var PREFETCHED = new Set();
  var currentUrl = location.href;

  /* Link nào được router xử lý: cùng origin, không phải file tải về, không
     phải hash-only, không có target đặc biệt. */
  function isInternalLink(a) {
    if (!a || !a.getAttribute) return false;
    if (a.target && a.target !== "_self") return false;
    if (a.hasAttribute("download")) return false;
    var href = a.getAttribute("href");
    if (!href) return false;
    /* Chỉ nhận path (bỏ qua mailto:, tel:, zalo, javascript:, #...) */
    if (/^(?:[a-z]+:|\/\/|#)/i.test(href)) return false;
    var u;
    try { u = new URL(a.href, location.href); } catch (e) { return false; }
    if (u.origin !== location.origin) return false;
    /* Không xử lý asset (ảnh, css, js, json, xml) — phải là trang. */
    if (/\.(?:css|js|json|xml|txt|png|jpe?g|webp|svg|ico|pdf)$/i.test(u.pathname)) return false;
    return true;
  }

  /* Tìm <main> trong HTML vừa fetch. Dùng DOMParser để không chạy script. */
  function parsePage(html, url) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    var main = doc.querySelector("main");
    if (!main) throw new Error("Trang đích không có <main>: " + url);
    /* Một số trang có khối NGOÀI <main> (index.html có <section class="hero">
       chứa <h1> trang chủ). Chỉ hoán đổi <main> thì hero của trang cũ dính
       lại và hero của trang mới không xuất hiện — đo thực tế: sang trang sản
       phẩm vẫn thấy hero trang chủ. Nên phải giữ cả hero. */
    var hero = main.previousElementSibling;
    var heroHTML = "";
    var heroClass = "";
    if (hero && hero.classList && hero.classList.contains("hero")) {
      heroHTML = hero.outerHTML;
      heroClass = "hero";
    }
    return {
      doc: doc,
      mainHTML: main.innerHTML,
      heroHTML: heroHTML,
      title: doc.title,
      bodyPage: doc.body ? doc.body.getAttribute("data-page") : null
    };
  }

  /* Cập nhật <title> + toàn bộ meta/link SEO từ trang đích để Back/Forward
     và chia sẻ link luôn đúng. Bỏ qua thẻ do app.js tự sinh (có id) vì
     bootPage sẽ dựng lại theo dữ liệu thật. */
  /* Thẻ do router/app.js quản lý. Mỗi lần chuyển trang phải XOÁ HẾT rồi
     thêm lại — không xoá hết thì thẻ của trang cũ và trang mới cùng tồn tại
     (đo thực tế: 6 lần điều hướng → 16 thẻ JSON-LD, Google đọc được nhiều
     Product/BreadcrumbList mâu thuẫn trong cùng một trang).
     Lưu ý: JSON-LD TĨNH (từ template, không có id) cũng phải xoá; trước
     đây selector chỉ nhắm [id] nên chúng tích luỹ. */
  var MANAGED_SEL =
    'head meta[property^="og:"], head meta[name^="twitter:"], head meta[name="description"], ' +
    'head link[rel="canonical"], head script[type="application/ld+json"]';
  function applyHead(page) {
    document.title = page.title;
    /* Xoá TẤT CẢ thẻ quản lý (kể cả JSON-LD động do app.js tạo — app.js sẽ
       dựng lại đúng theo trang mới qua reboot()). */
    Array.prototype.slice.call(document.querySelectorAll(MANAGED_SEL)).forEach(function (el) {
      el.remove();
    });
    /* Thêm lại từ trang đích: meta/link + JSON-LD tĩnh (không id). */
    var src = page.doc.querySelectorAll(MANAGED_SEL);
    src.forEach(function (el) {
      if (el.id) return;      /* bản động trong HTML đích: bỏ, app.js tự dựng */
      document.head.appendChild(el.cloneNode(true));
    });
  }

  function updateBody(page) {
    if (!page.bodyPage) return;
    document.body.setAttribute("data-page", page.bodyPage);
  }

  /* Hoán đổi vùng nội dung: hero (nếu trang đích có) + <main>.
     Hero hiện tại bị bỏ nếu trang đích không có hero, để trang sản phẩm
     không dính hero của trang chủ. */
  function swapContent(page) {
    var main = document.querySelector("main");
    if (!main) return false;
    /* Xoá hero hiện tại (nếu có) — trang đích có hero thì thêm lại bên dưới. */
    var cur = main.previousElementSibling;
    if (cur && cur.classList && cur.classList.contains("hero")) cur.remove();
    if (page.heroHTML) {
      main.insertAdjacentHTML("beforebegin", page.heroHTML);
    }
    main.innerHTML = page.mainHTML;
    return true;
  }

  /* Sau khi hoán đổi <main>, đưa focus về vùng nội dung mới.
     Không có bước này: người dùng bàn phím / screen reader bấm link, focus
     rơi về <body> và họ không biết trang đã đổi (đo thực tế: activeElement
     sau điều hướng là BODY). Cũng cần cho skip-link hoạt động đúng.
     Dùng tabindex="-1" + focus({preventScroll:true}) để không nhảy trang,
     rồi để trình đọc màn hình đọc <h1> của nội dung mới. */
  function announceFocus() {
    var main = document.querySelector("main");
    if (!main) return;
    if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
    try {
      main.focus({ preventScroll: true });
    } catch (e) {
      /* Trình duyệt cũ không nhận options: gọi không tham số. */
      try { main.focus(); } catch (e2) {}
    }
  }

  /* Cập nhật menu active + chạy lại render cho trang mới. app.js phơi
     DreamLandUI.reboot(page) — xem app.js. */
  function reboot() {
    var ui = window.DreamLandUI;
    /* Đóng drawer mobile + panel dropdown TRƯỚC khi render lại — nếu để
       mở, trang mới bị drawer che và body.overflow="hidden" khoá cuộn
       (đo thực tế: nav-open=true sau điều hướng). */
    if (ui && ui.closeDrawerIfOpen) ui.closeDrawerIfOpen();
    if (ui && ui.reboot) ui.reboot();
  }

  function navigate(url, opts) {
    opts = opts || {};
    var push = opts.push !== false;

    /* Same URL: không làm gì (tránh pushState rác). */
    if (url === currentUrl) return Promise.resolve();

    return getPage(url)
      .then(function (page) {
        /* Giữ vị trí cuộn của trang đang xem để Back khôi phục. */
        if (push) {
          history.replaceState({ scrollY: window.scrollY }, "", currentUrl);
        }
        applyHead(page);
        updateBody(page);
        if (!swapContent(page)) {
          location.href = url;
          return;
        }
        if (push) history.pushState({ scrollY: 0 }, "", url);
        currentUrl = url;
        /* Cuộn lên đầu như chuyển trang thật (trừ khi là Back/Forward). */
        /* Thứ tự quan trọng: focus trước rồi mới cuộn về đầu. focus() có
           thể làm trình duyệt tự cuộn tới phần tử (kể cả khi element ở
           trên cùng), nên nếu cuộn trước rồi focus thì vị trí bị lệch vài
           px. Chỉ báo focus khi điều hướng do người dùng bấm (push), không
           làm khi Back/Forward — lúc đó người dùng muốn về đúng chỗ cũ. */
        if (push) announceFocus();
        if (push) window.scrollTo(0, 0);
        reboot();
        /* Báo cho analytics (nếu sau này thêm) và cho test. */
        document.dispatchEvent(new CustomEvent("dl:navigate", { detail: { url: url } }));
      })
      .catch(function () {
        /* Bất kỳ lỗi nào: fallback về điều hướng thật, không để user kẹt. */
        location.href = url;
      });
  }

  function getPage(url) {
    if (CACHE.has(url)) return Promise.resolve(CACHE.get(url));
    return fetch(url, { credentials: "same-origin" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .then(function (html) {
        var page = parsePage(html, url);
        CACHE.set(url, page);
        return page;
      });
  }

  /* Prefetch khi hover (desktop) hoặc khi link vào viewport (mobile). */
  function prefetch(url) {
    if (!url || PREFETCHED.has(url) || CACHE.has(url)) return;
    PREFETCHED.add(url);
    var link = document.createElement("link");
    link.rel = "prefetch";
    link.href = url;
    link.as = "document";
    document.head.appendChild(link);
  }

  function onClick(e) {
    /* Bỏ qua nếu user mở tab mới / dùng phím modifier / chuột giữa. */
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!isInternalLink(a)) return;
    var u = new URL(a.href, location.href);
    /* Khác path HOẶC khác query mới là chuyển trang; hash-only để mặc định. */
    if (u.hash && u.pathname === location.pathname && u.search === location.search) return;
    e.preventDefault();
    navigate(u.href);
  }

  function onPopState(e) {
    var url = location.href;
    getPage(url)
      .then(function (page) {
        applyHead(page);
        updateBody(page);
        swapContent(page);
        currentUrl = url;
        reboot();
        var y = e && e.state && typeof e.state.scrollY === "number" ? e.state.scrollY : 0;
        window.scrollTo(0, y);
      })
      .catch(function () { location.reload(); });
  }

  /* ---------- chuẩn hoá URL cũ sang URL mới ----------
   URL cũ `san-pham.html?sku=<id>` / `danh-muc.html?cat=<id>` đã được Google
   index từ trước khi tách URL path. Canonical (do app.js gán) đã trỏ về URL
   mới, nhưng canonical chỉ là tín hiệu "gộp", không phải redirect — người
   dùng vẫn thấy URL xấu và mỗi URL cũ vẫn là 1 điểm truy cập riêng.
   Hàm này thay URL trên thanh địa chỉ bằng URL path tương ứng (replaceState,
   KHÔNG thêm entry history) để:
     - Back không bị kẹt ở URL cũ,
     - link copy/share ra là URL mới,
     - không phá canonical đã có.
   Đây là "redirect phía client". Redirect 301 thật cần Cloudflare Redirect
   Rule (GitHub Pages không hỗ trợ rewrite) — xem scripts/sync/README.md.
   Chỉ đổi URL, KHÔNG fetch lại: nội dung đã đúng vì app.js đọc ?sku=/?cat=. */
  function canonicalizeLegacyUrl() {
    var path = location.pathname;
    var p = new URLSearchParams(location.search);
    var target = null;
    if (/(^|\/)san-pham\.html$/.test(path)) {
      var sku = (p.get("sku") || "").trim();
      if (sku) target = "/san-pham/" + encodeURIComponent(sku) + "/";
    } else if (/(^|\/)danh-muc\.html$/.test(path)) {
      var cat = (p.get("cat") || "").trim();
      if (cat) target = "/danh-muc/" + encodeURIComponent(cat) + "/";
      else if (!p.get("q")) target = "/danh-muc/";
      /* ?q= (tìm kiếm) giữ nguyên URL: kết quả động, canonical đã trỏ
         /danh-muc/ nên Google không index URL tìm kiếm. */
    }
    if (!target) return;
    if (target === path) return;
    history.replaceState(history.state, "", target + location.hash);
  }

  function start() {
    if (window.__DL_NO_ROUTER__) return;      /* escape hatch cho test */
    canonicalizeLegacyUrl();
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    /* Prefetch: hover (desktop) và focus bàn phím. */
    document.addEventListener("mouseover", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (isInternalLink(a)) prefetch(a.href);
    }, { passive: true });
    document.addEventListener("focusin", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (isInternalLink(a)) prefetch(a.href);
    });
    window.__DLRouter = { navigate: navigate, prefetch: prefetch, cache: CACHE, canonicalize: canonicalizeLegacyUrl, announceFocus: announceFocus };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
