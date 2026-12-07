// The data a check produces. Rendering and the sync notes work from this and read nothing else.
import type { RowCount } from './count.js';
import type { FamilyName, FamilySpec } from './families.js';
import type { Mode, Tier } from './modes.js';

export type Access =
  | { readonly kind: 'readable' }
  /** Open Dental answered something other than 200. `versionTooLow` is true when the practice's version is below the family's documented minimum. */
  | { readonly kind: 'refused'; readonly status: number; readonly versionTooLow: boolean };

export type FamilyCount = RowCount | { readonly kind: 'unavailable'; readonly status: number };

export interface FamilyReport {
  readonly family: FamilySpec;
  readonly access: Access;
  /** null when the family could not be read. */
  readonly count: FamilyCount | null;
  readonly requests: number;
}

export type TierSource = 'permissions' | 'override' | 'assumed';

export interface Report {
  readonly mode: Mode;
  readonly baseUrl: string;
  readonly practiceTitle: string | null;
  readonly tier: Tier;
  readonly tierSource: TierSource;
  readonly programVersion: string | null;
  readonly families: readonly FamilyReport[];
  /** What claimprocs did with a SecDateTEdit filter set far in the future: returned rows (ignored) or none (honoured). null when not tried. */
  readonly claimprocFilter: 'ignored' | 'honoured' | null;
  /** Mean time one request took in this run. */
  readonly requestMs: number;
  readonly requests: number;
  readonly elapsedSeconds: number;
}

/** Rows per readable family, for the capacity arithmetic. A count that hit the probe's ceiling contributes its lower bound. */
export function rowsByFamily(report: Report): Partial<Record<FamilyName, number>> {
  const rows: Partial<Record<FamilyName, number>> = {};
  for (const f of report.families) {
    if (f.count?.kind === 'exact') rows[f.family.name] = f.count.rows;
    else if (f.count?.kind === 'over') rows[f.family.name] = f.count.atLeast;
  }
  return rows;
}
