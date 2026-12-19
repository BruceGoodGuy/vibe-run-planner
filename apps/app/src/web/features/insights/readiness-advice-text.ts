import type { ReadinessAction, ReadinessImpact } from '@run-planner/domain';

/** Câu khuyên theo mức và bài hôm nay (spec §5 "Lời khuyên theo mức", T77). */
export const ACTION_TEXT: Record<ReadinessAction, string> = {
  train_as_planned: 'Cơ thể đã hồi phục tốt. Hôm nay tập đúng bài trong plan.',
  keep_easy_easy: 'Cơ thể đã hồi phục tốt. Chạy nhẹ đúng cường độ, đừng tranh thủ chạy nhanh hơn.',
  free_to_train: 'Cơ thể đã hồi phục tốt. Hôm nay tập được như dự định.',
  train_with_care:
    'Tập được theo plan. Khởi động kỹ; nếu thấy nặng hơn bình thường, giữ pace ở đầu chậm của dải hoặc rút ngắn phần chính.',
  train_easy: 'Tập được, giữ nhẹ đúng mức.',
  swap_hard_for_easy: 'Nên ưu tiên hồi phục: đổi bài nặng thành chạy nhẹ hoặc nghỉ.',
  easy_or_rest: 'Nên ưu tiên hồi phục: chạy nhẹ ngắn hoặc nghỉ đều được.',
  listen_to_body:
    'Tập theo plan và nghe cơ thể. Đeo đồng hồ khi ngủ thêm vài đêm để app so được với chính bạn.',
};

/** Ảnh hưởng của từng tín hiệu đang vượt ngưỡng, kèm mức bằng chứng. */
export const IMPACT_TEXT: Record<ReadinessImpact, { text: string; evidence: string }> = {
  hrv_low: {
    text: 'HRV thấp: cơ thể có thể chưa hồi phục hẳn. Dời bài nặng sang ngày HRV về bình thường giúp tập hiệu quả hơn.',
    evidence: 'Nghiên cứu: Vesterinen 2016',
  },
  resting_hr_high: {
    text: 'Tim nghỉ cao: có thể do mệt, căng thẳng, thiếu ngủ, rượu, trời nóng hoặc sắp ốm. Nếu kèm đau họng hay sốt thì nghỉ.',
    evidence: 'Quy tắc app, bằng chứng chưa thống nhất',
  },
  sleep_short: {
    text: 'Ngủ thiếu: bài tập thấy nặng hơn và có thể hồi phục chậm hơn. Tối nay thử ngủ sớm hơn.',
    evidence: 'Nghiên cứu: Fullagar 2015',
  },
};
