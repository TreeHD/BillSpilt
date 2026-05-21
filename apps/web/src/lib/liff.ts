import liff from '@line/liff';

let initPromise: Promise<void> | null = null;

export function ensureLiffInit(): Promise<void> {
  if (!initPromise) {
    const liffId = import.meta.env.VITE_LIFF_ID as string | undefined;
    if (!liffId) {
      initPromise = Promise.reject(new Error('VITE_LIFF_ID not set'));
    } else {
      initPromise = liff.init({ liffId, withLoginOnExternalBrowser: false });
    }
  }
  return initPromise;
}

export async function getLiffIdToken(): Promise<string | null> {
  await ensureLiffInit();
  if (!liff.isLoggedIn()) {
    liff.login();
    return null;
  }
  return liff.getIDToken();
}

export function isInClient(): boolean {
  try {
    return liff.isInClient();
  } catch {
    return false;
  }
}
