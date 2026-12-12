import {
  ArcRing,
  Button,
  Callout,
  CapsuleBarChart,
  Card,
  Field,
  HeroCard,
  IconCalendar,
  IconChart,
  IconInfo,
  IconButton,
  IconHome,
  IconInbox,
  IconShield,
  IconSwap,
  Pill,
  ScheduleList,
  ScheduleRow,
  Segmented,
  SourceTag,
  StickyActionBar,
  StickyHeader,
  TabBar,
  type CapsuleBar,
  type TabItem,
} from '@run-planner/ui';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { getTheme, setTheme, subscribeToTheme } from '../lib/theme';
import { ComponentGallery } from './ComponentGallery';

/** Chuỗi đánh dấu: scripts/assert-no-dev-ui.cjs tìm chuỗi này để chắc trang dev không lọt vào bản build. */
export const DEV_UI_MARKER = 'rp-dev-ui-gallery';

// Số liệu mẫu theo màn MToday (giả định hôm nay là thứ Năm 17/12/2026).
const week: CapsuleBar[] = [
  { label: 'T2', value: 0, valueText: '0', kind: 'rest' },
  { label: 'T3', value: 11.4, valueText: '11,4', kind: 'done', isPeak: true },
  { label: 'T4', value: 0, valueText: '0', kind: 'rest' },
  {
    label: 'T5',
    value: 8.6,
    valueText: "55'",
    kind: 'planned',
    isToday: true,
    srText: 'hôm nay threshold 55 phút',
  },
  { label: 'T6', value: 0, valueText: '0', kind: 'rest' },
  { label: 'T7', value: 7, valueText: "45'", kind: 'planned', srText: 'easy 45 phút' },
  { label: 'CN', value: 12, valueText: '12', kind: 'planned', srText: 'long 12 km' },
];

const tabs: TabItem[] = [
  { href: '/', label: 'Hôm nay', icon: <IconHome /> },
  { href: '/plans', label: 'Plan', icon: <IconCalendar /> },
  { href: '/insights', label: 'Chỉ số', icon: <IconChart /> },
  { href: '/inbox', label: 'Đề xuất', icon: <IconInbox />, badge: 2, badgeLabel: '2 đề xuất mới' },
  { href: '/settings', label: 'Cài đặt', icon: <IconShield /> },
];

const periods = [
  { value: '4w', label: '4 tuần' },
  { value: '12w', label: '12 tuần' },
  { value: 'all', label: 'Tất cả', disabled: true },
] as const;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="m-0 text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Trang soát design system (chỉ khi dev): mọi component, biến thể và trạng thái. */
export function UiGallery() {
  const [period, setPeriod] = useState<'4w' | '12w' | 'all'>('4w');
  const [picked, setPicked] = useState(false);
  const theme = useSyncExternalStore(subscribeToTheme, getTheme);
  const isDark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div data-dev-ui={DEV_UI_MARKER} className="mx-auto flex min-h-dvh max-w-[430px] flex-col">
      <StickyHeader backHref="/" backLabel="Trang chủ" />
      <main className="flex flex-col gap-8 px-5 pt-4 pb-6">
        <header>
          <p className="m-0 text-sm text-ink-2">Chỉ có khi chạy dev</p>
          <h1 className="m-0 mt-0.5 text-[28px] font-bold">Bộ component</h1>
          <Button variant="secondary" onClick={() => setTheme(isDark ? 'light' : 'dark')}>
            {isDark ? 'Chế độ sáng' : 'Chế độ tối'}
          </Button>
        </header>

        <Section id="sec-button" title="Button">
          <Button>Đổi theo đề xuất</Button>
          <Button variant="secondary" icon={<IconSwap size={18} />}>
            Đổi lịch tuần
          </Button>
          <Button variant="ghost">Bỏ qua</Button>
          <IconButton aria-label="Thông tin component">
            <IconInfo size={18} />
          </IconButton>
          <Button href="/plans" variant="secondary">
            Xem plan
          </Button>
          <div className="flex gap-2">
            <Button disabled fullWidth>
              Đang lưu
            </Button>
            <Button variant="secondary" href="/plans" disabled fullWidth>
              Link tắt
            </Button>
          </div>
        </Section>

        <Section id="sec-pill" title="Pill và SourceTag">
          <div className="flex flex-wrap gap-2">
            <Pill>Trung tính</Pill>
            <Pill tone="good" caps>
              Tốt
            </Pill>
            <Pill tone="warn" caps>
              Thấp
            </Pill>
            <Pill tone="err" caps>
              Lỗi
            </Pill>
            <Pill tone="cobalt">Cobalt</Pill>
            <Pill tone="lime">Hôm nay</Pill>
          </div>
          <div className="flex flex-wrap gap-2">
            <SourceTag source="garmin" detail="06:40" />
            <SourceTag source="app" />
            <SourceTag source="formula" />
            <SourceTag source="rule" />
            <SourceTag source="ai" />
          </div>
        </Section>

        <Section id="sec-card" title="Card và Callout">
          <Card
            title="Mức sẵn sàng"
            aside={
              <Pill tone="warn" caps>
                Thấp
              </Pill>
            }
          >
            <div className="flex items-center gap-3.5">
              <ArcRing label="Điểm sẵn sàng" value={38} max={100} />
              <p className="m-0 text-[13px] leading-normal text-warn">
                Ngủ thiếu 2h, HRV dưới nền 48–58.
              </p>
            </div>
            <Callout badge="Quy tắc app đề xuất">
              Đổi bài threshold hôm nay thành 40&apos; easy, dời threshold sang thứ Sáu 18/12.
            </Callout>
            <SourceTag source="rule" detail="tính bằng quy tắc trong app" />
          </Card>
          <Card title="Kiểm tra mục tiêu" tone="warn">
            <p className="m-0 text-[15px] leading-normal">
              Từ 1:40:09 xuống 1:35:00 cần nhanh hơn khoảng 5%.
            </p>
            <SourceTag source="rule" detail="ước tính từ thể lực hiện tại" />
          </Card>
        </Section>

        <Section id="sec-hero" title="HeroCard">
          <HeroCard
            label="Bài gốc · threshold"
            source={
              <Pill tone="on-cobalt" dot>
                Epix · 06:12
              </Pill>
            }
            title="3 × 1,6 km · khoảng 55 phút"
            value="4:12–4:20"
            unit="pace / km"
          >
            <div className="flex flex-wrap gap-2">
              <SourceTag source="garmin" onCobalt />
              <SourceTag source="app" onCobalt />
            </div>
            <Button variant="inverse" href="/workout">
              Chi tiết bài
            </Button>
          </HeroCard>
        </Section>

        <Section id="sec-chart" title="Biểu đồ">
          <Card title="Tuần này" aside={<span className="text-sm">11,4 / 31 km</span>}>
            <CapsuleBarChart title="Km theo ngày" bars={week} max={12} unit="km" />
            <SourceTag source="garmin" />
          </Card>
          <Card title="Vòng 300°">
            <div className="flex gap-4">
              <ArcRing label="Tuân thủ plan" value={82} max={100} sweep={300} />
              <ArcRing label="Km tuần" value={11.4} max={31} sweep={300} size={112} />
            </div>
            <SourceTag source="app" detail="từ dữ liệu Garmin" />
          </Card>
        </Section>

        <Section id="sec-schedule" title="ScheduleRow">
          <ScheduleList aria-label="Các tuần của plan">
            <ScheduleRow
              title="Tuần 1 · Nền"
              description="07/12 · 4 buổi · 28 km"
              trailing="Xong"
            />
            <ScheduleRow
              title="Tuần 2 · Test lấy pace"
              description="14/12 · Test 5K · 12 km"
              active="today"
              href="/plans"
            />
            <ScheduleRow
              title="Ngưỡng + VO2"
              description="21/12 · 6 × 800 m · 12 km"
              href="/plans"
            />
            <ScheduleRow
              title="Plan HM"
              description={picked ? 'Đang chọn' : 'Bấm để chọn'}
              active={picked ? 'selected' : undefined}
              onClick={() => setPicked((p) => !p)}
            />
          </ScheduleList>
        </Section>

        <Section id="sec-form" title="Segmented và Field">
          <Segmented
            label="Khoảng thời gian"
            options={periods}
            value={period}
            onChange={setPeriod}
          />
          <Segmented
            label="Nhóm bị tắt"
            options={periods}
            value="4w"
            onChange={() => undefined}
            disabled
          />
          <Field label="Mục tiêu" defaultValue="1:35:00" inputMode="numeric" />
          <Field
            label="Ngày ghi nhận"
            type="date"
            defaultValue="2027-05-16"
            hint="Ngày dữ liệu được ghi nhận"
          />
          <Field label="Km tuần" defaultValue="-5" error="Km tuần phải lớn hơn 0" />
          <Field label="Nguồn" defaultValue="Garmin" disabled />
        </Section>

        <ComponentGallery />

        <Section id="sec-sticky" title="StickyActionBar">
          <div className="overflow-hidden rounded-[20px] border border-hairline">
            <p className="m-0 px-5 py-4 text-sm text-ink-2">
              Bên dưới còn thanh tab nên không chừa vùng an toàn lần nữa.
            </p>
            <StickyActionBar safeArea={false}>
              <Button fullWidth>Lưu bài tập</Button>
            </StickyActionBar>
          </div>
        </Section>
      </main>
      <TabBar items={tabs} currentHref="/" />
    </div>
  );
}
