/*
 * Google Drive backup via Drive REST v3. The file lives in the hidden per-app "appDataFolder":
 * riders can't delete it by accident and Me2 can't see any of their other files (scope drive.appdata only).
 *
 * Sign-in, by platform:
 * - Web/PWA: Google Identity Services token flow in the browser.
 * - Android: native Google sign-in (Credential Manager + AuthorizationClient) through
 *   @capgo/capacitor-social-login, because Google blocks OAuth inside embedded WebViews.
 *   MainActivity must forward the authorization result to the plugin (see MainActivity.java).
 * - Windows (Electron, file://): not supported yet.
 *
 * Both use the same OAuth *Web application* client ID (VITE_GOOGLE_CLIENT_ID). Android additionally
 * needs an Android OAuth client (package name + signing SHA-1) in the same Cloud project; see DEPLOY.md.
 */
import { Capacitor } from '@capacitor/core';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const DRIVE_FILE = 'me2-backup.json';
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

export const driveClientId = (): string | undefined => import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined;

/** Android (native sign-in) or a real web origin; not Electron's file:// and not iOS (no client set up). */
export function driveSupported(platform = Capacitor.getPlatform(), protocol = location.protocol): boolean {
  if (!driveClientId()) return false;
  if (platform === 'android') return true;
  return platform === 'web' && (protocol === 'https:' || protocol === 'http:');
}

interface TokenResponse {
  access_token?: string;
  error?: string;
}
interface GoogleOAuth {
  initTokenClient(cfg: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: unknown) => void }): {
    requestAccessToken(opts?: { prompt?: string }): void;
  };
}
declare global {
  interface Window {
    google?: { accounts: { oauth2: GoogleOAuth } };
  }
}

let gisLoading: Promise<void> | undefined;
function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  gisLoading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gisLoading = undefined;
      reject(new Error('offline'));
    };
    document.head.appendChild(s);
  });
  return gisLoading;
}

let cachedToken: { token: string; expires: number } | undefined;

/** Signs in (account chooser / popup on first use) and returns a short-lived access token. */
export async function getDriveToken(): Promise<string> {
  if (cachedToken && cachedToken.expires > Date.now()) return cachedToken.token;
  const clientId = driveClientId();
  if (!clientId) throw new Error('not-configured');
  const token = Capacitor.getPlatform() === 'android' ? await nativeToken(clientId) : await webToken(clientId);
  // Tokens last an hour; refresh a little early.
  cachedToken = { token, expires: Date.now() + 50 * 60_000 };
  return token;
}

async function webToken(clientId: string): Promise<string> {
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (r) => (r.access_token ? resolve(r.access_token) : reject(new Error(r.error ?? 'denied'))),
      error_callback: () => reject(new Error('denied')),
    });
    client.requestAccessToken();
  });
}

let nativeReady = false;

async function nativeToken(webClientId: string): Promise<string> {
  // Loaded on demand so the web build never pulls in the plugin's web fallback.
  const { SocialLogin } = await import('@capgo/capacitor-social-login');
  if (!nativeReady) {
    await SocialLogin.initialize({ google: { webClientId, mode: 'online' } });
    nativeReady = true;
  }
  // After the first consent, autoSelect skips the account chooser when there is one signed-in account.
  const { result } = await SocialLogin.login({ provider: 'google', options: { scopes: [DRIVE_SCOPE], autoSelectEnabled: true } });
  const token = result.responseType === 'online' ? result.accessToken?.token : undefined;
  if (!token) throw new Error('denied');
  return token;
}

/** Forget the cached token (e.g. after Drive answers 401) so the next call signs in again. */
export function clearDriveToken() {
  cachedToken = undefined;
}

type Fetch = typeof fetch;

async function check(res: Response): Promise<Response> {
  if (res.status === 401) clearDriveToken();
  if (!res.ok) throw new Error(`drive-${res.status}`);
  return res;
}

export interface DriveFileInfo {
  id: string;
  modifiedTime: string;
}

/** The existing backup file in appDataFolder, if any. */
export async function findBackup(token: string, f: Fetch = fetch): Promise<DriveFileInfo | undefined> {
  const q = encodeURIComponent(`name='${DRIVE_FILE}'`);
  const res = await check(await f(`${API}?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)`, {
    headers: { Authorization: `Bearer ${token}` },
  }));
  const body = (await res.json()) as { files?: DriveFileInfo[] };
  return body.files?.[0];
}

/** Creates or overwrites the single backup file. Returns its modified time. */
export async function uploadBackup(token: string, json: string, f: Fetch = fetch): Promise<string> {
  const existing = await findBackup(token, f);
  if (existing) {
    const res = await check(await f(`${UPLOAD}/${existing.id}?uploadType=media&fields=id,modifiedTime`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: json,
    }));
    return ((await res.json()) as DriveFileInfo).modifiedTime;
  }
  const boundary = `me2-${Math.random().toString(36).slice(2)}`;
  const metadata = JSON.stringify({ name: DRIVE_FILE, parents: ['appDataFolder'], mimeType: 'application/json' });
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${json}\r\n--${boundary}--`;
  const res = await check(await f(`${UPLOAD}?uploadType=multipart&fields=id,modifiedTime`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  }));
  return ((await res.json()) as DriveFileInfo).modifiedTime;
}

/** Downloads the backup JSON, or undefined if there is none yet. */
export async function downloadBackup(token: string, f: Fetch = fetch): Promise<string | undefined> {
  const existing = await findBackup(token, f);
  if (!existing) return undefined;
  const res = await check(await f(`${API}/${existing.id}?alt=media`, { headers: { Authorization: `Bearer ${token}` } }));
  return res.text();
}
