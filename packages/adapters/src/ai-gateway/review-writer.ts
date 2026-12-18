import { AiChatResponseSchema, err, ok, type Result } from '@run-planner/contracts';

export interface AiPrompt {
  /** Chỉ dẫn của app. */
  readonly system: string;
  /** Khối dữ liệu đã tính; chữ do người dùng gõ nằm trong đây và chỉ là dữ liệu. */
  readonly user: string;
}

export interface AiGatewayConfig {
  /** `null` cả hai: gọi thẳng OpenAI, chỉ nhận model `openai/...` (T72). */
  readonly accountId: string | null;
  readonly gatewayId: string | null;
  readonly apiKey: string;
  /** `provider/model`, ví dụ `anthropic/claude-sonnet-5-5`. */
  readonly model: string;
  readonly fetcher?: typeof fetch;
}

const TIMEOUT_MS = 30_000;
const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions';

/**
 * Gọi model qua Cloudflare AI Gateway (endpoint tương thích OpenAI), hoặc thẳng OpenAI khi chưa
 * có Gateway (T72). Trả văn bản thô; app tự parse
 * và kiểm chứng, nên adapter không hiểu nội dung. Lỗi mạng, HTTP khác 2xx hay sai dạng đều là
 * `ai_failed`, không kèm chi tiết có thể chứa dữ liệu.
 */
export function aiGatewayReviewWriter(config: AiGatewayConfig) {
  const fetcher = config.fetcher ?? fetch;
  const viaGateway = config.accountId !== null && config.gatewayId !== null;
  const url = viaGateway
    ? `https://gateway.ai.cloudflare.com/v1/${encodeURIComponent(config.accountId ?? '')}/${encodeURIComponent(config.gatewayId ?? '')}/compat/chat/completions`
    : OPENAI_CHAT_URL;
  // Gọi thẳng OpenAI thì bỏ tiền tố nhà cung cấp mà Gateway cần.
  const model = viaGateway ? config.model : config.model.replace(/^openai\//, '');
  return {
    model: config.model,
    async write(prompt: AiPrompt): Promise<Result<string, 'ai_failed'>> {
      try {
        const response = await fetcher(url, {
          method: 'POST',
          redirect: 'manual',
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            max_tokens: 1200,
            temperature: 0.2,
            messages: [
              { role: 'system', content: prompt.system },
              { role: 'user', content: prompt.user },
            ],
          }),
        });
        if (!response.ok) return err('ai_failed');
        const parsed = AiChatResponseSchema.safeParse(await response.json());
        return parsed.success
          ? ok(parsed.data.choices[0]?.message.content ?? '')
          : err('ai_failed');
      } catch {
        return err('ai_failed');
      }
    },
  };
}
