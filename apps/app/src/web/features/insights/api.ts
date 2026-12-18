import { InsightsSchema, type Insights } from '@run-planner/contracts';

export async function fetchInsights(): Promise<{ data: Insights } | { error: string }> {
  try {
    const response = await fetch('/api/insights', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (response.ok) {
      const parsed = InsightsSchema.safeParse(await response.json());
      if (parsed.success) return { data: parsed.data };
    }
  } catch {
    // Mất mạng: hiện lỗi và cho thử lại.
  }
  return { error: 'Chưa tải được chỉ số. Hãy thử lại.' };
}
