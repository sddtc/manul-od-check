// Structural guarantees behind the README's promises: read-only, nothing on disk, nothing sent anywhere else.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const SRC = new URL('../../../src/', import.meta.url);
const sources = readdirSync(SRC).filter((f) => f.endsWith('.ts')).map((f) => ({ file: f, text: readFileSync(new URL(f, SRC), 'utf8') }));
const code = (text: string): string => text.split('\n').filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*') && !l.trim().startsWith('/**')).join('\n');

test('guarantees > the source has no HTTP method but GET', () => {
  for (const { file, text } of sources) {
    assert.ok(!/\b(POST|PUT|DELETE|PATCH)\b/.test(code(text)), file);
  }
  const od = sources.find((s) => s.file === 'od.ts')?.text ?? '';
  assert.equal([...code(od).matchAll(/method:/g)].length, 1);
  assert.match(code(od), /method: 'GET'/);
});

test('guarantees > the source cannot write a file, spawn a process, open a socket or read the environment outside the entry point', () => {
  for (const { file, text } of sources) {
    const imports = [...text.matchAll(/from '([^']+)'/g)].map((m) => m[1] ?? '');
    for (const spec of imports) {
      assert.ok(spec.startsWith('./') || spec === 'node:util', `${file} imports ${spec}`);
    }
    assert.ok(!/process\.env/.test(code(text)) || file === 'cli.ts', `${file} reads process.env`);
  }
});

test('guarantees > the only network call is fetch, in od.ts, and only the entry point touches the process', () => {
  const fetchers = sources.filter((s) => /\bfetch\(/.test(code(s.text))).map((s) => s.file);
  assert.deepEqual(fetchers, ['od.ts']);
  const touching = sources.filter((s) => /\bprocess\./.test(code(s.text))).map((s) => s.file);
  assert.deepEqual(touching, ['cli.ts']);
});

test('guarantees > package.json: no runtime dependencies, MIT, Node 20.3 or later, one bin, nothing from outreach/ shipped', () => {
  const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as Record<string, unknown>;
  assert.equal(pkg['dependencies'], undefined);
  assert.equal(pkg['license'], 'MIT');
  assert.deepEqual(pkg['engines'], { node: '>=20.3.0' });
  assert.deepEqual(pkg['bin'], { 'manul-od-check': './dist/src/cli.js' });
  assert.equal(pkg['description'], 'Read-only checker for Open Dental API sync readiness (unofficial)');
  const files = pkg['files'] as string[];
  assert.ok(!files.some((f) => f.startsWith('outreach') || f.startsWith('scripts') || f.startsWith('test')), files.join());
});
