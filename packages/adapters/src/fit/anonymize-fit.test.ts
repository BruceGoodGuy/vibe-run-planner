import { Decoder, Stream } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { anonymizeFit } from './anonymize-fit';
import { decodeFit } from './decode-fit';
import { encodeSyntheticRun, syntheticAt } from './synthetic-fit';

const FAKE_START = new Date('2031-05-05T06:00:00.000Z');

function original() {
  return encodeSyntheticRun({
    seconds: 300,
    laps: [
      {
        timestamp: syntheticAt(300),
        startTime: syntheticAt(0),
        totalTimerTime: 300,
        totalElapsedTime: 300,
        totalDistance: 1200,
        intensity: 'active',
        wktStepIndex: 1,
        startPositionLat: 123_456_789,
      },
    ],
  });
}

describe('anonymizeFit', () => {
  it('bỏ hồ sơ người dùng, thiết bị, mọi trường vị trí và serial', () => {
    const { bytes, kept, droppedFields } = anonymizeFit(original(), FAKE_START);
    const { messages } = new Decoder(Stream.fromByteArray(bytes)).read();
    expect(messages.userProfileMesgs).toBeUndefined();
    expect(messages.deviceInfoMesgs).toBeUndefined();
    const text = JSON.stringify(messages);
    for (const leaked of ['position', 'serial', 'Penn', 'weight', '123456789', '987654321']) {
      expect(text).not.toContain(leaked);
    }
    expect(kept).toEqual({ FILE_ID: 1, EVENT: 1, RECORD: 301, LAP: 1, SESSION: 1 });
    expect(droppedFields).toEqual(
      expect.arrayContaining(['positionLat', 'positionLong', 'serialNumber', 'startPositionLat']),
    );
  });

  it('dịch ngày nhưng giữ nguyên số đo', () => {
    const before = decodeFit(original());
    const after = decodeFit(anonymizeFit(original(), FAKE_START).bytes);
    expect(before.ok && after.ok).toBe(true);
    if (!before.ok || !after.ok) return;
    expect(after.value.session.startAt).toBe('2031-05-05T06:00:00.000Z');
    expect(after.value.laps[0]?.startAt).toBe('2031-05-05T06:00:00.000Z');
    expect({ ...after.value.session, startAt: null }).toEqual({
      ...before.value.session,
      startAt: null,
    });
    expect(after.value.records).toEqual(before.value.records);
    expect(after.value.timerEvents).toEqual(before.value.timerEvents);
    expect(after.value.laps.map((l) => ({ ...l, startAt: null }))).toEqual(
      before.value.laps.map((l) => ({ ...l, startAt: null })),
    );
  });

  it('file hỏng thì báo lỗi, không ghi ra gì', () => {
    const bad = original().slice(0, 100);
    expect(() => anonymizeFit(bad, FAKE_START)).toThrow('File FIT hỏng');
  });
});
