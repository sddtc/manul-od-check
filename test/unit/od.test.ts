import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { test } from 'node:test';
import { CheckError, createClient, Secret } from '../../src/od.js';
import type { Reply, Transport } from '../../src/od.js';
import { fakeClock } from '../support/clock.js';

const dev = new Secret('devKeyAAA');
const cust = new Secret('custKeyBBB');
const reply = (status: number, body: unknown = [], retryAfter: string | null = null): Reply => ({ status, retryAfter, body: JSON.stringify(body) });

test('od client > sends the documented authorization header and percent-encodes the query', async () => {
  const seen: Array<{ url: string; headers: Readonly<Record<string, string>> }> = [];
  const transport: Transport = async (url, headers) => {
    seen.push({ url, headers });
    return reply(200, [{ ok: true }]);
  };
  const client = createClient({ baseUrl: 'https://example.test/api/v1/', developerKey: dev, customerKey: cust, transport });
  const answer = await client.get('/claims', { SecDateTEdit: '2999-01-01 00:00:00', Limit: 1 });
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.json, [{ ok: true }]);
  assert.equal(seen[0]?.url, 'https://example.test/api/v1/claims?SecDateTEdit=2999-01-01%2000%3A00%3A00&Limit=1');
  assert.equal(seen[0]?.headers['Authorization'], 'ODFHIR devKeyAAA/custKeyBBB');
  assert.equal(seen[0]?.headers['Content-Type'], 'application/json');
});

test('od client > a key never prints, whichever way it is turned into text', () => {
  for (const text of [String(dev), `${dev}`, JSON.stringify({ dev }), inspect(dev), inspect({ nested: dev })]) {
    assert.ok(!text.includes('devKeyAAA'), text);
    assert.ok(text.includes('[redacted]'), text);
  }
});

test('od client > spaces request starts by the interval, counting the request own run time inside it', async () => {
  const clock = fakeClock();
  const starts: number[] = [];
  const transport: Transport = async () => {
    starts.push(clock.now());
    clock.advance(300); // the request itself takes 300 ms
    return reply(200);
  };
  const client = createClient({ baseUrl: 'https://x.test', developerKey: dev, customerKey: cust, transport, sleep: clock.sleep, now: clock.now, minIntervalMs: 1000 });
  for (let i = 0; i < 4; i++) await client.get('/appointments');
  assert.deepEqual(starts, [0, 1000, 2000, 3000]);
  assert.equal(client.stats.requests, 4);
  assert.equal(client.stats.busyMs, 1200);
});

test('od client > the first request is not delayed, and the interval can change once the tier is known', async () => {
  const clock = fakeClock();
  const starts: number[] = [];
  const transport: Transport = async () => {
    starts.push(clock.now());
    return reply(200);
  };
  const client = createClient({ baseUrl: 'https://x.test', developerKey: dev, customerKey: cust, transport, sleep: clock.sleep, now: clock.now });
  await client.get('/securityperms');
  client.setMinIntervalMs(5000);
  await client.get('/preferences');
  await client.get('/preferences');
  assert.deepEqual(starts, [0, 5000, 10_000]);
});

test('od client > a 429 waits for Retry-After and then succeeds', async () => {
  const clock = fakeClock();
  let calls = 0;
  const transport: Transport = async () => (++calls === 1 ? reply(429, 'busy', '7') : reply(200, [1]));
  const client = createClient({ baseUrl: 'https://x.test', developerKey: dev, customerKey: cust, transport, sleep: clock.sleep, now: clock.now });
  const answer = await client.get('/claims');
  assert.equal(answer.status, 200);
  assert.deepEqual(clock.sleeps, [7000]);
  assert.equal(client.stats.requests, 2);
});

test('od client > keeps answering 429 or 504 gives up with a typed error that names no key', async () => {
  for (const status of [429, 504]) {
    const clock = fakeClock();
    const client = createClient({ baseUrl: 'https://x.test', developerKey: dev, customerKey: cust, transport: async () => reply(status), sleep: clock.sleep, now: clock.now });
    await assert.rejects(client.get('/claims'), (e: unknown) => {
      assert.ok(e instanceof CheckError);
      assert.equal(e.code, status === 429 ? 'rate_limited' : 'unavailable');
      assert.ok(!e.message.includes('devKeyAAA') && !e.message.includes('custKeyBBB'));
      return true;
    });
    assert.equal(client.stats.requests, 4);
  }
});

test('od client > a Retry-After over two minutes stops at once instead of sleeping', async () => {
  const clock = fakeClock();
  const client = createClient({ baseUrl: 'https://x.test', developerKey: dev, customerKey: cust, transport: async () => reply(429, 'busy', '86400'), sleep: clock.sleep, now: clock.now });
  await assert.rejects(client.get('/claims'), (e: unknown) => e instanceof CheckError && e.code === 'rate_limited');
  assert.deepEqual(clock.sleeps, []);
  assert.equal(client.stats.requests, 1);
});

test('od client > a network failure is retried with backoff, and gives up after four tries', async () => {
  const clock = fakeClock();
  const transport: Transport = async () => {
    throw new Error('socket hang up with ODFHIR devKeyAAA/custKeyBBB in it');
  };
  const client = createClient({ baseUrl: 'https://x.test', developerKey: dev, customerKey: cust, transport, sleep: clock.sleep, now: clock.now });
  await assert.rejects(client.get('/claims'), (e: unknown) => {
    assert.ok(e instanceof CheckError && e.code === 'unavailable');
    assert.ok(!e.message.includes('devKeyAAA'), 'the transport error text is not copied into ours');
    return true;
  });
  assert.deepEqual(clock.sleeps, [1000, 2000, 4000]);
});

test('od client > 400 and 401 come back as answers, not exceptions, and a body that is not JSON gives undefined', async () => {
  const transport: Transport = async (url) => (url.endsWith('/a') ? reply(400, 'nope') : { status: 401, retryAfter: null, body: '<html>' });
  const client = createClient({ baseUrl: 'https://x.test', developerKey: dev, customerKey: cust, transport });
  const a = await client.get('/a');
  assert.deepEqual([a.status, a.json], [400, 'nope']);
  const b = await client.get('/b');
  assert.deepEqual([b.status, b.json], [401, undefined]);
});
