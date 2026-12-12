import { sql } from 'drizzle-orm';

// Cùng biểu thức được dùng khi đọc và trong điều kiện ghi. Thứ tự ổn định để so cả
// cập nhật tại chỗ, thêm và xoá, kể cả nhiều lần ghi có cùng timestamp.
export function planSourceRevision(userId: string, today: string) {
  const historyWindow = sql`local_date between date(${today}, '-366 days') and ${today}`;
  return sql<string>`json_array(
    (select json_group_array(json_array(key, value) order by key)
      from profile_items where user_id = ${userId} and
      (key not like 'effort:%' or key in (
        select 'effort:' || id from activities where user_id = ${userId} and ${historyWindow}
      ))),
    (select json_group_array(
      json_array(id, source, local_date, start_at, sport, distance_m, max_hr) order by id)
      from activities where user_id = ${userId} and ${historyWindow}),
    (select json_group_array(json_array(id, activity_id, rpe, created_at) order by id)
      from checkins where user_id = ${userId} and rpe is not null and activity_id in (
        select id from activities where user_id = ${userId} and ${historyWindow}
      )),
    (select json_group_array(json_array(local_date, resting_hr) order by local_date)
      from health_daily where user_id = ${userId} and source = 'garmin'
      and local_date between date(${today}, '-7 days') and ${today}),
    (select json_group_array(json_array(source, last_synced_at) order by source)
      from sync_state where user_id = ${userId})
  )`;
}
