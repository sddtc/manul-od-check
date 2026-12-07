import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOOL_VERSION } from '../../src/main.js';
import { FAKE_CUSTOMER_KEY, FAKE_DEVELOPER_KEY } from '../support/fake-od.js';
import { runCommand } from '../support/run.js';

test('cli > keys given by a prompt (terminal, nothing in the environment) are used and never printed', async () => {
  const prompts: string[] = [];
  const r = await runCommand({ env: {}, tty: true, typed: [FAKE_DEVELOPER_KEY, FAKE_CUSTOMER_KEY], prompts, od: { rows: { claims: 3 } } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(prompts, ['Developer key: ', 'Customer key: ']);
  assert.ok(!r.stdout.includes(FAKE_DEVELOPER_KEY) && !r.stderr.includes(FAKE_CUSTOMER_KEY));
});

test('cli > without keys and without a terminal it says which variables to set and exits 64, sending nothing', async () => {
  const r = await runCommand({ env: {}, tty: false });
  assert.equal(r.code, 64);
  assert.match(r.stderr, /Set OD_DEVELOPER_KEY and OD_CUSTOMER_KEY/);
  assert.equal(r.od.log.length, 0);
  assert.equal(r.stdout, '');
});

test('cli > a key with a space or a slash is refused before any request, without echoing it', async () => {
  for (const bad of ['has space', 'has/slash']) {
    const r = await runCommand({ env: { OD_DEVELOPER_KEY: bad, OD_CUSTOMER_KEY: FAKE_CUSTOMER_KEY } });
    assert.equal(r.code, 64);
    assert.ok(!r.stderr.includes(bad));
    assert.equal(r.od.log.length, 0);
  }
});

test('cli > keys are not accepted as arguments', async () => {
  const r = await runCommand({ args: ['--developer-key', 'abc'] });
  assert.equal(r.code, 64);
  assert.ok(!r.stderr.includes('abc'.repeat(2)));
  assert.equal(r.od.log.length, 0);
});

test('cli > bad usage exits 64 and sends no request', async () => {
  const cases: string[][] = [['--mode', 'bogus'], ['--tier', 'gold'], ['--base-url', 'http://x.test'], ['--mode', 'service', '--base-url', 'ftp://x'], ['--test-database', '--mode', 'local'], ['extra'], ['--nope']];
  for (const args of cases) {
    const r = await runCommand({ args });
    assert.equal(r.code, 64, args.join(' '));
    assert.match(r.stderr, /Run with --help/);
    assert.equal(r.od.log.length, 0);
    assert.equal(r.stdout, '');
  }
});

test('cli > --help and --version print and exit 0 without a request', async () => {
  const help = await runCommand({ args: ['--help'], env: {} });
  assert.equal(help.code, 0);
  assert.match(help.stdout, /never accepted as\narguments/);
  const version = await runCommand({ args: ['--version'], env: {} });
  assert.equal(version.stdout, `${TOOL_VERSION}\n`);
  assert.equal(help.od.log.length + version.od.log.length, 0);
});

test('cli > --test-database uses the published keys and remote mode, and needs no environment', async () => {
  const r = await runCommand({ args: ['--test-database'], env: {}, od: { developerKey: 'NFF6i0KrXrxDkZHt', customerKey: 'VzkmZEaUWOjnQX2z', rows: { claims: 2 } } });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /claims\s+yes\s+2/);
});
