// Command-line behaviour, with every effect passed in so tests can run it without a terminal or a network.
import { parseArgs } from 'node:util';
import { runCheck } from './check.js';
import { DEFAULT_BASE_URL, MODES, TIERS } from './modes.js';
import type { Mode, Tier } from './modes.js';
import { CheckError, createClient, Secret } from './od.js';
import type { Transport } from './od.js';
import { renderReport } from './render.js';

export const TOOL_VERSION = '0.1.0';

/** The keys Open Dental publishes for its public test database (S-AUTH). */
const TEST_DATABASE_KEYS = { developer: 'NFF6i0KrXrxDkZHt', customer: 'VzkmZEaUWOjnQX2z' } as const;

const USAGE = `Usage: npx manul-od-check [options]

Checks, read-only, whether an Open Dental API key is ready for a data sync, and what a first load will cost.
The two keys come from OD_DEVELOPER_KEY and OD_CUSTOMER_KEY, or from a hidden prompt. They are never accepted as
arguments, never written to disk and never printed. Only GET requests are sent.

Options:
  --mode <remote|service|local>        API mode (default remote)
  --base-url <url>                     address of your Local or Service API (service and local only)
  --tier <readAll|standard|enterprise> use this tier instead of the one read from the key's permissions
  --test-database                      use Open Dental's public test database and the keys it publishes
  --version                            print the version
  --help                               print this text

Exit codes: 0 every family can be read, 2 some family cannot be read, 1 the check could not run, 64 bad usage.
`;

export interface Io {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  readonly isTTY: boolean;
  readonly promptHidden: (question: string) => Promise<string>;
}

export interface Deps {
  readonly transport?: Transport;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
}

class UsageError extends Error {}

const isOneOf = <T extends string>(allowed: readonly T[], value: string): value is T => (allowed as readonly string[]).includes(value);

/** A key is one token: no spaces, no slash (the header joins the two keys with a slash). */
function validKey(value: string): boolean {
  return /^[^\s/]+$/.test(value);
}

async function readKey(name: string, label: string, env: Readonly<Record<string, string | undefined>>, io: Io): Promise<Secret> {
  let value = env[name];
  if (value === undefined || value === '') {
    if (!io.isTTY) throw new UsageError(`${name} is not set. Set OD_DEVELOPER_KEY and OD_CUSTOMER_KEY, or run in a terminal to be asked for them.`);
    value = await io.promptHidden(`${label}: `);
  }
  if (!validKey(value)) throw new UsageError(`${name} is empty or contains a space or a slash; give the ${label.toLowerCase()} alone.`);
  return new Secret(value);
}

export async function main(argv: readonly string[], env: Readonly<Record<string, string | undefined>>, io: Io, deps: Deps = {}): Promise<number> {
  try {
    const { values } = parseArgs({
      args: [...argv],
      allowPositionals: false,
      options: {
        mode: { type: 'string' },
        'base-url': { type: 'string' },
        tier: { type: 'string' },
        'test-database': { type: 'boolean' },
        version: { type: 'boolean' },
        help: { type: 'boolean' },
      },
    });
    if (values.help === true) {
      io.stdout(USAGE);
      return 0;
    }
    if (values.version === true) {
      io.stdout(`${TOOL_VERSION}\n`);
      return 0;
    }
    const mode: Mode = ((): Mode => {
      const raw = values.mode ?? 'remote';
      if (!isOneOf(MODES, raw)) throw new UsageError(`--mode must be one of ${MODES.join(', ')}.`);
      return raw;
    })();
    const tierOverride: Tier | undefined = ((): Tier | undefined => {
      if (values.tier === undefined) return undefined;
      if (!isOneOf(TIERS, values.tier)) throw new UsageError(`--tier must be one of ${TIERS.join(', ')}.`);
      return values.tier;
    })();
    if (values['base-url'] !== undefined && mode === 'remote') throw new UsageError('--base-url is for the Local and Service modes. Remote mode always uses https://api.opendental.com.');
    if (values['test-database'] === true && mode !== 'remote') throw new UsageError('--test-database is a remote-mode option.');
    const baseUrl = values['base-url'] ?? DEFAULT_BASE_URL[mode];
    if (!/^https?:\/\/[^\s]+$/.test(baseUrl)) throw new UsageError('--base-url must start with http:// or https://.');

    const developerKey = values['test-database'] === true ? new Secret(TEST_DATABASE_KEYS.developer) : await readKey('OD_DEVELOPER_KEY', 'Developer key', env, io);
    const customerKey = values['test-database'] === true ? new Secret(TEST_DATABASE_KEYS.customer) : await readKey('OD_CUSTOMER_KEY', 'Customer key', env, io);

    const client = createClient({
      baseUrl,
      developerKey,
      customerKey,
      ...(deps.transport !== undefined ? { transport: deps.transport } : {}),
      ...(deps.sleep !== undefined ? { sleep: deps.sleep } : {}),
      ...(deps.now !== undefined ? { now: deps.now } : {}),
    });
    const report = await runCheck({
      client,
      mode,
      baseUrl,
      ...(tierOverride !== undefined ? { tierOverride } : {}),
      ...(deps.now !== undefined ? { now: deps.now } : {}),
      onProgress: (line) => io.stderr(`${line}\n`),
    });
    io.stdout(`${renderReport(report, TOOL_VERSION)}\n`);
    return report.families.every((f) => f.access.kind === 'readable') ? 0 : 2;
  } catch (e) {
    if (e instanceof UsageError || (e instanceof Error && 'code' in e && typeof e.code === 'string' && e.code.startsWith('ERR_PARSE_ARGS'))) {
      io.stderr(`manul-od-check: ${(e as Error).message}\nRun with --help for usage.\n`);
      return 64;
    }
    io.stderr(`manul-od-check: ${e instanceof CheckError ? e.message : `unexpected ${e instanceof Error ? e.name : 'error'}`}\n`);
    return 1;
  }
}
