// A fake Open Dental, behind the same Transport the real client uses. It answers GET only (the type has no method).
// Rows hold sentinel patient text so that tests can prove no patient value reaches the output.
import { FAMILIES } from '../../src/families.js';
import type { FamilyName } from '../../src/families.js';
import type { Reply, Transport } from '../../src/od.js';
import { compareVersions, parseVersion } from '../../src/version.js';

export const SENTINEL = 'SENTINEL-PATIENT-VALUE';
export const FAKE_DEVELOPER_KEY = 'fakeDeveloperKey123';
export const FAKE_CUSTOMER_KEY = 'fakeCustomerKey456';

export interface FakeOdOptions {
  readonly rows?: Partial<Record<FamilyName, number>>;
  /** Permission names that are granted. Default: ApiReadAll plus ApiComm (a paid key). */
  readonly permissions?: readonly string[];
  readonly version?: string | null;
  readonly title?: string | null;
  /** Families that answer 400 whatever the version. */
  readonly refuse?: readonly FamilyName[];
  /** Whether claimprocs honours a SecDateTEdit filter. Default: it silently ignores it, as the public test database does (E-24). */
  readonly honourClaimprocFilter?: boolean;
  readonly developerKey?: string;
  readonly customerKey?: string;
}

export interface LoggedRequest {
  readonly path: string;
  readonly params: Readonly<Record<string, string>>;
  readonly authorization: string | undefined;
}

export interface FakeOd {
  readonly transport: Transport;
  readonly log: LoggedRequest[];
}

const ALL_PERMISSIONS = ['ApiReadAll', 'ApiAllOthers', 'ApiComm', 'ApiAppointments', 'ApiEnterprise'];
const json = (status: number, body: unknown): Reply => ({ status, retryAfter: null, body: JSON.stringify(body) });

export function fakeOd(options: FakeOdOptions = {}): FakeOd {
  const rows = options.rows ?? {};
  const granted = new Set(options.permissions ?? ['ApiReadAll', 'ApiComm']);
  const version = options.version === undefined ? '26.2.9.0' : options.version;
  const title = options.title === undefined ? 'Fake Dental Clinic' : options.title;
  const expectedAuth = `ODFHIR ${options.developerKey ?? FAKE_DEVELOPER_KEY}/${options.customerKey ?? FAKE_CUSTOMER_KEY}`;
  const log: LoggedRequest[] = [];

  const transport: Transport = async (url, headers) => {
    const parsed = new URL(url);
    const params = Object.fromEntries(parsed.searchParams.entries());
    const path = parsed.pathname.replace(/^\/api\/v1/, '');
    const authorization = headers['Authorization'];
    log.push({ path, params, authorization });
    if (authorization === undefined) return json(401, 'You are missing an Authorization header.');
    if (authorization !== expectedAuth) return json(400, 'An unexpected error occurred while processing your request.');

    if (path === '/securityperms') {
      return json(200, ALL_PERMISSIONS.concat(['ApiPayments']).map((name) => ({ Permission: name, HasPermission: String(granted.has(name)) })));
    }
    if (path === '/preferences') {
      const name = params['PrefName'];
      if (name === 'PracticeTitle') return json(200, title === null ? [] : [{ PrefName: name, ValueString: title }]);
      if (name === 'ProgramVersion') return json(200, version === null ? [] : [{ PrefName: name, ValueString: version }]);
      return json(400, 'PrefName not found.');
    }
    const spec = FAMILIES.find((f) => f.path === path);
    if (spec === undefined) return json(404, 'Not found.');
    const min = parseVersion(spec.minVersion);
    const have = version === null ? null : parseVersion(version);
    if (options.refuse?.includes(spec.name) === true || (min !== null && have !== null && compareVersions(have, min) < 0)) {
      return json(400, 'The version of the dental office is not high enough to use the specified API method.');
    }
    const total = rows[spec.name] ?? 0;
    const offset = Number(params['Offset'] ?? 0);
    const limit = Math.min(Number(params['Limit'] ?? 100), 1000);
    const filtered = spec.name === 'claimprocs' && params['SecDateTEdit'] !== undefined && options.honourClaimprocFilter === true;
    const available = filtered ? 0 : total;
    const count = Math.max(0, Math.min(limit, available - offset));
    return json(200, Array.from({ length: count }, (_, i) => ({ Id: offset + i, PatNum: offset + i, LName: SENTINEL, FName: SENTINEL, Note: SENTINEL })));
  };
  return { transport, log };
}
