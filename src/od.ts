// A small GET-only client for the Open Dental API.
// Sources: S-AUTH (Authorization: ODFHIR {developerKey}/{customerKey}), S-URL (base address, lowercase plural
// resources), S-THROTTLE (requests for one customer key are processed one at a time, interval includes the request's
// own run time, so pacing is start to start), S-STATUS (429 carries Retry-After, 504 after 60 s), D-01, D-04, D-05.

/** A key. Printing or serializing it, by accident, shows "[redacted]". */
export class Secret {
  readonly #value: string;
  constructor(value: string) {
    this.#value = value;
  }
  reveal(): string {
    return this.#value;
  }
  toString(): string {
    return '[redacted]';
  }
  toJSON(): string {
    return '[redacted]';
  }
  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return '[redacted]';
  }
}

export type CheckErrorCode = 'config' | 'unauthorized' | 'bad_request' | 'rate_limited' | 'unavailable' | 'bad_response';

export class CheckError extends Error {
  readonly code: CheckErrorCode;
  constructor(code: CheckErrorCode, message: string) {
    super(message);
    this.name = 'CheckError';
    this.code = code;
  }
}

export interface Reply {
  readonly status: number;
  readonly retryAfter: string | null;
  readonly body: string;
}

/** The only way out of the process. It takes no method: it can send GET and nothing else. */
export type Transport = (url: string, headers: Readonly<Record<string, string>>) => Promise<Reply>;

/** The per-attempt timeout is 75 s because the server gives up at 60 s (S-STATUS, D-05). */
const REQUEST_TIMEOUT_MS = 75_000;

export const fetchTransport: Transport = async (url, headers) => {
  const res = await fetch(url, { method: 'GET', headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  return { status: res.status, retryAfter: res.headers.get('retry-after'), body: await res.text() };
};

export interface Answer {
  readonly status: number;
  /** The parsed JSON body, or undefined when the body is not JSON. */
  readonly json: unknown;
}

export interface Client {
  /** One request at a time: the caller awaits each answer before sending the next. */
  get(path: string, params?: Readonly<Record<string, string | number>>): Promise<Answer>;
  setMinIntervalMs(ms: number): void;
  readonly stats: { requests: number; busyMs: number };
}

export interface ClientOptions {
  readonly baseUrl: string;
  readonly developerKey: Secret;
  readonly customerKey: Secret;
  readonly minIntervalMs?: number;
  readonly transport?: Transport;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
}

const MAX_ATTEMPTS = 4;
const BACKOFF_BASE_MS = 1000;
const MAX_RETRY_AFTER_MS = 120_000;
const RETRIED_STATUSES = new Set([429, 502, 503, 504]);

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function retryAfterMs(header: string | null): number | null {
  if (header === null || !/^\d+$/.test(header.trim())) return null;
  return Number(header.trim()) * 1000;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function createClient(options: ClientOptions): Client {
  const transport = options.transport ?? fetchTransport;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? (() => performance.now());
  const base = options.baseUrl.replace(/\/+$/, '');
  let minIntervalMs = options.minIntervalMs ?? 0;
  let lastStart = Number.NEGATIVE_INFINITY;
  const stats = { requests: 0, busyMs: 0 };

  async function get(path: string, params: Readonly<Record<string, string | number>> = {}): Promise<Answer> {
    const query = Object.entries(params)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&');
    const url = `${base}${path}${query === '' ? '' : `?${query}`}`;
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `ODFHIR ${options.developerKey.reveal()}/${options.customerKey.reveal()}`,
    };
    for (let attempt = 1; ; attempt++) {
      const wait = lastStart + minIntervalMs - now();
      if (wait > 0) await sleep(wait);
      lastStart = now();
      stats.requests++;
      let reply: Reply;
      try {
        const started = now();
        reply = await transport(url, headers);
        stats.busyMs += now() - started;
      } catch {
        if (attempt >= MAX_ATTEMPTS) throw new CheckError('unavailable', `no answer for GET ${path} after ${attempt} attempts`);
        await sleep(BACKOFF_BASE_MS * 2 ** (attempt - 1));
        continue;
      }
      if (!RETRIED_STATUSES.has(reply.status)) return { status: reply.status, json: parseJson(reply.body) };
      if (attempt >= MAX_ATTEMPTS) {
        throw new CheckError(reply.status === 429 ? 'rate_limited' : 'unavailable', `GET ${path} kept answering HTTP ${reply.status}`);
      }
      const requested = reply.status === 429 ? retryAfterMs(reply.retryAfter) : null;
      if (requested !== null && requested > MAX_RETRY_AFTER_MS) {
        throw new CheckError('rate_limited', `Open Dental asked to wait ${Math.round(requested / 1000)} s before the next request; stopping`);
      }
      await sleep(requested ?? BACKOFF_BASE_MS * 2 ** (attempt - 1));
    }
  }

  return {
    get,
    setMinIntervalMs: (ms) => {
      minIntervalMs = ms;
    },
    stats,
  };
}
