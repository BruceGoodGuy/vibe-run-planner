import { PushConfigSchema } from '@run-planner/contracts';

/** Trạng thái Web Push của máy này (T30). */
export type PushState =
  | 'loading'
  /** iPhone/iPad mở trong Safari: phải thêm vào màn hình chính trước. */
  | 'needs_install'
  | 'unsupported'
  /** Máy chủ chưa có khoá VAPID. */
  | 'server_off'
  | 'denied'
  | 'off'
  | 'on'
  | 'error';

export function isStandalone(): boolean {
  const ios = navigator as Navigator & { standalone?: boolean };
  return ios.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

const isAppleMobile = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const supported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** `undefined`: không tải được cấu hình. */
async function publicKey(): Promise<string | null | undefined> {
  try {
    const response = await fetch('/api/push/config', { credentials: 'same-origin' });
    if (!response.ok) return undefined;
    const parsed = PushConfigSchema.safeParse(await response.json());
    return parsed.success ? parsed.data.publicKey : undefined;
  } catch {
    return undefined;
  }
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function readPushState(): Promise<PushState> {
  if (!supported()) return isAppleMobile() && !isStandalone() ? 'needs_install' : 'unsupported';
  const key = await publicKey();
  if (key === undefined) return 'error';
  if (key === null) return 'server_off';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return (await currentSubscription()) && Notification.permission === 'granted' ? 'on' : 'off';
  } catch {
    return 'error';
  }
}

/** Xin quyền (chỉ gọi từ thao tác bấm), đăng ký với trình duyệt rồi lưu lên máy chủ. */
export async function enablePush(): Promise<PushState> {
  const key = await publicKey();
  if (key === undefined) return 'error';
  if (key === null) return 'server_off';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlToBytes(key),
      }));
    const response = await fetch('/api/push/subscription', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(subscription.toJSON()),
    });
    if (response.ok) return 'on';
    await subscription.unsubscribe().catch(() => false);
    return 'error';
  } catch {
    return 'error';
  }
}

/** Tắt trên máy này: xoá ở máy chủ trước, rồi huỷ với trình duyệt. Lỗi mạng vẫn huỷ ở máy. */
export async function disablePush(): Promise<void> {
  const subscription = await currentSubscription().catch(() => null);
  if (!subscription) return;
  await fetch('/api/push/subscription', {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  }).catch(() => null);
  await subscription.unsubscribe().catch(() => false);
}
