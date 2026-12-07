// API modes, tiers and their documented limits.
// Sources: S-MODES (modes and addresses), S-THROTTLE and S-TIERS (intervals, page sizes), S-PAGE (Local limit of 1000).

export type Mode = 'remote' | 'service' | 'local';
export const MODES: readonly Mode[] = ['remote', 'service', 'local'];

/**
 * What the key may do, as far as pacing and page size go.
 *  readAll: only ApiReadAll, one request per 5 s (S-THROTTLE).
 *  standard: any other permission, one request per 1 s (S-THROTTLE).
 *  enterprise: the Enterprise permission, 500 ms and larger pages (S-TIERS).
 */
export type Tier = 'readAll' | 'standard' | 'enterprise';
export const TIERS: readonly Tier[] = ['readAll', 'standard', 'enterprise'];

export const DEFAULT_BASE_URL: Readonly<Record<Mode, string>> = {
  remote: 'https://api.opendental.com/api/v1',
  service: 'http://localhost:30223/api/v1',
  local: 'http://localhost:30222/api/v1',
};

/** Minimum time between the starts of two requests. Local and Service are not throttled (S-THROTTLE). */
export function minIntervalMs(mode: Mode, tier: Tier): number {
  if (mode !== 'remote') return 0;
  switch (tier) {
    case 'readAll': return 5000;
    case 'standard': return 1000;
    case 'enterprise': return 500;
  }
}

/** Largest page the documentation promises: 100 everywhere, except Enterprise and the Local API (S-PAGE, S-TIERS). */
export function maxPageSize(mode: Mode, tier: Tier): number {
  if (mode === 'remote') return tier === 'enterprise' ? 1000 : 100;
  return tier === 'enterprise' ? 10_000 : 1000;
}

/**
 * Read the tier off the key's permission list (GET /securityperms, rows of { Permission, HasPermission } with
 * boolean values as strings: S-TYPES, L-01). S-THROTTLE: a key with only ApiReadAll is throttled to 5 s, any other
 * permission relaxes it to 1 s. S-TIERS and L-01: ApiEnterprise is the Enterprise permission.
 */
export function tierFromPermissions(rows: unknown): Tier | null {
  if (!Array.isArray(rows)) return null;
  const granted = new Set<string>();
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) continue;
    const { Permission, HasPermission } = row as Record<string, unknown>;
    if (typeof Permission === 'string' && HasPermission === 'true') granted.add(Permission);
  }
  if (granted.has('ApiEnterprise')) return 'enterprise';
  if ([...granted].some((name) => name !== 'ApiReadAll')) return 'standard';
  return granted.has('ApiReadAll') ? 'readAll' : null;
}
