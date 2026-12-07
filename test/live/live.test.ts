// Live test against Open Dental's public test database. GET requests only. Run with: npm run test:live
// The database is shared and other developers write to it, so each count is compared with an independent read taken
// before and after the check, and must lie between them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FAMILIES } from '../../src/families.js';
import { main } from '../../src/main.js';
import { createClient, Secret } from '../../src/od.js';
import { CLOSING_LINE } from '../../src/render.js';

const live = process.env['MANUL_OD_LIVE'] === '1';

/** Read every page of 100 and add up the rows: slow and exact, nothing like the checker's probe. */
async function fullCounts(): Promise<Record<string, number>> {
  const client = createClient({ baseUrl: 'https://api.opendental.com/api/v1', developerKey: new Secret('NFF6i0KrXrxDkZHt'), customerKey: new Secret('VzkmZEaUWOjnQX2z'), minIntervalMs: 1000 });
  const counts: Record<string, number> = {};
  for (const f of FAMILIES) {
    let total = 0;
    for (let offset = 0; ; offset += 100) {
      const answer = await client.get(f.path, { Limit: 100, Offset: offset });
      assert.equal(answer.status, 200, `${f.name} at offset ${offset}`);
      assert.ok(Array.isArray(answer.json));
      total += answer.json.length;
      if (answer.json.length < 100) break;
    }
    counts[f.name] = total;
  }
  return counts;
}

test('live > the checker run against the public test database reads all seven families and counts them correctly', { skip: !live, timeout: 600_000 }, async () => {
  const before = await fullCounts();
  let stdout = '';
  let stderr = '';
  const code = await main(['--test-database'], {}, { stdout: (t) => void (stdout += t), stderr: (t) => void (stderr += t), isTTY: false, promptHidden: async () => '' });
  const after = await fullCounts();

  assert.equal(code, 0, stderr);
  assert.equal(stdout.trimEnd().split('\n').pop(), CLOSING_LINE);
  assert.match(stdout, /works\s+yes/);
  assert.match(stdout, /practice\s+\S/);
  assert.match(stdout, /version\s+\d+\.\d+/);
  for (const text of [stdout, stderr]) {
    assert.ok(!text.includes('NFF6i0KrXrxDkZHt') && !text.includes('VzkmZEaUWOjnQX2z'), 'the keys are not printed, even the published ones');
  }
  for (const f of FAMILIES) {
    const line = stdout.split('\n').find((l) => l.trim().startsWith(`${f.name} `));
    assert.ok(line, `no table row for ${f.name}`);
    const [, canRead, rows] = line.trim().split(/\s{2,}/);
    assert.equal(canRead, 'yes', f.name);
    const counted = Number((rows ?? '').replace(/,/g, ''));
    const low = Math.min(before[f.name] ?? NaN, after[f.name] ?? NaN);
    const high = Math.max(before[f.name] ?? NaN, after[f.name] ?? NaN);
    assert.ok(counted >= low && counted <= high, `${f.name}: counted ${counted}, full reads ${before[f.name]} before and ${after[f.name]} after`);
  }
});
