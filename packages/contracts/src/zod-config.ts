import { z } from 'zod';

// Zod v4 dò `new Function('')` ở lần parse object đầu tiên để bật JIT.
// Trên trình duyệt, CSP `script-src` không có 'unsafe-eval' nên phép dò đó
// sinh vi phạm CSP (SECURITY §2). Tắt JIT để worker và web chạy cùng một
// đường parse; workerd vốn đã chặn eval nên phía worker không đổi gì.
z.config({ jitless: true });
