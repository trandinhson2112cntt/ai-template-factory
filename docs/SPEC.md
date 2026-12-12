# Spec v0.2: Style Guide · Flow Map · Feature Spec

Bước 2 của lộ trình: chốt hợp đồng JSON giữa các bước **phân tích**, **người dùng duyệt** và **sinh code**.

```
URL tham khảo (vai trò: style / flow / feature)
        │ crawl + Rust + Claude
        ▼
UI IR (bố cục từng màn hình)  ──┐
                                ├─►  TemplateSpec (bản gộp, người dùng duyệt)  ──►  generator plugin
3 bản mô tả AI sinh ra:         │        status: draft → reviewed → approved          ├─ nextjs-tailwind (web)
  • Style Guide  (trông thế nào)│                                                    ├─ react-native-expo (iOS/Android)
  • Flow Map     (đi thế nào)   │                                                    └─ flutter, swiftui… (sau)
  • Feature Spec (làm được gì) ─┘
```

Nguồn chuẩn duy nhất: `spec/src/*.mjs` (zod). JSON Schema cho ngôn ngữ khác nằm ở `schema/*.schema.json`, tạo bằng `npm run spec:export`.

## Nguyên tắc chung (để sau này sinh được cả mobile)

1. **Không dùng thuật ngữ web.** Không có HTML tag, CSS, Tailwind, shadcn. Chỉ dùng các **primitive** chung (`button`, `card`, `tab_bar`, `sheet`…). Mỗi generator tự ánh xạ sang shadcn, SwiftUI, Compose hay Flutter.
2. **Đơn vị logic 1x**: 1 = 1 CSS px = 1 iOS pt = 1 Android dp. Bóng đổ ghi bằng số (`y`, `blur`, `spread`, `color`).
3. **Size class** thay cho breakpoint web: `compact` (điện thoại), `regular` (tablet), `wide` (desktop). Số cột, kiểu điều hướng… đều ghi theo 3 mức này.
4. **Route trung lập** (`/products/:product_id`) dùng làm URL trên web và deep link trên mobile.
5. **Id dạng snake_case** và mọi liên kết đều đi qua id. Trình kiểm tra sẽ báo lỗi khi một id không tồn tại.
6. **Trường tùy chọn là `null`, không bỏ key.** Nhờ vậy chính các schema này dùng được làm structured output cho Claude.

## Token

| Namespace | Ví dụ | Định nghĩa ở |
|---|---|---|
| `color.<role>` | `color.primary`, `color.on_primary` | `style_guide.color.roles` (17 vai trò cố định, mỗi vai trò có `light` và `dark`) |
| `color.<tên>` | `color.honey_dark` | `style_guide.color.palette` |
| `type.<role>` | `type.h1`, `type.button` | `style_guide.typography.scale` |
| `space.<i>` | `space.4` | phần tử thứ i của `style_guide.space.scale` |
| `radius.<key>` | `radius.md`, `radius.pill` | `style_guide.radius` |
| `elevation.<level>` | `elevation.1` | `style_guide.elevation` |
| `motion.<fast/normal/slow>` | `motion.normal` | `style_guide.motion` |
| `breakpoint.<compact/regular>` | | `style_guide.layout.breakpoints` |

## Style Guide (`spec/src/style-guide.mjs`)

Gồm màu (light/dark, palette, gradient), typography (3 họ font kèm fallback và nguồn/giấy phép, thang chữ theo vai trò), space, radius, elevation, motion, layout (breakpoint, độ rộng tối đa, lưới theo size class), **components** (variant, size, state của từng primitive, mọi giá trị đều là token), icon, hình ảnh, giọng văn, accessibility và `sources` (lấy từ URL nào).

Các node trong UI IR tham chiếu variant theo tên (`variant: "filled"`). Generator chỉ cần dựng các variant được khai báo ở đây.

## Flow Map (`spec/src/flow-map.mjs`)

- `navigation`: kiểu điều hướng theo size class (ví dụ `tab_bar` trên điện thoại, `top_bar` trên desktop), cùng các mục chính và phụ.
- `screens`: id, loại màn hình, quyền truy cập (`public`, `signed_in`, `role`), route và params (gắn với entity), `ui_screen_id` trỏ tới bố cục đã crawl, các trạng thái cần thiết kế (`loading`, `empty`, `error`…).
- `transitions`: từ màn nào sang màn nào, do thao tác gì, có điều kiện gì, hiển thị kiểu gì (`push`, `modal`, `sheet`, `tab_switch`…), mang theo dữ liệu gì.
- `flows`: hành trình người dùng theo từng bước, mỗi bước gắn với một transition, kèm role thực hiện, feature liên quan và edge case.

## Feature Spec (`spec/src/feature-spec.mjs`)

- `product`: tên, mô tả, người dùng, nền tảng (`web`, `ios`, `android`), ngôn ngữ.
- `roles`, `entities`: mô hình dữ liệu trung lập với backend. Trường có kiểu như `money`, `ref`, `enum`, `image`… Generator sẽ ánh xạ sang Keystone list, Prisma hay Firestore. Không cần khai báo `id`, `created_at`, `updated_at`.
- `features`: mức ưu tiên, **plugin** dựng sẵn (`auth`, `cart`, `checkout`, `billing`, `admin`, `blog`, `booking`…), user story, tiêu chí nghiệm thu, các màn hình và entity liên quan, **operations** (CRUD hoặc custom, ai được gọi, phạm vi `own`, `organization` hay `any`), tích hợp (payment, email…).
- `non_functional`, `out_of_scope`, `open_questions`.

## TemplateSpec (`spec/src/template-spec.mjs`)

Gộp `sources`, `style_guide`, `flow_map`, `feature_spec`, `ui_screens` (UI IR), `targets` (nền tảng và generator) và `status`. `checkReferences()` kiểm tra các điểm sau:

- **Lỗi** (generator sẽ hỏng): id trùng; id màn hình, entity, role, feature, transition hoặc source không tồn tại; token không có trong Style Guide; route có `:param` mà không khai báo; trường `ref` không có entity; `enum` rỗng; bật dark mode mà thiếu màu dark; bước trong flow không khớp với transition; hai màn hình trùng route.
- **Cảnh báo**: màn hình không có đường nào đi tới; màn hình không thuộc feature nào; variant chưa khai báo trong Style Guide; tab bar quá 5 mục; feature không có tiêu chí nghiệm thu; target không nằm trong `product.platforms`.

```bash
npm run spec:validate -- samples/roastery-shop.template-spec.json
npm run spec:test
npm run spec:export
```

`samples/roastery-shop.template-spec.json` là ví dụ đầy đủ: style lấy từ crates.io, luồng mua hàng, các tính năng của một shop cà phê, target là web và iOS/Android.

## Chuyển động (UI IR 0.3)

- `design_tokens.motion`: `fast_ms`, `normal_ms`, `slow_ms`, `easing` (CSS easing hoặc `cubic-bezier(...)`), `intensity` (`none`/`subtle`/`moderate`/`expressive`), `respects_reduced_motion`.
- `sections[].animations[]`: mỗi phần tử có `trigger` (`load`, `scroll_into_view`, `scroll_progress`, `hover`, `click`, `loop`), `effect` (ví dụ `fade_up`, `scale`, `lift`, `glow`, `float`, `marquee`), `target` (vai trò node, ví dụ `feature_card`, `whole_section`), `duration_ms`, `delay_ms`, `stagger_ms`, `easing`, `notes`.
- Giá trị lấy từ dữ liệu crawl đo được (transition, keyframes, reveal khi cuộn, hover, khung hình hero). Claude không được tự thêm hiệu ứng không có trên trang gốc.
- Generator web dùng CSS thuần. Generator mobile sau này ánh xạ cùng các giá trị này sang Reanimated / Flutter animations / SwiftUI.

## Plugin (bước 5)

UI IR và site.json không chứa logic nghiệp vụ. Section `product_grid`, `cart`, `product_detail`, `auth`, `data_table`... chỉ mô tả giao diện; plugin dựng sẵn thay thế chúng bằng component có logic (ví dụ plugin Cart thay `product_grid` bằng lưới có nút thêm vào giỏ). Plugin khai báo trong `src/plugins/<id>/plugin.json` của template, bật theo từng site qua `site.json` `plugins`. Phần `core/` của plugin không phụ thuộc web nên generator mobile dùng lại được.

## Quy ước phiên bản

`spec_version` (hiện là `0.2`) và `ir_version` (hiện là `0.3`) tăng mỗi khi có thay đổi phá vỡ tương thích. Generator khai báo những phiên bản nó hỗ trợ.

## Bước tiếp theo đề xuất

- Viết prompt cho Claude sinh ra 3 bản mô tả từ UI IR và token đo được (dùng chính các schema này làm structured output), rồi gộp thành TemplateSpec ở trạng thái `draft`.
- Làm UI duyệt và chỉnh sửa trong app Tauri. Sau mỗi lần sửa, chạy `checkReferences()` để báo lỗi ngay.
- Bước 3: generator `nextjs-tailwind` đọc TemplateSpec ở trạng thái `approved`.
