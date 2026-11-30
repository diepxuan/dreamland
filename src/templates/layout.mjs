// src/templates/layout.mjs — header + footer dùng chung cho 12 trang.
//
// VÌ SAO: trước đây header (1.603 B) và footer (1.501 B) được COPY-PASTE
// trong cả 12 file HTML ở src/. Sửa 1 chi tiết (thêm <base href="/">, đổi
// link footer) phải sửa 12 chỗ — đã từng phải dùng vòng lặp sed, dễ sót.
//
// CÁCH DÙNG trong src/*.html:
//   <!-- @include header -->
//   ... nội dung riêng của trang ...
//   <!-- @include footer -->
//
// scripts/build.mjs thay 2 marker này bằng nội dung bên dưới TRƯỚC khi ghi
// ra docs/. Prerender đọc template từ docs/ nên tự động có header/footer
// đúng mà không cần biết cơ chế include.
//
// check.mjs có assertion chặn copy-paste lại: nếu file HTML chứa <header>
// hoặc <footer> trực tiếp thì báo lỗi.

export const HEADER = String.raw`<header class="site-header">
  <div class="wrap">
    <a class="brand" href="index.html"><span class="brand-lockup"><img class="brand-logo" src="assets/img/logo-diep-xuan.svg" alt="Điệp Xuân" width="34" height="35"><span class="brand-text"><strong>DREAMLAND</strong><em>ĐIỆP XUÂN</em></span></span><span>Chăn ga gối đệm chính hãng · Quảng Bình – Quảng Trị</span></a>
    <form class="header-search" action="danh-muc/" method="get" role="search">
      <input type="search" name="q" placeholder="Tìm tên hoặc mã sản phẩm…" aria-label="Tìm kiếm sản phẩm">
      <button type="submit">Tìm</button>
    </form>
    <button class="nav-toggle" id="nav-toggle" type="button" aria-label="Mở menu" aria-expanded="false" aria-controls="main-nav">☰</button>
    <nav class="main-nav" id="main-nav" aria-label="Menu chính">
      <div class="drawer-head">
        <span class="drawer-brand"><img class="brand-logo" src="assets/img/logo-diep-xuan.svg" alt="Điệp Xuân" width="30" height="31"><span class="drawer-text"><strong>DREAMLAND</strong><em>ĐIỆP XUÂN</em></span></span>
        <button class="drawer-close" id="drawer-close" type="button" aria-label="Đóng menu">✕</button>
      </div>
      <div class="nav-drop">
        <a href="danh-muc/" class="nav-drop-link" data-nav="products" aria-haspopup="true" aria-expanded="false">Sản phẩm <span class="caret">▾</span></a>
        <div class="nav-panel" id="nav-panel"></div>
      </div>
    </nav>
    <a class="header-call" data-hotline href="tel:">Gọi showroom</a>
  </div>
  <div class="nav-backdrop" id="nav-backdrop" aria-hidden="true"></div>
</header>`;

export const FOOTER = String.raw`<footer class="site-footer">
  <div class="wrap">
    <div class="footer-grid">
      <div>
        <div class="footer-brand"><img class="footer-logo" src="assets/img/logo-diep-xuan.svg" alt="Điệp Xuân" width="32" height="33"><h2 data-site-distributor>Công ty TNHH Điệp Xuân</h2></div>
        <p>Showroom: 241 Trần Hưng Đạo · 110 Lý Thường Kiệt — Đồng Hới.</p>
        <p>Thương hiệu DreamLand do Công ty TNHH Điệp Xuân phân phối tại Quảng Bình và Quảng Trị.</p>
      </div>
      <nav class="footer-policy" aria-label="Chính sách và hỗ trợ">
        <h3>Chính sách &amp; hỗ trợ</h3>
        <ul>
          <li><a href="chinh-sach-van-chuyen.html">Chính sách vận chuyển</a></li>
          <li><a href="chinh-sach-doi-tra.html">Chính sách đổi trả</a></li>
          <li><a href="chinh-sach-bao-hanh.html">Chính sách bảo hành</a></li>
          <li><a href="chinh-sach-bao-mat.html">Chính sách bảo mật</a></li>
          <li><a href="dieu-khoan-dich-vu.html">Điều khoản dịch vụ</a></li>
          <li><a href="huong-dan-mua-hang.html">Hướng dẫn mua hàng</a></li>
          <li><a href="cau-hoi-thuong-gap.html">Câu hỏi thường gặp</a></li>
          <li><a href="he-thong-cua-hang.html">Hệ thống cửa hàng</a></li>
        </ul>
      </nav>
    </div>
    <div class="footer-bottom">
      <p>©2026 Công ty TNHH Điệp Xuân. GPDKKD 3100349022. Địa chỉ: Khu làng nghề Thuận Đức, Đồng Hới, Quảng Trị.</p>
      <p>Liên hệ: 241 Trần Hưng Đạo, Nam Lý 2, Đồng Hới, Quảng Trị.</p>
    </div>
  </div>
</footer>`;

/* 404.html dùng footer riêng (link "Quay lại danh mục" thay vì link chính
   sách) — khác 12 B so với footer chuẩn. */
export const FOOTER_404 = String.raw`<footer class="site-footer">
  <div class="wrap">
    <div class="footer-grid">
      <div class="footer-brand">
        <img class="footer-logo" src="assets/img/logo-diep-xuan.svg" alt="Điệp Xuân" width="32" height="33">
        <h2 data-site-distributor>Công ty TNHH Điệp Xuân</h2>
        <p class="footer-slogan">Chăn ga gối đệm chính hãng · Quảng Bình – Quảng Trị</p>
        <p>Showroom: 241 Trần Hưng Đạo · 110 Lý Thường Kiệt — Đồng Hới.</p>
      </div>
      <nav class="footer-policy" aria-label="Chính sách &amp; hỗ trợ">
        <h3>Chính sách &amp; hỗ trợ</h3>
        <ul>
          <li><a href="chinh-sach-van-chuyen.html">Chính sách vận chuyển</a></li>
          <li><a href="chinh-sach-doi-tra.html">Chính sách đổi trả</a></li>
          <li><a href="chinh-sach-bao-hanh.html">Chính sách bảo hành</a></li>
          <li><a href="chinh-sach-bao-mat.html">Chính sách bảo mật</a></li>
          <li><a href="dieu-khoan-dich-vu.html">Điều khoản dịch vụ</a></li>
          <li><a href="huong-dan-mua-hang.html">Hướng dẫn mua hàng</a></li>
          <li><a href="cau-hoi-thuong-gap.html">Câu hỏi thường gặp</a></li>
          <li><a href="he-thong-cua-hang.html">Hệ thống cửa hàng</a></li>
        </ul>
      </nav>
    </div>
    <div class="footer-bottom">
      <p>©2026 Công ty TNHH Điệp Xuân. GPDKKD 3100349022. Địa chỉ: Khu làng nghề Thuận Đức, Đồng Hới, Quảng Trị.</p>
      <p>Liên hệ: 241 Trần Hưng Đạo, Nam Lý 2, Đồng Hới, Quảng Trị.</p>
    </div>
  </div>
</footer>`;
