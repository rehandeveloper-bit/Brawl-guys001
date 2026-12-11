export const APP_VERSION = '1.1.0';

export interface AppReleaseConfig {
  version: string;
  title: string;
  notes: string;
  forceUpdate: boolean;
  apkDownloadUrl?: string;
  updatedBy?: string;
}

export function isNewerVersion(remoteVersion: string, currentVersion: string = APP_VERSION): boolean {
  const parse = (v: string) =>
    v
      .trim()
      .split('.')
      .map((part) => {
        const n = Number(part.replace(/[^0-9]/g, ''));
        return Number.isFinite(n) ? n : 0;
      });

  const a = parse(remoteVersion);
  const b = parse(currentVersion);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    if (va > vb) return true;
    if (va < vb) return false;
  }
  return false;
}
