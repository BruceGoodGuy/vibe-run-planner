// Cài đặt port bằng dịch vụ hoặc thư viện bên ngoài (ARCHITECTURE §2–3). Không chứa nghiệp vụ.
// Chỉ export hàm tạo adapter; composition root kiểm nó khớp port bằng `satisfies`.
export { simpleWebAuthn } from './webauthn';
export { resendMailer } from './resend';
export { turnstileSiteverify } from './turnstile';
export { fitsdkDecoder } from './fit/decode-fit';
export { intervalsWorkoutSink } from './intervals-icu/workout-sink';
export { aiGatewayReviewWriter, type AiPrompt } from './ai-gateway/review-writer';
export { intervalsSyncSource } from './intervals-icu/sync-source';
