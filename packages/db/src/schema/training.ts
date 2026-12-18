import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { userIdColumn } from './auth';
import { bpm, idColumn, isoTime, jsonText, localDate, meters, seconds } from './columns';

/*
 * Cô lập theo người dùng ngay trong DB: bảng con trỏ tới bảng cha bằng FK GHÉP (id, user_id), nên
 * dòng của người này không thể tham chiếu dòng của người khác dù repo có sai. Bảng cha vì thế có
 * UNIQUE(id, user_id). FK ghép có cột NULL thì SQLite bỏ qua (tham chiếu tuỳ chọn vẫn được).
 */

/**
 * Hồ sơ dạng khoá–giá trị (spec §1.1–1.2): race, lịch sống, gym, chấn thương, PAR-Q+, HRmax, LTHR…
 * Hạn dùng tính từ `recorded_at`, không lưu.
 */
export const profileItems = sqliteTable(
  'profile_items',
  {
    userId: userIdColumn(),
    key: text('key').notNull(),
    /** JSON, schema theo từng key (T11). */
    value: jsonText('value').notNull(),
    source: text('source', { enum: ['user', 'garmin'] }).notNull(),
    recordedAt: isoTime('recorded_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

export const shoes = sqliteTable(
  'shoes',
  {
    id: idColumn(),
    userId: userIdColumn(),
    name: text('name').notNull(),
    initialDistanceM: meters('initial_distance_m').notNull().default(0),
    /** Mốc thay riêng của đôi giày. NULL: dùng mốc mặc định của app (T22). */
    replaceAtM: meters('replace_at_m'),
    retiredAt: isoTime('retired_at'),
    createdAt: isoTime('created_at').notNull(),
  },
  (t) => [index('shoes_user_idx').on(t.userId), uniqueIndex('shoes_id_user_uq').on(t.id, t.userId)],
);

/** Buổi chạy đồng bộ về. Khoá (user, source, source_activity_id) để đồng bộ lại không nhân đôi. */
export const activities = sqliteTable(
  'activities',
  {
    id: idColumn(),
    userId: userIdColumn(),
    source: text('source', { enum: ['garmin', 'fit_upload', 'manual'] }).notNull(),
    sourceActivityId: text('source_activity_id').notNull(),
    startAt: isoTime('start_at').notNull(),
    localDate: localDate('local_date').notNull(),
    sport: text('sport').notNull(),
    /** Tên do người dùng/thiết bị đặt: dữ liệu không tin cậy, không đưa thẳng vào prompt. */
    name: text('name'),
    durationS: seconds('duration_s').notNull(),
    distanceM: meters('distance_m').notNull(),
    elevationGainM: meters('elevation_gain_m'),
    avgHr: bpm('avg_hr'),
    maxHr: bpm('max_hr'),
    /** Khoá R2 của file FIT gốc (T10). */
    fitObjectKey: text('fit_object_key'),
    /** Giày của chính người dùng (FK ghép). Giày đã dùng thì "nghỉ" (`retired_at`), không xoá. */
    shoeId: text('shoe_id'),
    /** Buổi kế hoạch đã ghép (T21). Không FK để xoá plan không mất buổi chạy. */
    matchedWorkoutId: text('matched_workout_id'),
    /** JSON: chỉ số sau buổi chạy (spec §11.2), kèm phiên bản công thức. */
    metrics: jsonText('metrics'),
    metricsVersion: integer('metrics_version'),
    /**
     * JSON đường chạy đã cắt 200 m đầu/cuối và rút gọn (T67, `ActivityRouteSchema`). NULL: chưa có.
     * Chuỗi `'null'`: người dùng đã xoá, đồng bộ lại không ghi lại. Đừng đổi `'null'` thành NULL.
     */
    route: jsonText('route_json'),
    createdAt: isoTime('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('activities_source_uq').on(t.userId, t.source, t.sourceActivityId),
    uniqueIndex('activities_id_user_uq').on(t.id, t.userId),
    foreignKey({ columns: [t.shoeId, t.userId], foreignColumns: [shoes.id, shoes.userId] }),
    index('activities_user_date_idx').on(t.userId, t.localDate),
    // T22: buổi liền trước/sau theo giờ bắt đầu, và tổng km theo giày.
    index('activities_user_start_idx').on(t.userId, t.startAt),
    index('activities_user_shoe_idx').on(t.userId, t.shoeId),
    check('activities_duration_nonneg', sql`${t.durationS} >= 0`),
    check('activities_distance_nonneg', sql`${t.distanceM} >= 0`),
  ],
);

export const laps = sqliteTable(
  'laps',
  {
    id: idColumn(),
    activityId: text('activity_id').notNull(),
    userId: userIdColumn(),
    lapIndex: integer('lap_index').notNull(),
    durationS: seconds('duration_s').notNull(),
    distanceM: meters('distance_m').notNull(),
    avgHr: bpm('avg_hr'),
    maxHr: bpm('max_hr'),
    avgCadence: integer('avg_cadence'),
  },
  (t) => [
    uniqueIndex('laps_activity_idx_uq').on(t.activityId, t.lapIndex),
    foreignKey({
      columns: [t.activityId, t.userId],
      foreignColumns: [activities.id, activities.userId],
    }).onDelete('cascade'),
  ],
);

/** Một dòng mỗi người mỗi ngày: nhịp tim nghỉ, HRV ban đêm, giấc ngủ (spec §1.1–1.2). */
export const healthDaily = sqliteTable(
  'health_daily',
  {
    userId: userIdColumn(),
    localDate: localDate('local_date').notNull(),
    restingHr: bpm('resting_hr'),
    hrvMs: integer('hrv_ms'),
    sleepDurationS: seconds('sleep_duration_s'),
    sleepScore: integer('sleep_score'),
    /** VO2 max chạy bộ do Garmin ước tính (T64); app chỉ hiển thị, không tính. */
    vo2max: real('vo2max'),
    source: text('source', { enum: ['garmin', 'manual'] }).notNull(),
    updatedAt: isoTime('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.localDate] })],
);

/** Mốc đồng bộ của mỗi nguồn (T09): lần kéo cuối và con trỏ phân trang. */
export const syncState = sqliteTable(
  'sync_state',
  {
    userId: userIdColumn(),
    source: text('source', { enum: ['garmin', 'intervals_icu'] }).notNull(),
    lastSyncedAt: isoTime('last_synced_at').notNull(),
    cursor: text('cursor'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.source] })],
);

/**
 * Lỗi đồng bộ gần nhất của mỗi nguồn (T62). Chỉ lưu mã lỗi đã phân loại, không lưu nội dung từ nguồn.
 * Xoá khi một lượt đồng bộ thành công.
 */
export const syncErrors = sqliteTable(
  'sync_errors',
  {
    userId: userIdColumn(),
    source: text('source', { enum: ['garmin', 'intervals_icu'] }).notNull(),
    code: text('code').notNull(),
    failedAt: isoTime('failed_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.source] })],
);

/** Check-in sau buổi chạy (spec §1.2). `client_id` để hàng đợi offline (T31) gửi lại không nhân đôi. */
export const checkins = sqliteTable(
  'checkins',
  {
    id: idColumn(),
    userId: userIdColumn(),
    activityId: text('activity_id'),
    workoutId: text('workout_id'),
    rpe: integer('rpe'),
    /** JSON: mảng vị trí đau (`PainLocation`), rỗng là không đau (T22). */
    pain: jsonText('pain'),
    legsFeel: integer('legs_feel'),
    /** Ghi chú tự do: dữ liệu không tin cậy. */
    note: text('note'),
    clientId: text('client_id').notNull(),
    createdAt: isoTime('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('checkins_client_uq').on(t.userId, t.clientId),
    // T22: check-in mới nhất của một buổi, và buổi chưa check-in.
    index('checkins_user_activity_idx').on(t.userId, t.activityId),
    foreignKey({
      columns: [t.activityId, t.userId],
      foreignColumns: [activities.id, activities.userId],
    }).onDelete('cascade'),
    check('checkins_rpe_range', sql`${t.rpe} IS NULL OR (${t.rpe} BETWEEN 0 AND 10)`),
  ],
);
