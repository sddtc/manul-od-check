// Open Dental version strings such as "26.2.9.0". Compared part by part, missing parts count as 0.

export type Version = readonly number[];

export function parseVersion(text: string): Version | null {
  const parts = text.trim().split('.');
  if (parts.length === 0 || parts.some((p) => !/^\d+$/.test(p))) return null;
  return parts.map(Number);
}

export function compareVersions(a: Version, b: Version): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
