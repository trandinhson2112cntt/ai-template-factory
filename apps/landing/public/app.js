// Language switch (EN is in the HTML, VI below) + waitlist form submit.
(() => {
  const VI = {
    "nav.how": "Cách hoạt động",
    "nav.desktop": "Vì sao là desktop",
    "nav.plugins": "Plugin",
    "nav.faq": "Hỏi đáp",
    "nav.cta": "Đăng ký chờ",
    "hero.eyebrow": "Ứng dụng desktop · Beta miễn phí · Dùng API key của bạn",
    "hero.title": "Chỉ vào những web bạn thích.<br>Nhận về SaaS template của riêng bạn.",
    "hero.lead": "AI Template Studio crawl các web tham khảo ngay trên trình duyệt của bạn, biến chúng thành style guide, sơ đồ flow và đặc tả tính năng để bạn chỉnh, rồi sinh dự án Next.js + Tailwind + shadcn. Giỏ hàng, đăng nhập và trang quản trị là plugin dựng sẵn, AI chỉ restyle giao diện.",
    "hero.cta": "Đăng ký chờ",
    "hero.secondary": "Xem cách hoạt động",
    "hero.shotAlt": "Trình chỉnh sửa của AI Template Studio: danh sách section bên trái, xem trước landing page đã sinh bên phải",
    "hero.caption": "Bản hiện tại: nhập 1 URL, nhận landing page chỉnh sửa được, xem trước trên desktop, tablet và điện thoại.",
    "how.title": "Từ web tham khảo đến code, bạn duyệt từng bước",
    "how.sub": "AI không nhảy thẳng vào code. Bạn duyệt một bản mô tả dễ đọc trước, nên kết quả đúng ý bạn.",
    "how.s1.t": "Dán URL và gán vai trò",
    "how.s1.d": "Lấy phong cách giao diện từ web A, flow đăng ký từ web B và tính năng từ web C. Thêm vài dòng mô tả nếu muốn.",
    "how.s2.t": "Crawl trên máy bạn",
    "how.s2.d": "Playwright điều khiển chính Chrome của bạn. Rust cắt screenshot thành section, rút gọn DOM và đo màu, font, spacing trước khi gửi cho AI.",
    "how.s3.t": "Duyệt 3 bản mô tả",
    "how.s3.d": "Style Guide, Flow Map và Feature Spec ở dạng JSON trung lập nền tảng. Bỏ bước, thêm field, đổi màu tuỳ ý.",
    "how.s4.t": "Sinh code, chỉnh, xuất",
    "how.s4.d": "Nhận dự án Next.js + Tailwind + shadcn, chỉnh trong editor có sẵn và xuất ra repo hoàn toàn thuộc về bạn.",
    "desk.title": "Vì sao là ứng dụng desktop?",
    "desk.sub": "Vì crawl là phần khó nhất, và chạy trên máy bạn hiệu quả hơn nhiều so với chạy từ server.",
    "desk.c1.t": "Trình duyệt và IP của bạn",
    "desk.c1.d": "Web chặn crawler từ server thường xuyên hơn nhiều so với trình duyệt thật. Bạn còn có thể đăng nhập để app phân tích cả dashboard và trang thanh toán.",
    "desk.c2.t": "Record mode",
    "desk.c2.d": "Bạn tự click qua một flow, app ghi lại. Bản web không làm được, vì trình duyệt chặn việc ghi thao tác trên web khác trong iframe.",
    "desk.c3.t": "Key nằm trên máy bạn",
    "desk.c3.d": "API key lưu trong keychain của hệ điều hành, dữ liệu crawl và code sinh ra nằm trên ổ đĩa của bạn. Không gì đi qua server của chúng tôi.",
    "desk.c4.t": "Miễn phí trong giai đoạn beta",
    "desk.c4.d": "Trình duyệt chạy trên máy bạn và bạn dùng API key Claude của mình, nên bản beta có thể miễn phí.",
    "plug.title": "Nghiệp vụ là plugin, không phải AI đoán",
    "plug.sub": "Crawler chỉ thấy frontend. Vì vậy giỏ hàng, thanh toán và quản trị là plugin thật, đã kiểm thử, chạy trên backend dùng chung (Keystone + Postgres). AI chỉ restyle giao diện cho khớp thiết kế của bạn.",
    "plug.cart": "Giỏ hàng / Thanh toán",
    "plug.admin": "Quản trị",
    "plug.auth": "Đăng nhập",
    "plug.billing": "Thu phí định kỳ",
    "plug.blog": "Blog",
    "plug.booking": "Đặt lịch",
    "plug.ready": "Đã chạy",
    "plug.next": "Sắp có",
    "plug.shotAlt": "Tab Tính năng: bật Giỏ hàng và Admin, trang cửa hàng có nút Add to cart",
    "mob.eyebrow": "Trong lộ trình",
    "mob.title": "Bạn cần cả app mobile?",
    "mob.sub": "Bản mô tả trung lập nền tảng ngay từ đầu. Cùng một bản mô tả sau này có thể thành app Expo (React Native), dùng chung backend và plugin với template web. Chúng tôi sẽ bắt đầu làm khi đủ nhiều người cần, nên hãy cho biết trong form bên dưới.",
    "price.title": "Giá, nói thẳng",
    "price.now.tag": "Beta",
    "price.now.t": "Miễn phí",
    "price.now.d": "Mọi tính năng của bản beta, dùng API key Anthropic của bạn. Bạn trả Anthropic theo mức dùng, không trả gì cho chúng tôi.",
    "price.later.tag": "Sau này",
    "price.later.t": "Gói trả phí",
    "price.later.d": "Theo tháng, theo năm hoặc trọn đời, kèm plugin Pro, template dựng sẵn và hosting. Người trong waitlist được giá sớm.",
    "form.title": "Đăng ký chờ",
    "form.sub": "Chúng tôi sẽ email cho bạn khi mở beta. Năm câu hỏi nhanh giúp chúng tôi biết nên làm gì trước.",
    "form.email": "Email",
    "form.mobile": "Bạn có cần thêm app mobile (iOS / Android) không? <em>*</em>",
    "form.mobile.need": "Có, tôi cần app",
    "form.mobile.later": "Có thể sau này",
    "form.mobile.no": "Web là đủ",
    "form.builds": "Bạn sẽ làm gì? (chọn nhiều)",
    "form.builds.landing": "Landing page",
    "form.builds.saas": "Ứng dụng SaaS",
    "form.builds.shop": "Cửa hàng online",
    "form.builds.dashboard": "Dashboard",
    "form.builds.booking": "Web đặt lịch",
    "form.other": "Khác",
    "form.role": "Bạn là",
    "form.choose": "Chọn…",
    "form.role.indie": "Indie hacker / founder một mình",
    "form.role.freelancer": "Freelancer / agency",
    "form.role.startup": "Team startup",
    "form.role.company": "Lập trình viên ở công ty",
    "form.os": "Máy tính của bạn",
    "form.pricing": "Sau beta, bạn muốn hình thức nào?",
    "form.pricing.byok": "Miễn phí, dùng API key của tôi",
    "form.pricing.monthly": "Gói tháng có thêm tính năng",
    "form.pricing.lifetime": "Mua license trọn đời một lần",
    "form.pricing.unsure": "Chưa chắc",
    "form.note": "Còn gì nữa không? Web bạn muốn lấy phong cách, tính năng bạn cần…",
    "form.submit": "Đăng ký chờ",
    "form.fine": "Một email khi mở beta và thỉnh thoảng cập nhật tiến độ. Không spam, huỷ bất cứ lúc nào.",
    "faq.title": "Hỏi đáp",
    "faq.q1": "App có sao chép web của người khác không?",
    "faq.a1": "Không. App trích xuất cấu trúc và pattern: bố cục, khoảng cách, cỡ chữ, flow. Chữ, ảnh và logo được viết lại hoặc thay bằng placeholder. Bạn nhận về thiết kế của riêng mình, lấy cảm hứng từ các web tham khảo.",
    "faq.q2": "App dùng AI nào, tốn bao nhiêu?",
    "faq.a2": "Claude, qua API key Anthropic của bạn. App thu nhỏ screenshot và DOM trước khi gửi để tiết kiệm token. Trong beta bạn chỉ trả tiền cho Anthropic.",
    "faq.q3": "Hỗ trợ hệ điều hành nào?",
    "faq.a3": "App làm bằng Tauri cho macOS, Windows và Linux. Hãy chọn hệ điều hành trong form để chúng tôi biết nên ký và kiểm thử bản nào trước.",
    "faq.q4": "Cuối cùng tôi nhận được gì?",
    "faq.a4": "Một dự án Next.js + Tailwind + shadcn bình thường kèm các plugin bạn chọn. Không bị khoá: code là của bạn, deploy ở đâu cũng được. Nút deploy lên Cloudflare đang trong kế hoạch.",
    "faq.q5": "Khi nào mở beta?",
    "faq.a5": "Sắp tới. Luồng chính (URL thành landing page chỉnh sửa được, plugin giỏ hàng và quản trị) đã chạy. Người trong waitlist được dùng trước.",
  };

  const MSG = {
    en: {
      sending: "Sending…",
      ok: "You're on the list. We'll email you when the beta opens.",
      invalid_email: "Please enter a valid email.",
      invalid_mobile: "Please answer the mobile app question.",
      generic: "Something went wrong. Please try again in a moment.",
    },
    vi: {
      sending: "Đang gửi…",
      ok: "Bạn đã có tên trong danh sách. Chúng tôi sẽ email khi mở beta.",
      invalid_email: "Vui lòng nhập email hợp lệ.",
      invalid_mobile: "Vui lòng trả lời câu hỏi về app mobile.",
      generic: "Có lỗi xảy ra. Vui lòng thử lại sau ít phút.",
    },
  };

  const META = {
    en: { title: document.title },
    vi: { title: "AI Template Studio: biến web tham khảo thành Next.js SaaS template của bạn" },
  };

  // Snapshot the English copy from the HTML so switching back works.
  const EN = {};
  document.querySelectorAll("[data-i18n]").forEach((el) => (EN[el.dataset.i18n] ??= el.innerHTML));
  document.querySelectorAll("[data-i18n-alt]").forEach((el) => (EN[el.dataset.i18nAlt] ??= el.alt));

  let lang = "en";

  function apply(next) {
    lang = next === "vi" ? "vi" : "en";
    const dict = lang === "vi" ? VI : EN;
    document.documentElement.lang = lang;
    document.title = META[lang].title;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const v = dict[el.dataset.i18n];
      if (v != null) el.innerHTML = v;
    });
    document.querySelectorAll("[data-i18n-alt]").forEach((el) => {
      const v = dict[el.dataset.i18nAlt];
      if (v != null) el.alt = v;
    });
    document.querySelectorAll(".lang button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
    try { localStorage.setItem("lang", lang); } catch {}
  }

  const params = new URLSearchParams(location.search);
  let initial = params.get("lang");
  if (!initial) { try { initial = localStorage.getItem("lang"); } catch {} }
  if (!initial) initial = (navigator.language || "").toLowerCase().startsWith("vi") ? "vi" : "en";
  apply(initial);

  document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => apply(b.dataset.lang)));
  document.getElementById("year").textContent = new Date().getFullYear();

  // Waitlist form
  const form = document.getElementById("waitlist-form");
  const msg = form.querySelector(".form-msg");
  const button = form.querySelector("button[type=submit]");
  const source = (params.get("utm_source") || params.get("ref") || document.referrer && new URL(document.referrer).hostname || "").slice(0, 64);

  const show = (key, cls) => {
    msg.textContent = MSG[lang][key] || MSG[lang].generic;
    msg.className = "form-msg " + (cls || "");
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const email = String(data.get("email") || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return show("invalid_email", "err");
    if (!data.get("mobile")) return show("invalid_mobile", "err");

    const body = {
      email,
      mobile: data.get("mobile"),
      builds: data.getAll("builds"),
      role: data.get("role") || null,
      os: data.get("os") || null,
      pricing: data.get("pricing") || null,
      note: data.get("note") || null,
      website: data.get("website") || "",
      lang,
      source: source || null,
    };

    button.disabled = true;
    show("sending");
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.ok) {
        form.classList.add("done");
        show("ok", "ok");
      } else {
        show(out.error, "err");
      }
    } catch {
      show("generic", "err");
    } finally {
      button.disabled = false;
    }
  });
})();
