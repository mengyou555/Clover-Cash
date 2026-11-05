import { describe, expect, it, vi } from 'vitest';
import { DRIVE_FILE, downloadBackup, driveSupported, findBackup, uploadBackup } from './drive';

type Call = { url: string; init?: RequestInit };

/** Minimal fake Drive: one optional file in appDataFolder. */
function fakeDrive(initial?: string) {
  let file = initial === undefined ? undefined : { id: 'f1', body: initial };
  const calls: Call[] = [];
  const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.includes('/drive/v3/files?spaces=appDataFolder')) return json({ files: file ? [{ id: file.id, modifiedTime: 't0' }] : [] });
    if (url.includes('?alt=media')) return new Response(file!.body, { status: 200 });
    if (init?.method === 'PATCH') {
      file!.body = String(init.body);
      return json({ id: file!.id, modifiedTime: 't2' });
    }
    if (init?.method === 'POST') {
      const body = String(init.body);
      file = { id: 'new', body: body.split('\r\n\r\n')[2].split('\r\n--')[0] };
      return json({ id: 'new', modifiedTime: 't1' });
    }
    return new Response('', { status: 404 });
  }) as typeof fetch;
  return { f, calls, get file() { return file; } };
}

describe('drive client', () => {
  it('searches only the private appDataFolder for the backup file', async () => {
    const d = fakeDrive();
    await findBackup('tok', d.f);
    expect(d.calls[0].url).toContain('spaces=appDataFolder');
    expect(decodeURIComponent(d.calls[0].url)).toContain(`name='${DRIVE_FILE}'`);
    expect((d.calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('creates the file on first upload (multipart, in appDataFolder)', async () => {
    const d = fakeDrive();
    expect(await uploadBackup('tok', '{"a":1}', d.f)).toBe('t1');
    const post = d.calls.find((c) => c.init?.method === 'POST')!;
    expect(String(post.init!.body)).toContain('"parents":["appDataFolder"]');
    expect(d.file?.body).toBe('{"a":1}');
  });

  it('overwrites the same file afterwards instead of piling up copies', async () => {
    const d = fakeDrive('{"old":true}');
    expect(await uploadBackup('tok', '{"new":true}', d.f)).toBe('t2');
    expect(d.calls.some((c) => c.init?.method === 'POST')).toBe(false);
    expect(d.file?.body).toBe('{"new":true}');
  });

  it('downloads the backup, or nothing when there is none', async () => {
    expect(await downloadBackup('tok', fakeDrive('{"x":1}').f)).toBe('{"x":1}');
    expect(await downloadBackup('tok', fakeDrive().f)).toBeUndefined();
  });

  it('is available on Android and real web origins, not Electron or iOS', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'web-client.apps.googleusercontent.com');
    expect(driveSupported('android', 'https:')).toBe(true);
    expect(driveSupported('web', 'https:')).toBe(true);
    expect(driveSupported('web', 'file:')).toBe(false);
    expect(driveSupported('ios', 'capacitor:')).toBe(false);
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
    expect(driveSupported('android', 'https:')).toBe(false);
    vi.unstubAllEnvs();
  });

  it('surfaces HTTP errors', async () => {
    const f = (async () => new Response('', { status: 401 })) as typeof fetch;
    await expect(findBackup('expired', f)).rejects.toThrow('drive-401');
  });
});
