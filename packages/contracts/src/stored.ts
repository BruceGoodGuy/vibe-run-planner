import { z } from 'zod';
import { ACTIVITY_METRICS_VERSION, ActivityMetricsV1Schema } from './activity-analysis';
import type { LocalDate } from './local-date';

/**
 * Bản ghi lưu trong D1 (T08). Kiểu dùng chung cho port (service) và repository (packages/db), để
 * service không phụ thuộc Drizzle. Thời điểm là ISO-8601 UTC; quãng đường mét, thời lượng giây.
 */

/** Thời điểm UTC từ `Date.prototype.toISOString()`. */
export type IsoTimestamp = string;

/** Lỗi chung của repository. `corrupt_row`: dữ liệu trong DB không qua được schema khi đọc. */
export type RepoError = 'not_found' | 'conflict' | 'corrupt_row';

export interface UserRecord {
  readonly id: string;
  readonly displayName: string;
  readonly createdAt: IsoTimestamp;
}

export const CredentialTransportsSchema = z.array(z.string().max(32)).max(16);

export interface CredentialRecord {
  readonly id: string;
  readonly userId: string;
  readonly credentialId: string;
  /** Khoá công khai COSE, base64url. */
  readonly publicKey: string;
  readonly signCount: number;
  readonly transports: readonly string[];
  readonly deviceLabel: string | null;
  readonly backedUp: boolean;
  readonly createdAt: IsoTimestamp;
  readonly lastUsedAt: IsoTimestamp | null;
}

export type NewCredential = Pick<
  CredentialRecord,
  'credentialId' | 'publicKey' | 'signCount' | 'transports' | 'deviceLabel' | 'backedUp'
>;

export interface SessionRecord {
  /** SHA-256 hex của ID phiên. ID thô không bao giờ lưu. */
  readonly idHash: string;
  readonly userId: string;
  readonly createdAt: IsoTimestamp;
  readonly expiresAt: IsoTimestamp;
  readonly lastSeenAt: IsoTimestamp;
  readonly revokedAt: IsoTimestamp | null;
  readonly deviceLabel: string | null;
}

export type LoginMethod = 'passkey' | 'recovery';
export type LoginResult = 'ok' | 'fail' | 'locked';

export interface LoginLogRecord {
  readonly id: string;
  readonly userId: string | null;
  readonly at: IsoTimestamp;
  readonly method: LoginMethod;
  readonly result: LoginResult;
  readonly deviceLabel: string | null;
  readonly country: string | null;
}

/** Phần lưu của một mã khôi phục: PBKDF2 của phần bí mật, salt riêng và số vòng (T07). */
export interface NewRecoveryCode {
  readonly codeHash: string;
  readonly salt: string;
  readonly iterations: number;
}

/** Tình trạng bộ mã khôi phục hiện hành. */
export interface RecoveryCodeSummary {
  readonly total: number;
  readonly remaining: number;
  readonly createdAt: IsoTimestamp;
}

/** Mục đích challenge gắn với một phiên (T07, schema bản 2). */
export type AccountChallengePurpose =
  'replace_recovery' | 'add_passkey' | 'remove_passkey' | 'register_passkey' | 'recover_passkey';

export type SecurityEventKind = 'email_failed' | 'passkey_added';

export interface SecurityEventRecord {
  readonly id: string;
  readonly at: IsoTimestamp;
  readonly event: SecurityEventKind;
}

/** Giá trị JSON bất kỳ; schema theo từng khoá hồ sơ sẽ chốt ở T11. */
export const ProfileValueSchema = z.json();
export type ProfileValue = z.infer<typeof ProfileValueSchema>;

export interface ProfileItemRecord {
  readonly key: string;
  readonly value: ProfileValue;
  readonly source: 'user' | 'garmin';
  readonly recordedAt: IsoTimestamp;
}

export type ActivitySource = 'garmin' | 'fit_upload' | 'manual';

export interface LapRecord {
  readonly lapIndex: number;
  readonly durationS: number;
  readonly distanceM: number;
  readonly avgHr: number | null;
  readonly maxHr: number | null;
  readonly avgCadence: number | null;
}

export const ActivityMetricsSchema = z.union([
  ActivityMetricsV1Schema,
  z
    .record(z.string(), z.json())
    .refine(
      (metrics) =>
        metrics.kind !== 'activity_analysis' || metrics.version !== ACTIVITY_METRICS_VERSION,
    ),
]);

export interface ActivityRecord {
  readonly id: string;
  readonly source: ActivitySource;
  readonly sourceActivityId: string;
  readonly startAt: IsoTimestamp;
  readonly localDate: LocalDate;
  readonly sport: string;
  readonly name: string | null;
  readonly durationS: number;
  readonly distanceM: number;
  readonly elevationGainM: number | null;
  readonly avgHr: number | null;
  readonly maxHr: number | null;
  readonly fitObjectKey: string | null;
  readonly shoeId: string | null;
  readonly metrics: z.infer<typeof ActivityMetricsSchema> | null;
  readonly metricsVersion: number | null;
  readonly matchedWorkoutId: string | null;
  readonly createdAt: IsoTimestamp;
  readonly laps: readonly LapRecord[];
}

/** Buổi chạy khi liệt kê: không kèm vòng (lấy vòng qua `activities.get`). */
export type ActivitySummary = Omit<ActivityRecord, 'laps'>;

/**
 * Dữ liệu từ nguồn đồng bộ. `shoeId`, `metrics`, `metricsVersion` do app gán: khi cập nhật, `null`
 * nghĩa là giữ giá trị đang có (đồng bộ lại không xoá giày hay chỉ số đã tính).
 */
export type NewActivity = Omit<ActivityRecord, 'id' | 'createdAt' | 'matchedWorkoutId'>;

export interface HealthDailyRecord {
  readonly localDate: LocalDate;
  readonly restingHr: number | null;
  readonly hrvMs: number | null;
  readonly sleepDurationS: number | null;
  readonly sleepScore: number | null;
  /** VO2 max chạy bộ của Garmin (T64). Thiếu khi bản ghi tạo trước T64 hoặc nguồn không có. */
  readonly vo2max?: number | null;
  readonly source: 'garmin' | 'manual';
  readonly updatedAt: IsoTimestamp;
}

export type SyncSource = 'garmin' | 'intervals_icu';

export interface SyncStateRecord {
  readonly source: SyncSource;
  readonly lastSyncedAt: IsoTimestamp;
  readonly cursor: string | null;
}
