// Requests and time for a first load and for a reconcile, per tier. This is manul-e's capacity arithmetic
// (docs/capacity.md "Rules", D-27, D-30, E-57), small enough to read in one sitting.
//  - A walk of N rows with pages of P rows and an overlap of 5 takes about N / (P - 5) requests, plus one request for a
//    single row that confirms the end when the last page was short (D-08, D-30).
//  - Every load starts with 4 requests that read who the key belongs to and 1 that reads the server clock. Every
//    reconcile starts with the 4 identity requests (docs/capacity.md).
//  - One request costs the larger of the tier's minimum interval and the time the request really takes, because the
//    documented interval includes the request's own run time (S-THROTTLE, D-04).

import type { FamilyName } from './families.js';
import type { Mode, Tier } from './modes.js';

export const OVERLAP = 5;
export const IDENTITY_REQUESTS = 4;
export const CLOCK_READ_REQUESTS = 1;

/** Requests a full walk of `rows` rows takes, counted exactly as the walk makes them. */
export function walkRequests(rows: number, pageSize: number, overlap: number = OVERLAP): number {
  let consumed = 0;
  let anchor = 0;
  let requests = 0;
  for (;;) {
    const start = consumed - anchor;
    const returned = Math.max(0, Math.min(pageSize, rows - start));
    requests++;
    if (returned < pageSize) return returned > 0 ? requests + 1 : requests;
    consumed = start + returned;
    anchor = Math.min(overlap, returned);
  }
}

/** One row of the capacity table: a throttle and a page size. `forTier` marks the row that matches a detected key. */
export interface Scenario {
  readonly label: string;
  readonly minIntervalMs: number;
  readonly pageSize: number;
  readonly forTier: Tier | null;
}

/** Remote: the three tiers (S-THROTTLE, S-TIERS) and Enterprise with its larger page. Local and Service: no throttle (S-THROTTLE). */
export function scenariosFor(mode: Mode): readonly Scenario[] {
  if (mode === 'remote') {
    return [
      { label: '5 s, 100-row pages (ReadAll only)', minIntervalMs: 5000, pageSize: 100, forTier: 'readAll' },
      { label: '1 s, 100-row pages (any paid tier)', minIntervalMs: 1000, pageSize: 100, forTier: 'standard' },
      { label: '500 ms, 100-row pages (Enterprise)', minIntervalMs: 500, pageSize: 100, forTier: null },
      { label: '500 ms, 1,000-row pages (Enterprise)', minIntervalMs: 500, pageSize: 1000, forTier: 'enterprise' },
    ];
  }
  return [
    { label: 'no throttle, 100-row pages', minIntervalMs: 0, pageSize: 100, forTier: null },
    { label: 'no throttle, 1,000-row pages (Local API)', minIntervalMs: 0, pageSize: 1000, forTier: null },
    { label: 'no throttle, 10,000-row pages (Enterprise)', minIntervalMs: 0, pageSize: 10_000, forTier: 'enterprise' },
  ];
}

export interface Estimate {
  readonly loadRequests: number;
  readonly loadSeconds: number;
  readonly reconcileRequests: number;
  readonly reconcileSeconds: number;
}

export function estimate(rows: Readonly<Partial<Record<FamilyName, number>>>, scenario: Scenario, requestMs: number): Estimate {
  const secondsPerRequest = Math.max(scenario.minIntervalMs, requestMs) / 1000;
  let loadRequests = 0;
  let reconcileRequests = 0;
  for (const count of Object.values(rows)) {
    const pass = walkRequests(count, scenario.pageSize);
    loadRequests += pass + IDENTITY_REQUESTS + CLOCK_READ_REQUESTS;
    reconcileRequests += pass + IDENTITY_REQUESTS;
  }
  return {
    loadRequests,
    loadSeconds: loadRequests * secondsPerRequest,
    reconcileRequests,
    reconcileSeconds: reconcileRequests * secondsPerRequest,
  };
}

export function formatDuration(seconds: number): string {
  if (seconds < 90) return `${seconds.toFixed(0)} s`;
  if (seconds < 5400) return `${(seconds / 60).toFixed(1)} min`;
  return `${(seconds / 3600).toFixed(1)} h`;
}

/** The table row that describes this key: the one for its tier, or the 100-row row when the mode has none for it. */
export function scenarioForKey(mode: Mode, tier: Tier): Scenario {
  const all = scenariosFor(mode);
  const match = all.find((s) => s.forTier === tier) ?? all[0];
  if (match === undefined) throw new Error('no scenarios');
  return match;
}
