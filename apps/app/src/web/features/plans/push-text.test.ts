import { LocalDateSchema, type WorkoutPushItem } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { pushText } from './push-text';

const day = (value: string) => LocalDateSchema.parse(value);
const overview = { connected: true, today: day('2026-12-17'), items: [] };
const item = (part: Partial<WorkoutPushItem>): WorkoutPushItem => ({
  workoutId: 'fc4f3ee3-aa36-40a0-8706-2a5bd743cf17',
  date: day('2026-12-18'),
  status: 'pending',
  error: null,
  at: null,
  ...part,
});

describe('pushText', () => {
  it('đã gửi: ghi giờ Việt Nam, không nói đã tới đồng hồ', () => {
    const text = pushText(overview, item({ status: 'sent', at: '2026-12-17T01:05:00.000Z' }));
    expect(text.title).toBe('Đã gửi lên intervals.icu');
    expect(text.detail).toContain('08:05');
    expect(text.retry).toBe(false);
  });

  it('cửa sổ 14 ngày tính cả hôm nay: 30/12 là ngày cuối, 31/12 chờ tới 18/12', () => {
    expect(pushText(overview, item({ date: day('2026-12-30') })).title).toBe(
      'Chờ gửi lên intervals.icu',
    );
    expect(pushText(overview, item({ date: day('2026-12-31') })).detail).toBe(
      'App gửi lên intervals.icu từ 18/12.',
    );
  });

  it('lỗi còn lượt thì tự thử lại, hết lượt hoặc key bị từ chối mới có nút gửi lại', () => {
    const waiting = pushText(overview, item({ error: 'network' }));
    expect(waiting.detail).toContain('App sẽ tự thử lại.');
    expect(waiting.retry).toBe(false);
    const stopped = pushText(overview, item({ status: 'error', error: 'unauthorized' }));
    expect(stopped.detail).toContain('Cần kết nối lại');
    expect(stopped.retry).toBe(true);
  });

  it('chưa có API key: nói chưa kết nối, không hứa sẽ gửi', () => {
    expect(pushText({ ...overview, connected: false }, item({}))).toEqual({
      tone: 'neutral',
      title: 'Chưa kết nối intervals.icu',
      retry: false,
    });
  });
});
