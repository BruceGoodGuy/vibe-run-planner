import { useEffect, useState } from 'react';

interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

const IOS_GUIDE_SEEN = 'run-planner:ios-install-guide-seen';

function isStandalone(): boolean {
  const ios = navigator as Navigator & { standalone?: boolean };
  return ios.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

function shouldShowIosGuide(): boolean {
  const ua = navigator.userAgent;
  const mobileSafari = /iPhone|iPad|iPod/.test(ua) && /Version\/.+Safari\//.test(ua);
  if (!mobileSafari || isStandalone()) return false;
  try {
    return localStorage.getItem(IOS_GUIDE_SEEN) === null;
  } catch {
    return true;
  }
}

export function markIosGuideSeen(): void {
  try {
    localStorage.setItem(IOS_GUIDE_SEEN, '1');
  } catch {
    // Safari có thể từ chối lưu. Người dùng vẫn có thể đóng gợi ý trong lượt này.
  }
}

export function useInstall() {
  const [showIosGuide, setShowIosGuide] = useState(shouldShowIosGuide);
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      if (isStandalone()) return;
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setPrompt(null);
      setShowIosGuide(false);
    };
    const displayMode = window.matchMedia('(display-mode: standalone)');
    const onMode = () => {
      if (isStandalone()) onInstalled();
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    displayMode.addEventListener('change', onMode);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      displayMode.removeEventListener('change', onMode);
    };
  }, []);

  return {
    showIosGuide,
    dismissIosGuide: () => setShowIosGuide(false),
    canInstall: prompt !== null,
    install: async () => {
      if (!prompt) return;
      setPrompt(null); // Mỗi sự kiện chỉ dùng để mở lời mời cài một lần.
      await prompt.prompt();
    },
  };
}
