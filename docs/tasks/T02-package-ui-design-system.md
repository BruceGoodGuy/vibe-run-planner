# T02 · Package `ui`: design system

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | ui |
| Phụ thuộc | T01 |
| Nhãn | `ui` |
| Màn hình mẫu | Tất cả |
| Spec | DESIGN.md, skill athletic-telemetry-ui |

## Mục tiêu
Có bộ component dùng chung đúng Swiss Athletic Telemetry để mọi màn hình dựng từ đó.

## Phạm vi
- Token CSS (`tokens.css`) theo bảng màu vai trò trong `docs/DESIGN.md`; Tailwind config đọc từ token
- Tự host font Be Vietnam Pro (400/500/600/700) và JetBrains Mono trong `public/fonts`
- Component: `Button` (primary/secondary/ghost, pill), `Card` (bento), `HeroCard`, `Pill`, `SourceTag` (Garmin/Tính trong app/Quy tắc app/AI), `CapsuleBarChart`, `ArcRing`, `ScheduleRow`, `Callout` (viền cobalt), `Segmented`, `TabBar` (5 tab, vùng an toàn), `StickyHeader`, `StickyActionBar`, `Field` (label + input 16 px)
- Trang `/dev/ui` (chỉ bật khi dev) hiển thị mọi component để soát

## Ngoài phạm vi
- Màn hình nghiệp vụ

## Tiêu chí nghiệm thu
- [ ] Mọi component có prop rõ ràng, có trạng thái focus, disabled; vùng bấm ≥ 44 px
- [ ] Trang `/dev/ui` không có vi phạm axe mức serious/critical trên cả 2 profile
- [ ] Không có màu nào nằm ngoài token
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit test render (Testing Library) cho từng component
- E2E axe cho `/dev/ui`
- Test `CapsuleBarChart` và `ArcRing` có `role="img"` và `aria-label` mô tả số liệu

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
