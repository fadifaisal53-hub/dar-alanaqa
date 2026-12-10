import { Capacitor } from '@capacitor/core';
import { NativeBiometric } from 'capacitor-native-biometric';

const FLAG = 'dar-alanaqa:quick-unlock';
const CRED = 'dar-alanaqa:quick-unlock:id';
const RP_NAME = 'دار الأناقة';
const isNative = Capacitor.isNativePlatform();

/** True when the owner switched on quick unlock on this device. */
export function quickUnlockIsOn(): boolean {
  try {
    return localStorage.getItem(FLAG) === 'on';
  } catch {
    return false;
  }
}

const randomBytes = (size: number) => {
  const value = new Uint8Array(size);
  crypto.getRandomValues(value);
  return value;
};

const toBase64 = (buffer: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)));

const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

/** Does this device have a fingerprint or face unlock? */
export async function quickUnlockSupported(): Promise<boolean> {
  if (isNative) {
    try {
      const result = await NativeBiometric.isAvailable({ useFallback: true });
      return Boolean(result.isAvailable);
    } catch {
      return false;
    }
  }
  if (!window.PublicKeyCredential) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

async function nativeVerify(): Promise<boolean> {
  try {
    await NativeBiometric.verifyIdentity({
      reason: 'افتحي دار الأناقة',
      title: 'الدخول السريع',
      subtitle: 'لمسة واحدة تكفي',
      description: 'استخدمي بصمة إصبعك أو قفل الشاشة',
      negativeButtonText: 'إلغاء',
      maxAttempts: 3,
      useFallback: true,
    });
    return true;
  } catch {
    return false;
  }
}

async function webVerify(credentialId: string): Promise<boolean> {
  try {
    const credential = await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        timeout: 60000,
        userVerification: 'required',
        allowCredentials: [{ id: fromBase64(credentialId), type: 'public-key' }],
      },
    });
    return Boolean(credential);
  } catch {
    return false;
  }
}

/** Switches quick unlock on. Returns an Arabic error, or null when it worked. */
export async function enableQuickUnlock(label: string): Promise<string | null> {
  if (!(await quickUnlockSupported()))
    return isNative
      ? 'لا توجد بصمة مسجّلة على هذا الهاتف. أضيفيها من إعدادات الهاتف أولاً'
      : 'هذا المتصفح لا يدعم فتح التطبيق بالبصمة';

  if (isNative) {
    try {
      await NativeBiometric.setCredentials({
        username: label || 'owner',
        password: 'unlock',
        server: 'dar-alanaqa',
      });
      localStorage.setItem(FLAG, 'on');
      return null;
    } catch {
      return 'لم نتمكن من تفعيل البصمة على هذا الهاتف';
    }
  }

  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: randomBytes(32),
        rp: { name: RP_NAME },
        user: {
          id: randomBytes(16),
          name: label || 'owner',
          displayName: label || RP_NAME,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential) return 'لم يكتمل تسجيل البصمة';

    localStorage.setItem(CRED, toBase64(credential.rawId));
    localStorage.setItem(FLAG, 'on');
    return null;
  } catch {
    return 'لم يكتمل تسجيل البصمة. أعيدي المحاولة';
  }
}

export function disableQuickUnlock(): void {
  try {
    localStorage.removeItem(FLAG);
    localStorage.removeItem(CRED);
  } catch {
    /* ignore */
  }
  if (isNative) void NativeBiometric.deleteCredentials({ server: 'dar-alanaqa' }).catch(() => {});
}

/** Asks for the fingerprint. Returns true only when the device said yes. */
export async function verifyQuickUnlock(): Promise<boolean> {
  if (isNative) return nativeVerify();
  const stored = localStorage.getItem(CRED);
  if (!stored) return false;
  return webVerify(stored);
}
