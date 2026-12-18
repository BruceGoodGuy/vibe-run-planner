import {
  err,
  ok,
  type CheckinActivity,
  type LocalDate,
  type PushConfig,
  type PushMessage,
  type PushSubscriptionInput,
  type RepoError,
  type Result,
} from '@run-planner/contracts';
import type { UserRepos } from '@run-planner/db';
import { addDays } from '@run-planner/domain';
import type { Logger } from '../../lib/log';
import { pushMessage } from './message';
import { sendPush } from './sender';
import { importVapidKey, type VapidKeys } from './vapid';

const DAY_MS = 86_400_000;
const VN_OFFSET_H = 7;

export interface NotificationsDeps {
  readonly repo: UserRepos['pushSubscriptions'];
  readonly pendingCheckins: (
    from: LocalDate,
    limit: number,
  ) => Promise<Result<CheckinActivity[], RepoError>>;
  readonly today: () => LocalDate;
  readonly nowMs: () => number;
  /** `null`: chưa cấu hình VAPID, push tắt. */
  readonly vapid: VapidKeys | null;
  readonly fetcher: typeof fetch;
  readonly log: Logger;
}

export type SubscribeError = 'disabled' | 'endpoint_taken';

/** Web Push (T30): đăng ký, nội dung thông báo và lượt gửi. */
export function createNotificationsService(deps: NotificationsDeps) {
  /** Buổi chạy chưa check-in bắt đầu trong 24 giờ qua, mới nhất trước. */
  async function freshPending(): Promise<CheckinActivity[]> {
    const pending = await deps.pendingCheckins(addDays(deps.today(), -1), 5);
    if (!pending.ok) return [];
    const since = deps.nowMs() - DAY_MS;
    return pending.value.filter(({ startAt }) => Date.parse(startAt) >= since);
  }

  return {
    config(): PushConfig {
      return { publicKey: deps.vapid?.publicKey ?? null };
    },
    async subscribe(input: PushSubscriptionInput): Promise<Result<void, SubscribeError>> {
      if (!deps.vapid) return err('disabled');
      return (await deps.repo.save(input)) ? ok(undefined) : err('endpoint_taken');
    },
    unsubscribe(endpoint: string): Promise<void> {
      return deps.repo.remove(endpoint);
    },
    async message(): Promise<PushMessage> {
      const [workouts, pendingCheckin, badge] = await Promise.all([
        deps.repo.workoutsOn(deps.today()),
        freshPending().then((items) => items[0] ?? null),
        deps.repo.pendingProposals(),
      ]);
      return pushMessage({
        hour: (new Date(deps.nowMs()).getUTCHours() + VN_OFFSET_H) % 24,
        workout: workouts[0] ?? null,
        pendingCheckin,
        badge,
      });
    },
    /** Id buổi chạy chưa check-in trong 24 giờ qua: so trước và sau lượt kéo dữ liệu. */
    async pendingCheckinIds(): Promise<string[]> {
      return (await freshPending()).map(({ id }) => id);
    },
    /** Có bài chưa chạy hôm nay thì gửi nhắc (cron 6:00). */
    async remindWorkout(): Promise<number> {
      const workouts = await deps.repo.workoutsOn(deps.today());
      return workouts.length > 0 ? this.notify('workout') : 0;
    },
    /** Gửi tới mọi máy đã đăng ký. Trả số máy nhận được. */
    async notify(reason: 'workout' | 'checkin'): Promise<number> {
      if (!deps.vapid) return 0;
      const subscriptions = await deps.repo.list();
      if (subscriptions.length === 0) return 0;
      const key = await importVapidKey(deps.vapid);
      if (!key) {
        deps.log.error('push_vapid_invalid');
        return 0;
      }
      let sent = 0;
      for (const subscription of subscriptions) {
        const outcome = await sendPush(
          deps.fetcher,
          subscription,
          { publicKey: deps.vapid.publicKey, key },
          deps.nowMs(),
        );
        if (outcome === 'sent') {
          sent += 1;
          await deps.repo.markSent(subscription.endpoint);
        } else if (outcome === 'gone') await deps.repo.remove(subscription.endpoint);
        else await deps.repo.markFailed(subscription.endpoint);
      }
      deps.log.info('push_sent', { reason, devices: subscriptions.length, sent });
      return sent;
    },
  };
}
