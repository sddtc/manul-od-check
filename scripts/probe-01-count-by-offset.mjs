// Live probe 01 (GET only, public test database): does counting by one-row offset probes agree with reading every page?
// Also records the shape facts the checker relies on: the permission list, a Limit=1 read, and a stamp filter that is
// silently ignored. Writes counts and statuses only, never a row. Needs `npm run build` first.
// Usage: node scripts/probe-01-count-by-offset.mjs
import { writeFileSync } from 'node:fs';
import { countRows } from '../dist/src/count.js';
import { FAMILIES } from '../dist/src/families.js';
import { tierFromPermissions } from '../dist/src/modes.js';
import { createClient, Secret } from '../dist/src/od.js';

// The published test keys, S-AUTH.
const client = createClient({
  baseUrl: 'https://api.opendental.com/api/v1',
  developerKey: new Secret('NFF6i0KrXrxDkZHt'),
  customerKey: new Secret('VzkmZEaUWOjnQX2z'),
  minIntervalMs: 1000, // the 1 s class: kind to a database everyone shares
});

const out = { probe: 'probe-01-count-by-offset', ranAt: new Date().toISOString(), families: {}, notes: {} };

const perms = await client.get('/securityperms');
out.notes.securityperms = { status: perms.status, tierDetected: tierFromPermissions(perms.json) };

for (const f of FAMILIES) {
  // The reference: read every page of 100 and add up the rows.
  let full = 0;
  let pages = 0;
  for (let offset = 0; ; offset += 100) {
    const r = await client.get(f.path, { Limit: 100, Offset: offset });
    if (r.status !== 200 || !Array.isArray(r.json)) throw new Error(`${f.name}: HTTP ${r.status}`);
    pages++;
    full += r.json.length;
    if (r.json.length < 100) break;
  }
  const before = client.stats.requests;
  const count = await countRows(async (offset) => {
    const r = await client.get(f.path, { Limit: 1, Offset: offset });
    if (r.status !== 200 || !Array.isArray(r.json)) throw new Error(`${f.name}: HTTP ${r.status} at offset ${offset}`);
    return r.json.length > 0;
  });
  out.families[f.name] = { fullReadRows: full, fullReadPages: pages, probeCount: count, probeRequests: client.stats.requests - before, agrees: count.kind === 'exact' && count.rows === full };
}

// A stamp filter the server does not support: is it rejected or silently ignored? (claim procedures have no stamp filter)
const ignored = await client.get('/claimprocs', { SecDateTEdit: '2999-01-01 00:00:00', Limit: 1 });
out.notes.claimprocsFutureSecDateTEdit = { status: ignored.status, rowsReturnedWithLimit1: Array.isArray(ignored.json) ? ignored.json.length : null };
const honoured = await client.get('/claims', { SecDateTEdit: '2999-01-01 00:00:00', Limit: 1 });
out.notes.claimsFutureSecDateTEdit = { status: honoured.status, rowsReturnedWithLimit1: Array.isArray(honoured.json) ? honoured.json.length : null };

out.requests = client.stats.requests;
writeFileSync(new URL('../provenance/live/probe-01-count-by-offset.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out, null, 2));
