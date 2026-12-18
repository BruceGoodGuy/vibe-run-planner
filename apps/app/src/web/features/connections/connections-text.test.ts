import { describe, expect, it } from 'vitest';
import { pullSummary, pushSummary } from './connections-text';

const today = '2026-12-17' as never;
const item = (status: 'pending' | 'sent' | 'error', extra = {}) => ({
  workoutId: '00000000-0000-4000-8000-000000000001',
  date: today,
  status,
  error: null,
  at: null,
  ...extra,
});

describe('pushSummary', () => {
  it('chưa có key thì báo chưa kết nối, không cho thử lại', () => {
    expect(pushSummary({ connected: false, today, items: [] })).toMatchObject({
      status: 'Chưa kết nối',
      retry: false,
    });
  });

  it('có bài lỗi thì đếm, nêu lý do và cho thử lại', () => {
    const text = pushSummary({
      connected: true,
      today,
      items: [item('sent'), item('error', { error: 'unauthorized' }), item('error')],
    });
    expect(text).toMatchObject({ tone: 'err', status: '2 bài chưa gửi được', retry: true });
    expect(text.detail).toBe('intervals.icu từ chối API key.');
  });

  it('đếm bài đã gửi, chờ gửi và lần gửi cuối', () => {
    const text = pushSummary({
      connected: true,
      today,
      items: [
        item('sent', { at: '2026-12-16T01:00:00.000Z' }),
        item('sent', { at: '2026-12-17T02:30:00.000Z' }),
        item('pending'),
      ],
    });
    expect(text.status).toBe('Đã kết nối');
    expect(text.detail).toMatch(/^2 bài đã gửi · 1 bài chờ gửi · lần gửi cuối 09:30/);
  });
});

describe('pullSummary', () => {
  it('chưa đồng bộ lần nào', () => {
    expect(pullSummary({ source: 'intervals_icu', lastSyncedAt: null }).status).toBe(
      'Chưa đồng bộ',
    );
  });
  it('hiện lần cuối theo giờ Việt Nam', () => {
    expect(
      pullSummary({ source: 'intervals_icu', lastSyncedAt: '2026-12-17T00:05:00.000Z' }).detail,
    ).toMatch(/^Lần cuối 07:05/);
  });
});
