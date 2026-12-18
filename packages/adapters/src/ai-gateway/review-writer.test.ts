import { describe, expect, it, vi } from 'vitest';
import { aiGatewayReviewWriter } from './review-writer';

const config = {
  accountId: '0123456789abcdef0123456789abcdef',
  gatewayId: 'run-planner',
  apiKey: 'test-only-key',
  model: 'anthropic/claude-sonnet-5-5',
};
const prompt = { system: 'chỉ dẫn', user: 'dữ liệu' };

describe('AI Gateway review writer', () => {
  it('gọi endpoint tương thích OpenAI và trả văn bản thô', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ choices: [{ message: { content: '{"claims":[]}' } }] }));
    const result = await aiGatewayReviewWriter({ ...config, fetcher }).write(prompt);
    expect(result).toEqual({ ok: true, value: '{"claims":[]}' });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe(
      'https://gateway.ai.cloudflare.com/v1/0123456789abcdef0123456789abcdef/run-planner/compat/chat/completions',
    );
    expect(init).toMatchObject({
      method: 'POST',
      redirect: 'manual',
      headers: { Authorization: 'Bearer test-only-key', 'Content-Type': 'application/json' },
    });
    const body = JSON.parse(init?.body as string) as { model: string; messages: unknown[] };
    expect(body.model).toBe(config.model);
    expect(body.messages).toEqual([
      { role: 'system', content: 'chỉ dẫn' },
      { role: 'user', content: 'dữ liệu' },
    ]);
  });

  it('chưa có Gateway: gọi thẳng OpenAI, bỏ tiền tố openai/ của model (T72)', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ choices: [{ message: { content: 'ok' } }] }));
    const writer = aiGatewayReviewWriter({
      accountId: null,
      gatewayId: null,
      apiKey: 'test-only-key',
      model: 'openai/gpt-4.1-mini',
      fetcher,
    });
    expect(await writer.write(prompt)).toEqual({ ok: true, value: 'ok' });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect((JSON.parse(init?.body as string) as { model: string }).model).toBe('gpt-4.1-mini');
  });

  it.each([
    ['HTTP lỗi', () => Promise.resolve(new Response('no', { status: 500 }))],
    ['sai dạng', () => Promise.resolve(Response.json({ choices: [] }))],
    ['mạng lỗi', () => Promise.reject(new TypeError('network'))],
  ])('%s → ai_failed', async (_name, impl) => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(impl);
    expect(await aiGatewayReviewWriter({ ...config, fetcher }).write(prompt)).toEqual({
      ok: false,
      error: 'ai_failed',
    });
  });
});
