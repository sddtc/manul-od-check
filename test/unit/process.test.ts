// The real binary, as a separate process, against a real local HTTP server.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { CLOSING_LINE } from '../../src/render.js';
import { FAKE_CUSTOMER_KEY, FAKE_DEVELOPER_KEY, SENTINEL } from '../support/fake-od.js';
import { serveFakeOd } from '../support/http-server.js';

const CLI = fileURLToPath(new URL('../../src/cli.js', import.meta.url));

function runBinary(args: string[], env: Record<string, string>, cwd: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd, env: { ...env, PATH: process.env['PATH'] ?? '', TMPDIR: cwd, HOME: cwd }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => void (stdout += d.toString()));
    child.stderr.on('data', (d: Buffer) => void (stderr += d.toString()));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('process > the binary reads the practice over HTTP, sends only GET, writes no file, and prints no key or patient value', async () => {
  const server = await serveFakeOd({ rows: { appointments: 43, claims: 12, claimprocs: 82, paysplits: 3 } });
  const dir = mkdtempSync(join(tmpdir(), 'od-check-'));
  try {
    const args = ['--mode', 'service', '--base-url', server.url];
    const r = await runBinary(args, { OD_DEVELOPER_KEY: FAKE_DEVELOPER_KEY, OD_CUSTOMER_KEY: FAKE_CUSTOMER_KEY }, dir);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /appointments\s+yes\s+43/);
    assert.equal(r.stdout.trimEnd().split('\n').pop(), CLOSING_LINE);
    assert.ok(server.methods.length > 20);
    assert.ok(server.methods.every((m) => m === 'GET'), [...new Set(server.methods)].join());
    for (const text of [r.stdout, r.stderr]) {
      assert.ok(!text.includes(FAKE_DEVELOPER_KEY) && !text.includes(FAKE_CUSTOMER_KEY) && !text.includes(SENTINEL));
    }
    assert.ok(!args.join(' ').includes(FAKE_DEVELOPER_KEY), 'the keys are not on the command line');
    assert.deepEqual(readdirSync(dir), [], 'nothing was written to the working directory, home or temp folder');
  } finally {
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('process > a refused key exits 1 with a message on stderr and nothing on stdout', async () => {
  const server = await serveFakeOd({ rows: { claims: 1 } });
  const dir = mkdtempSync(join(tmpdir(), 'od-check-'));
  try {
    const r = await runBinary(['--mode', 'service', '--base-url', server.url], { OD_DEVELOPER_KEY: FAKE_DEVELOPER_KEY, OD_CUSTOMER_KEY: 'notTheRightOne' }, dir);
    assert.equal(r.code, 1);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /HTTP 400/);
    assert.ok(!r.stderr.includes('notTheRightOne'));
  } finally {
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('process > with no keys and no terminal it exits 64 at once', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'od-check-'));
  try {
    const r = await runBinary([], {}, dir);
    assert.equal(r.code, 64);
    assert.match(r.stderr, /OD_DEVELOPER_KEY/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
