import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLOSING_LINE } from '../../src/render.js';
import { FAKE_CUSTOMER_KEY, FAKE_DEVELOPER_KEY, SENTINEL } from '../support/fake-od.js';
import type { FakeOdOptions } from '../support/fake-od.js';
import { runCommand } from '../support/run.js';

/** Notes wrap at 100 columns; match on their text with the wrapping undone. */
const flat = (text: string): string => text.replace(/\n\s+/g, ' ');

const PRACTICE: FakeOdOptions['rows'] = { appointments: 43, procedurelogs: 250_000, claims: 12, claimprocs: 82, claimpayments: 2, payments: 0, paysplits: 5 };

test('check > reports the key, practice title, version, every family with its row count, a load estimate and notes', async () => {
  const r = await runCommand({ od: { rows: PRACTICE, permissions: ['ApiReadAll', 'ApiComm'] } });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /works\s+yes/);
  assert.match(r.stdout, /mode\s+remote \(https:\/\/api\.opendental\.com\/api\/v1\)/);
  assert.match(r.stdout, /practice\s+Fake Dental Clinic/);
  assert.match(r.stdout, /version\s+26\.2\.9\.0/);
  assert.match(r.stdout, /every family is available from a version at or below yours \(highest minimum: 24\.4\.24, paysplits\)/);
  assert.match(r.stdout, /Manul target 25\.x or later \(Manul's own target, not an Open Dental rule\): met/);
  const rowOf = (name: string): string[] => (r.stdout.split('\n').find((l) => l.trim().startsWith(`${name} `)) ?? '').trim().split(/\s{2,}/);
  assert.deepEqual(rowOf('appointments').slice(0, 3), ['appointments', 'yes', '43']);
  assert.deepEqual(rowOf('procedurelogs').slice(0, 3), ['procedurelogs', 'yes', '250,000']);
  assert.deepEqual(rowOf('payments').slice(0, 3), ['payments', 'yes', '0']);
  assert.deepEqual(rowOf('paysplits').slice(0, 3), ['paysplits', 'yes', '5']);
  assert.match(r.stdout, /First load and reconcile of the families above/);
  assert.match(r.stdout, /1 s, 100-row pages \(any paid tier\)\s.*<- your key/);
  assert.match(r.stdout, /Sync notes for this practice/);
});

test('check > the closing line is the last line and appears once', async () => {
  const r = await runCommand({ od: { rows: PRACTICE } });
  const lines = r.stdout.trimEnd().split('\n');
  assert.equal(lines[lines.length - 1], 'Want the sync written for you? Manul (unofficial, not affiliated with Open Dental): https://manul.gumroad.com/l/manul');
  assert.equal(lines[lines.length - 1], CLOSING_LINE);
  assert.equal(r.stdout.split(CLOSING_LINE).length - 1, 1);
});

test('check > no patient value and no key reaches stdout or stderr', async () => {
  const r = await runCommand({ od: { rows: PRACTICE } });
  for (const text of [r.stdout, r.stderr]) {
    assert.ok(!text.includes(SENTINEL));
    assert.ok(!text.includes(FAKE_DEVELOPER_KEY));
    assert.ok(!text.includes(FAKE_CUSTOMER_KEY));
  }
});

test('check > asks for one row at a time and uses only read paths and the documented parameters', async () => {
  const r = await runCommand({ od: { rows: PRACTICE } });
  const paths = new Set(['/securityperms', '/preferences', '/appointments', '/procedurelogs', '/claims', '/claimprocs', '/claimpayments', '/payments', '/paysplits']);
  const params = new Set(['PrefName', 'Limit', 'Offset', 'SecDateTEdit']);
  for (const q of r.od.log) {
    assert.ok(paths.has(q.path), q.path);
    assert.ok(Object.keys(q.params).every((k) => params.has(k)), JSON.stringify(q.params));
    if (q.path !== '/securityperms' && q.path !== '/preferences') assert.equal(q.params['Limit'], '1');
    assert.equal(q.authorization, `ODFHIR ${FAKE_DEVELOPER_KEY}/${FAKE_CUSTOMER_KEY}`);
  }
  assert.ok(r.od.log.length < 150, `${r.od.log.length} requests for 250,000 + small families`);
});

test('check > reads the tier from the permissions and paces by it: 5 s for ReadAll only, 1 s for a paid key, 500 ms for Enterprise', async () => {
  const cases: Array<[string[], number, RegExp]> = [
    [['ApiReadAll'], 5000, /readAll \(read from the key's permissions\): 5 s between requests, pages up to 100 rows/],
    [['ApiReadAll', 'ApiComm'], 1000, /standard \(read from the key's permissions\): 1 s between requests, pages up to 100 rows/],
    [['ApiReadAll', 'ApiComm', 'ApiEnterprise'], 500, /enterprise \(read from the key's permissions\): 500 ms between requests, pages up to 1,000 rows/],
  ];
  for (const [permissions, interval, pace] of cases) {
    const r = await runCommand({ od: { rows: { claims: 12 }, permissions } });
    assert.match(r.stdout, pace);
    assert.ok(r.sleeps.length > 3 && r.sleeps.every((ms) => ms === interval), `${interval}: ${r.sleeps.slice(0, 4)}`);
  }
});

test('check > --tier overrides the permissions, and says so', async () => {
  const r = await runCommand({ args: ['--tier', 'readAll'], od: { rows: { claims: 1 }, permissions: ['ApiReadAll', 'ApiComm', 'ApiEnterprise'] } });
  assert.match(r.stdout, /readAll \(set with --tier\): 5 s between requests/);
  assert.ok(r.sleeps.every((ms) => ms === 5000));
});

test('check > Service and Local modes are not throttled and say so', async () => {
  const r = await runCommand({ args: ['--mode', 'service', '--base-url', 'http://10.0.0.5:30223/api/v1'], od: { rows: { claims: 100 } } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.sleeps, []);
  assert.match(r.stdout, /mode\s+service \(http:\/\/10\.0\.0\.5:30223\/api\/v1\)/);
  assert.match(r.stdout, /not throttled \(Local and Service modes\)/);
  assert.match(r.stdout, /no throttle, 100-row pages/);
});

test('check > a database below a family minimum says which families it cannot serve, and exits 2', async () => {
  const r = await runCommand({ od: { version: '23.1.4', rows: { appointments: 3, procedurelogs: 4, claims: 5 } } });
  assert.equal(r.code, 2);
  assert.match(r.stdout, /not met: claims needs 23\.3\.11, claimprocs needs 23\.2\.16, claimpayments needs 23\.2\.15, payments needs 23\.3\.11, paysplits needs 24\.4\.24/);
  assert.match(r.stdout, /Manul target 25\.x or later \(Manul's own target, not an Open Dental rule\): not met/);
  assert.match(r.stdout, /claims\s+no\s+-\s+HTTP 400: version is below the documented minimum 23\.3\.11/);
  assert.match(r.stdout, /appointments\s+yes\s+3/);
  assert.ok(r.stdout.trimEnd().endsWith(CLOSING_LINE));
});

test('check > a family the key cannot read does not stop the others, and is left out of the estimate', async () => {
  const r = await runCommand({ od: { rows: { appointments: 7, paysplits: 900 }, refuse: ['paysplits'] } });
  assert.equal(r.code, 2);
  assert.match(r.stdout, /paysplits\s+no\s+-\s+HTTP 400: the key or the version does not allow it/);
  assert.match(r.stdout, /appointments\s+yes\s+7/);
  assert.ok(!/paysplits \(900 rows\)/.test(r.stdout));
});

test('check > a wrong key stops with a plain message, exit 1, and prints neither the report nor the closing line', async () => {
  const r = await runCommand({ env: { OD_DEVELOPER_KEY: FAKE_DEVELOPER_KEY, OD_CUSTOMER_KEY: 'wrongCustomerKey999' }, od: { rows: PRACTICE } });
  assert.equal(r.code, 1);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /HTTP 400/);
  assert.ok(!r.stderr.includes('wrongCustomerKey999') && !r.stderr.includes(FAKE_DEVELOPER_KEY));
  assert.equal(r.od.log.length, 1);
});

test('check > a practice with no title, and a title with control characters, print safely', async () => {
  const none = await runCommand({ od: { title: null, rows: { claims: 1 } } });
  assert.match(none.stdout, /practice\s+\(no practice title is set\)/);
  const hostile = await runCommand({ od: { title: 'Evil\u001b[2J\u0007 Dental', rows: { claims: 1 } } });
  assert.ok(!hostile.stdout.includes('\u001b') && !hostile.stdout.includes('\u0007'));
  assert.match(hostile.stdout, /practice\s+Evil\[2J Dental/);
});

test('check > says what claim procedures did with a filter set to the year 2999, as observed on this server', async () => {
  const ignored = await runCommand({ od: { rows: { claimprocs: 82 } } });
  assert.match(flat(ignored.stdout), /claimprocs with SecDateTEdit set to the year 2999 returned rows, so that filter is ignored here/);
  const honoured = await runCommand({ od: { rows: { claimprocs: 82 }, honourClaimprocFilter: true } });
  assert.match(flat(honoured.stdout), /returned no rows, so that filter is honoured here/);
  const none = await runCommand({ od: { rows: { claimprocs: 0 } } });
  assert.ok(!/year 2999/.test(none.stdout));
  assert.equal(none.od.log.filter((q) => q.params['SecDateTEdit'] !== undefined).length, 0);
});

test('check > notes appear only for families the practice has rows in, each with the ids it rests on', async () => {
  const empty = await runCommand({ od: { rows: {} } });
  assert.ok(!/no change filter/.test(empty.stdout));
  assert.ok(!/Payments can be filtered only/.test(empty.stdout));
  assert.ok(!/leaves no row and no timestamp/.test(empty.stdout));
  const full = await runCommand({ od: { rows: { appointments: 10, claims: 10, claimprocs: 10, payments: 10, paysplits: 10 } } });
  assert.match(flat(full.stdout), /claimprocs \(10 rows\) and paysplits \(10 rows\) have no change filter\./);
  assert.match(flat(full.stdout), /Payments can be filtered only by DateEntry/);
  assert.match(flat(full.stdout), /A deleted claim or pay split leaves no row and no timestamp behind/);
  assert.match(flat(full.stdout), /only a 404 means it is gone\. Payments and pay splits have no single-row GET, so confirming them takes a second full read/);
  assert.match(flat(full.stdout), /\[D-14, E-25\]/);
  assert.match(flat(full.stdout), /\[D-20, E-37, E-38, E-39\]/);
});

test('check > a first load longer than ten minutes adds the paging-drift note, a short one does not', async () => {
  const long = await runCommand({ od: { rows: { procedurelogs: 250_000 } } });
  assert.match(flat(long.stdout), /A first load takes about .* at this key's pace\./);
  const short = await runCommand({ od: { rows: { procedurelogs: 300 } } });
  assert.ok(!/A first load takes about/.test(short.stdout));
});

test('check > a long count prints progress to stderr and nothing but the report to stdout', async () => {
  const r = await runCommand({ od: { rows: { appointments: 43 } } });
  assert.match(r.stderr, /appointments: 43 rows \(\d+ requests\)/);
  assert.ok(!r.stdout.includes('requests)'));
});
