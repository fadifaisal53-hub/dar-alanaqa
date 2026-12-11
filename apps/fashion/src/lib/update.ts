import release from '../../release.json';

/* release.json is the only place for the version. The Android build and
   public/latest.json are generated from the same file. */
export const APP_VERSION = String(release.version);
export const APP_VERSION_CODE = Number(release.code);

/**
 * The site that hosts the app and the APK. The APK build has no VITE_APP_URL,
 * so it falls back to the published GitHub Pages address.
 */
const SITE =
  ((import.meta.env.VITE_APP_URL as string | undefined)?.trim().replace(/\/+$/, '') ||
    'https://fadifaisal53-hub.github.io/dar-alanaqa');

/** Published with the site from apps/fashion/public/latest.json. */
export const RELEASE_URL = `${SITE}/latest.json`;

export interface Release {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  notes: string | null;
}

export type UpdateCheck =
  | { status: 'current'; latest: Release | null }
  | { status: 'new'; latest: Release }
  | { status: 'error' };

const DISMISS_KEY = 'dar-alanaqa:update-dismissed:v1';

function readRelease(data: unknown): Release | null {
  const row = data as Record<string, unknown> | null;
  if (!row) return null;
  const code = Number(row.versionCode);
  const url = String(row.apkUrl ?? '').trim();
  if (!Number.isFinite(code) || code <= 0 || !url.startsWith('http')) return null;
  return {
    versionCode: code,
    versionName: String(row.versionName ?? code),
    apkUrl: url,
    notes: row.notes ? String(row.notes) : null,
  };
}

/**
 * Reads the newest release file. A failure never throws, so it is safe to run
 * on every app start: a phone without network just sees no banner.
 */
export async function checkForUpdate(): Promise<UpdateCheck> {
  try {
    const response = await fetch(`${RELEASE_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return { status: 'error' };
    const latest = readRelease(await response.json());
    if (!latest) return { status: 'error' };
    if (latest.versionCode > APP_VERSION_CODE) return { status: 'new', latest };
    return { status: 'current', latest };
  } catch {
    return { status: 'error' };
  }
}

export function dismissedVersion(): number {
  try {
    return Number(localStorage.getItem(DISMISS_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

export function dismissVersion(versionCode: number): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(versionCode));
  } catch {
    /* storage is blocked; the banner shows again next start */
  }
}

/**
 * Opens the release link in the phone browser, where the user installs it.
 * Inside the app a plain navigation leaves the WebView for the system
 * browser; a popup (window.open) would be blocked by the WebView.
 */
export function openRelease(url: string): void {
  window.location.assign(url);
}
