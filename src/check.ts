// The check itself: who the key is, what version, what it can read and how much is there. GET requests only.
// Request order and cost: 1 (permissions) + 2 (title, version) + per family 1 (read one row) + the count probes
// (about 8 to 24 each) + 1 (claim procedures filter observation).
import { countRows } from './count.js';
import { FAMILIES } from './families.js';
import type { FamilySpec } from './families.js';
import { minIntervalMs, tierFromPermissions } from './modes.js';
import type { Mode, Tier } from './modes.js';
import { CheckError } from './od.js';
import type { Client } from './od.js';
import type { Access, FamilyCount, FamilyReport, Report, TierSource } from './report.js';
import { compareVersions, parseVersion } from './version.js';

export interface CheckOptions {
  readonly client: Client;
  readonly mode: Mode;
  readonly baseUrl: string;
  readonly tierOverride?: Tier;
  readonly onProgress?: (line: string) => void;
  readonly now?: () => number;
}

/** The server stopped answering with a list in the middle of a count. */
class CountInterrupted extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`count interrupted by HTTP ${status}`);
    this.status = status;
  }
}

/** A far-future stamp: a filter that works returns nothing for it, a filter that is ignored returns rows (E-24). */
const FAR_FUTURE_STAMP = '2999-01-01 00:00:00';

/** Text that came from the server and is printed: no control characters (a terminal would act on them), at most 80 characters. */
function printable(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().slice(0, 80);
}

async function preference(client: Client, name: string): Promise<string | null> {
  const answer = await client.get('/preferences', { PrefName: name });
  if (answer.status !== 200 || !Array.isArray(answer.json) || answer.json.length !== 1) return null;
  const row: unknown = answer.json[0];
  const value = typeof row === 'object' && row !== null ? (row as Record<string, unknown>)['ValueString'] : undefined;
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function describeKeyFailure(status: number): CheckError {
  if (status === 401) return new CheckError('unauthorized', 'Open Dental did not accept the Authorization header (HTTP 401). Check that both keys are set and are the right way round (developer key first).');
  if (status === 400) return new CheckError('bad_request', 'Open Dental answered HTTP 400. That is what a wrong, unassigned or disabled key looks like (S-STATUS), and a wrong customer key gives exactly this (L-01). Check both keys with the practice.');
  return new CheckError('bad_response', `Open Dental answered HTTP ${status} to the permissions request.`);
}

async function checkFamily(client: Client, spec: FamilySpec, version: readonly number[] | null, onProgress: (line: string) => void): Promise<FamilyReport> {
  const before = client.stats.requests;
  const first = await client.get(spec.path, { Limit: 1, Offset: 0 });
  if (first.status !== 200 || !Array.isArray(first.json)) {
    const min = parseVersion(spec.minVersion);
    const versionTooLow = version !== null && min !== null && compareVersions(version, min) < 0;
    const access: Access = { kind: 'refused', status: first.status, versionTooLow };
    onProgress(`  ${spec.name}: not readable (HTTP ${first.status})`);
    return { family: spec, access, count: null, requests: client.stats.requests - before };
  }
  let count: FamilyCount;
  try {
    count = await countRows(async (offset) => {
      const answer = await client.get(spec.path, { Limit: 1, Offset: offset });
      if (answer.status !== 200 || !Array.isArray(answer.json)) throw new CountInterrupted(answer.status);
      return answer.json.length > 0;
    }, first.json.length > 0);
  } catch (e) {
    if (!(e instanceof CountInterrupted)) throw e;
    count = { kind: 'unavailable', status: e.status };
  }
  const requests = client.stats.requests - before;
  onProgress(`  ${spec.name}: ${count.kind === 'exact' ? `${count.rows.toLocaleString('en-US')} rows` : count.kind === 'over' ? 'more than 16 million rows' : `count failed (HTTP ${count.status})`} (${requests} requests)`);
  return { family: spec, access: { kind: 'readable' }, count, requests };
}

export async function runCheck(options: CheckOptions): Promise<Report> {
  const { client, mode, baseUrl } = options;
  const onProgress = options.onProgress ?? (() => undefined);
  const now = options.now ?? (() => performance.now());
  const started = now();

  onProgress('Checking the key');
  const permissions = await client.get('/securityperms');
  if (permissions.status !== 200 || !Array.isArray(permissions.json)) throw describeKeyFailure(permissions.status);
  const detected = tierFromPermissions(permissions.json);
  const tier: Tier = options.tierOverride ?? detected ?? 'readAll';
  const tierSource: TierSource = options.tierOverride !== undefined ? 'override' : detected !== null ? 'permissions' : 'assumed';
  client.setMinIntervalMs(minIntervalMs(mode, tier));

  const rawTitle = await preference(client, 'PracticeTitle');
  const programVersion = await preference(client, 'ProgramVersion');
  const version = programVersion === null ? null : parseVersion(programVersion);

  onProgress('Reading and counting each family (one row per request)');
  const families: FamilyReport[] = [];
  for (const spec of FAMILIES) families.push(await checkFamily(client, spec, version, onProgress));

  let claimprocFilter: Report['claimprocFilter'] = null;
  const claimprocs = families.find((f) => f.family.name === 'claimprocs');
  if (claimprocs?.count?.kind === 'exact' && claimprocs.count.rows > 0) {
    const observed = await client.get('/claimprocs', { SecDateTEdit: FAR_FUTURE_STAMP, Limit: 1 });
    if (observed.status === 200 && Array.isArray(observed.json)) claimprocFilter = observed.json.length > 0 ? 'ignored' : 'honoured';
  }

  return {
    mode,
    baseUrl,
    practiceTitle: rawTitle === null ? null : printable(rawTitle),
    tier,
    tierSource,
    programVersion: programVersion === null ? null : printable(programVersion),
    families,
    claimprocFilter,
    requestMs: client.stats.requests === 0 ? 0 : client.stats.busyMs / client.stats.requests,
    requests: client.stats.requests,
    elapsedSeconds: (now() - started) / 1000,
  };
}
