/* dreamlandvn.com — SHELL: header menu + footer + nút liên hệ nổi.
   ------------------------------------------------------------------
   VÌ SAO TÁCH RIÊNG: 8 trang chính sách (chinh-sach-*, dieu-khoan,
   huong-dan, cau-hoi, he-thong-cua-hang) có nội dung HTML TĨNH đầy đủ —
   chúng chỉ cần JS để render menu header, footer động, nút Zalo nổi.
   Trước đây chúng tải toàn bộ app.js 88,5 KB (26,3 KB gzip) chỉ để làm
   việc đó. Đo trên production: trang policy 184 KB, app.js là phần lớn
   nhất không cần thiết.

   File này chứa ĐÚNG những gì shell cần, không hơn. app.js VẪN chứa các
   hàm này vì trang chủ/danh mục/chi tiết cần. Hai file chạy CÙNG NHAU ở
   các trang đó; riêng trang policy chỉ nạp shell.js.

   Trùng lặp code là đánh đổi có chủ ý: dự án không có bundler, không
   ESM import — tách module thật sẽ phức tạp hơn nhiều so với lợi ích.

   QUAN TRỌNG: router.js gọi `window.DreamLandUI.reboot()` và ĐÃ có guard
   `if (ui && ui.reboot)`. Trang policy không có DreamLandUI nên SPA nav
   ở đó fallback về tải trang bình thường — đúng, vì policy là HTML tĩnh. */

(function () {
  "use strict";

  var ROOT = window.__ROOT__ || "./";

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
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

  function categoryUrl(catId) {
    return ROOT + "danh-muc/" + encodeURIComponent(catId) + "/";
  }

  function childCategories(categories, parentId) {
    return (categories || []).filter(function (c) { return c.parent_id === parentId; });
  }

  /* Khối thẻ showroom — bindSite dùng để render [data-locations]. */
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

  /* Phơi API tối thiểu. KHÔNG phơi loadData/reboot — trang policy không có
     catalog và không cần SPA. */
  window.DreamLandShell = {
    bindSite: bindSite,
    renderNavMenu: renderNavMenu,
    setNavActive: setNavActive,
    bindNavMenu: bindNavMenu,
    mountContactFab: mountContactFab,
    hotlinePhone: hotlinePhone
  };

  function boot() {
    var page = document.body ? document.body.getAttribute("data-page") : null;
    setNavActive(page);
    bindNavMenu();
    mountContactFab();
    /* Chỉ cần site.json (hotline, địa chỉ, Zalo) + categories.json (menu).
       KHÔNG tải catalog.json — trang policy không hiển thị sản phẩm. */
    var base = window.__DATA_BASE__ || "data/";
    Promise.all([
      fetch(base + "site.json").then(function (r) { return r.json(); }),
      fetch(base + "categories.json").then(function (r) { return r.json(); })
    ])
      .then(function (res) {
        var cats = res[1].categories || res[1];
        bindSite(res[0]);
        renderNavMenu(cats);
      })
      .catch(function (err) {
        var el = document.getElementById("load-error");
        if (el) {
          el.style.display = "block";
          el.textContent = "Không tải được dữ liệu. Vui lòng thử tải lại trang hoặc nhắn Zalo cho showroom.";
        }
        if (window.console) console.error(err);
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
