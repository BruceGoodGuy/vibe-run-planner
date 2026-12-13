import {
  Button,
  Card,
  ChipGroup,
  ColumnChart,
  ConfirmDialog,
  DateField,
  DurationField,
  IconCalendar,
  IconClock,
  IconInfo,
  InfoNote,
  LineChart,
  ListGroup,
  ListRow,
  Pill,
  Popover,
  ProgressBar,
  SelectField,
  Sheet,
  Spinner,
  StatTile,
  Stepper,
  Switch,
  TimeField,
  useToast,
} from '@run-planner/ui';
import { useState } from 'react';

export function ComponentGallery() {
  const [date, setDate] = useState('2027-05-16');
  const [time, setTime] = useState('05:07');
  const [duration, setDuration] = useState(45);
  const [repeat, setRepeat] = useState(3);
  const [kind, setKind] = useState('threshold');
  const [days, setDays] = useState<string[]>(['T7']);
  const [notice, setNotice] = useState('');
  const toast = useToast();
  const points = [
    { label: 'T5', value: 8.6, kind: 'quality' },
    { label: 'T6', value: 0, kind: 'rest' },
    { label: 'T7', value: 7, kind: 'easy' },
    { label: 'CN', value: 12, kind: 'long' },
  ] as const;

  return (
    <>
      <Card title="Nhóm danh sách và trạng thái">
        <ListGroup aria-label="Kết nối mẫu">
          <ListRow
            icon={<IconCalendar size={18} />}
            title="Hồ sơ và race"
            description="Bán marathon"
            href="/settings"
          />
          <ListRow
            icon={<IconInfo size={18} />}
            title="Đồng hồ"
            value={
              <Pill tone="good" icon={<IconInfo size={14} />}>
                Đã kết nối
              </Pill>
            }
          />
          <ListRow title="Thông báo kết nối" onClick={() => setNotice('Đã kiểm tra kết nối')} />
          <ListRow title="Cấu hình bị tắt" onClick={() => undefined} disabled />
        </ListGroup>
        <Switch label="Thông báo nhắc chạy" defaultChecked />
        <Switch label="Đồng bộ tự động" disabled />
        <Stepper label="số lần lặp" min={1} max={5} value={repeat} onChange={setRepeat} />
        <Spinner />
        <InfoNote tone="warn" title="Chưa đồng bộ">
          Thử lại khi đồng hồ có mạng.
        </InfoNote>
      </Card>
      <Card title="Loại bài và ngày chạy">
        <ChipGroup
          label="Loại bài"
          tone="ink"
          options={[
            { value: 'interval', label: 'Interval' },
            { value: 'threshold', label: 'Threshold' },
            { value: 'easy', label: 'Easy' },
            { value: 'long', label: 'Long' },
            { value: 'test', label: 'Test', disabled: true },
          ]}
          value={kind}
          onChange={setKind}
        />
        <ChipGroup
          label="Ngày có thể chạy"
          multiple
          options={[
            { value: 'T6', label: 'T6' },
            { value: 'T7', label: 'T7' },
            { value: 'CN', label: 'CN' },
          ]}
          value={days}
          onChange={setDays}
        />
        <SelectField label="Thiết bị" defaultValue="epix">
          <option value="epix">Epix</option>
          <option value="khac">Thiết bị khác</option>
        </SelectField>
        <DateField
          label="Ngày race"
          value={date}
          onChange={setDate}
          today="2027-05-01"
          min="2027-05-09"
          max="2027-06-20"
          quickOptions={[
            { value: '2027-05-09', label: 'Sớm nhất 9/5' },
            { value: '2027-05-16', label: '16/5' },
            { value: '2027-05-30', label: '30/5' },
          ]}
          note={
            <InfoNote icon={<IconCalendar size={18} />}>
              Chọn từ 9/5 đến 20/6/2027. Dùng phím mũi tên để đổi ngày và Enter để chọn.
            </InfoNote>
          }
        />
        <TimeField
          value={time}
          onChange={setTime}
          quickOptions={['04:30', '05:00', '05:30', '06:00'].map((value) => ({
            value,
            label: value,
          }))}
          note={(draft) => (
            <InfoNote icon={<IconClock size={18} />} title={`Xuất phát lúc ${draft}`}>
              Bài chạy dài cuối tuần sẽ gợi ý giờ gần giờ này để bạn quen nhịp.
            </InfoNote>
          )}
        />
        <DurationField
          value={duration}
          onChange={setDuration}
          appearance="row"
          quickOptions={[30, 45, 60, 75, 90].map((value) => ({ value, label: String(value) }))}
        />
      </Card>
      <Card title="Hộp thoại và thông báo" tone="accent">
        <div className="flex flex-wrap gap-2">
          <Sheet
            title="Chi tiết bài tập"
            desktop="drawer"
            trigger={<Button variant="tinted">Mở bảng</Button>}
            footer={
              <Button fullWidth onClick={() => setNotice('Đã lưu bài tập')}>
                Lưu chi tiết
              </Button>
            }
          >
            <div className="grid gap-3">
              <StatTile label="Tổng quãng đường" value="10 km" note="Bài gốc" source="app" />
              <InfoNote title="Khởi động">15 phút chạy nhẹ.</InfoNote>
              <InfoNote tone="warn">Xem nhiệt độ trước khi chạy.</InfoNote>
            </div>
          </Sheet>
          <Popover
            title="Thời gian mục tiêu"
            showTitle
            trigger={<Button variant="tinted">Mở popover</Button>}
          >
            <Button variant="ghost" onClick={() => setNotice('Đã chọn mục tiêu')}>
              1:35:00
            </Button>
          </Popover>
          <ConfirmDialog
            title="Bỏ qua bài tập?"
            description="Bài tập sẽ được bỏ qua trong lịch."
            trigger={<Button variant="secondary">Mở xác nhận</Button>}
            confirmLabel="Bỏ qua bài"
            danger
            onConfirm={() => setNotice('Đã bỏ qua bài tập')}
          />
          <ConfirmDialog
            title="Thử đồng bộ?"
            description="Thiết bị hiện chưa có mạng."
            trigger={<Button variant="secondary">Mở xác nhận lỗi</Button>}
            onConfirm={() => Promise.reject(new Error('Offline'))}
          />
          <Button
            variant="secondary"
            onClick={() =>
              toast.show({
                title: 'Đã lưu thay đổi',
                onUndo: () => setNotice('Đã hoàn tác thay đổi'),
              })
            }
          >
            Hiện thông báo
          </Button>
        </div>
        <p className="m-0 text-[13px] text-ink-2" role="status">
          {notice}
        </p>
      </Card>
      <Card title="Chỉ số">
        <StatTile label="Nhịp tim nghỉ" value="54 nhịp/phút" note="Bình thường" source="garmin" />
        <ColumnChart label="Quãng đường theo ngày" data={points} unit="km" target={10} />
        <LineChart label="Xu hướng quãng đường" data={points} unit="km" />
        <ProgressBar label="Mức sẵn sàng" value={38} max={100} />
        <LineChart label="Xu hướng giấc ngủ" data={[]} />
        <SourceForCharts />
      </Card>
    </>
  );
}

function SourceForCharts() {
  return <Pill>Tính trong app</Pill>;
}
