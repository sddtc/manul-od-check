// The documents say what the code does: generated pages match, every cited id is defined, the README has its notice.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { capacityDoc } from '../support/capacity-doc.js';

const ROOT = new URL('../../../', import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, ROOT), 'utf8');
const ID = /\b(S-[A-Z][A-Z0-9-]*[A-Z0-9]|[DEL]-\d\d|C-\d\d)\b/g;

test('docs > docs/capacity.md is exactly what the capacity arithmetic generates (run `npm run docs` to refresh)', () => {
  assert.equal(read('docs/capacity.md'), capacityDoc());
});

test('docs > every manul-e id cited in the source, README, docs and outreach notes is defined in provenance.md', () => {
  const provenance = read('provenance.md');
  const defined = new Set([...provenance.matchAll(/^\| (\S+) \|/gm)].map((m) => m[1] ?? ''));
  const files = [
    ...readdirSync(new URL('src/', ROOT)).map((f) => `src/${f}`),
    'README.md',
    ...readdirSync(new URL('docs/', ROOT)).map((f) => `docs/${f}`),
    ...(existsSync(new URL('outreach/', ROOT)) ? readdirSync(new URL('outreach/', ROOT)).map((f) => `outreach/${f}`) : []),
  ];
  for (const file of files) {
    for (const id of new Set(read(file).match(ID) ?? [])) {
      assert.ok(defined.has(id), `${file} cites ${id}, which provenance.md does not define`);
    }
  }
});

test('docs > the README starts with the not-affiliated notice and links Manul once as the paid option', () => {
  const readme = read('README.md');
  const [, afterTitle = ''] = readme.split(/^# .*\n/m);
  assert.ok(
    afterTitle.trimStart().startsWith("Not affiliated with, endorsed by, or partnered with Open Dental Software, Inc. 'Open Dental' is a trademark of its owner, used only to describe compatibility"),
    afterTitle.slice(0, 200),
  );
  assert.match(readme, /## When you want the sync written for you/);
  assert.ok(readme.includes('https://manul.gumroad.com/l/manul'));
});

test('docs > the README sample is the saved output of the real run against the public test database', () => {
  const sample = read('provenance/live/sample-output.txt');
  assert.ok(read('README.md').includes(sample.trimEnd()), 'README sample differs from provenance/live/sample-output.txt');
  assert.ok(sample.trimEnd().endsWith('Want the sync written for you? Manul (unofficial, not affiliated with Open Dental): https://manul.gumroad.com/l/manul'));
});

test('docs > each forum template cites every fact, ends with the optional link and the disclosure, and uses none of the banned words', () => {
  const text = read('outreach/forum-answer-templates.md');
  assert.ok(!/\b(partner\w*|authori[sz]ed|certified|official)\b/i.test(text), 'a banned word is in the templates');
  const templates = text.split(/^## \d\. /m).slice(1);
  assert.equal(templates.length, 4);
  for (const template of templates) {
    const lines = template.split('\n').map((l) => l.trimEnd());
    const title = lines[0] ?? '';
    const body = lines.slice(1, lines.lastIndexOf('---') === -1 ? undefined : lines.lastIndexOf('---')).filter((l) => l.trim() !== '');
    const facts = body.filter((l) => !/^(Use for:|Optional:|Disclosure:|---)/.test(l) && !l.endsWith(':'));
    assert.ok(facts.length >= 4, title);
    for (const fact of facts) assert.ok(fact.includes('<!--') && fact.includes('-->'), `${title}: fact without a source comment: ${fact.slice(0, 60)}`);
    const tail = body.slice(-2);
    assert.match(tail[0] ?? '', /^Optional: .*https:\/\/github\.com\/sddtc\/manul-od-check$/, title);
    assert.equal(tail[1], 'Disclosure: I sell a sync SDK for Open Dental data (Manul).', title);
    assert.ok(body.join(' ').split(/\s+/).length < 330, `${title} is not short`);
  }
});
