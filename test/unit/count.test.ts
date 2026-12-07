import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countRows, MAX_OFFSET } from '../../src/count.js';

function server(total: number) {
  const asked: number[] = [];
  return { asked, hasRowAt: async (offset: number) => (asked.push(offset), offset < total) };
}

test('count > finds the exact row count at every boundary of the probe', async () => {
  const sizes = [0, 1, 2, 63, 64, 65, 99, 100, 101, 511, 512, 513, 4095, 4096, 4097, 32_767, 32_768, 32_769, 250_000, 1_234_567];
  for (const n of sizes) {
    const s = server(n);
    assert.deepEqual(await countRows(s.hasRowAt), { kind: 'exact', rows: n }, `n=${n}`);
  }
});

test('count > finds the exact count for 300 pseudo-random sizes, in a few dozen requests at most', async () => {
  let seed = 12345;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31);
  for (let i = 0; i < 300; i++) {
    const n = next() % 2_000_000;
    const s = server(n);
    assert.deepEqual(await countRows(s.hasRowAt), { kind: 'exact', rows: n });
    assert.ok(s.asked.length <= 32, `n=${n} took ${s.asked.length} requests`);
  }
});

test('count > an empty list costs one request, and a list of 250,000 rows costs about two dozen instead of 2,500 pages', async () => {
  const empty = server(0);
  await countRows(empty.hasRowAt);
  assert.equal(empty.asked.length, 1);
  const big = server(250_000);
  await countRows(big.hasRowAt);
  assert.ok(big.asked.length <= 26, `${big.asked.length} requests`);
});

test('count > an offset the caller already asked about is not asked again', async () => {
  const s = server(43);
  assert.deepEqual(await countRows(s.hasRowAt, true), { kind: 'exact', rows: 43 });
  assert.ok(!s.asked.includes(0));
  const none = server(0);
  assert.deepEqual(await countRows(none.hasRowAt, false), { kind: 'exact', rows: 0 });
  assert.equal(none.asked.length, 0);
});

test('count > stops at an absurd size instead of probing forever', async () => {
  const s = server(Number.POSITIVE_INFINITY);
  const result = await countRows(s.hasRowAt);
  assert.equal(result.kind, 'over');
  assert.ok(s.asked.every((o) => o <= MAX_OFFSET * 8));
  assert.ok(s.asked.length < 12);
});
