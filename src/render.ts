// The report as text. Counts, status words, versions and the practice title only: no patient value is ever in a Report.
import { estimate, formatDuration, scenariosFor } from './capacity.js';
import { minIntervalMs, maxPageSize } from './modes.js';
import { syncNotes } from './notes.js';
import type { FamilyReport, Report } from './report.js';
import { rowsByFamily } from './report.js';
import { compareVersions, parseVersion } from './version.js';

export const MANUL_URL = 'https://manul.gumroad.com/l/manul';
/** The last line of every finished report, printed once. */
export const CLOSING_LINE = `Want the sync written for you? Manul (unofficial, not affiliated with Open Dental): ${MANUL_URL}`;
/** Manul's own target (D-24, docs/families.md: "Manul targets 25.x and later"). It is not an Open Dental rule. */
const MANUL_TARGET = '25';

const n = (value: number): string => value.toLocaleString('en-US');

function wrap(text: string, indent: number, width = 100): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line !== '' && indent + line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line === '' ? word : `${line} ${word}`;
    }
  }
  if (line !== '') lines.push(line);
  return lines.map((l) => ' '.repeat(indent) + l);
}

function table(header: readonly string[], body: readonly (readonly string[])[], indent = 2): string[] {
  const all = [header, ...body];
  const widths = header.map((_, col) => Math.max(...all.map((row) => (row[col] ?? '').length)));
  return all.map((row) => ' '.repeat(indent) + row.map((cell, col) => (col === row.length - 1 ? cell : cell.padEnd(widths[col] ?? 0))).join('  ').trimEnd());
}

function paceLine(report: Report): string {
  const source = { permissions: "read from the key's permissions", override: 'set with --tier', assumed: 'assumed, the permissions did not say' }[report.tierSource];
  const interval = minIntervalMs(report.mode, report.tier);
  const pace = interval === 0 ? 'not throttled (Local and Service modes)' : interval < 1000 ? `${interval} ms between requests` : `${interval / 1000} s between requests`;
  return `${report.tier} (${source}): ${pace}, pages up to ${n(maxPageSize(report.mode, report.tier))} rows`;
}

function versionLines(report: Report): string[] {
  if (report.programVersion === null) return ['  version      could not be read'];
  const version = parseVersion(report.programVersion);
  const lines = [`  version      ${report.programVersion}`];
  if (version === null) return lines;
  const unmet = report.families.filter((f) => compareVersions(version, parseVersion(f.family.minVersion) ?? []) < 0);
  const highest = [...report.families].sort((a, b) => compareVersions(parseVersion(b.family.minVersion) ?? [], parseVersion(a.family.minVersion) ?? []))[0];
  lines.push(
    unmet.length === 0
      ? `  documented   every family is available from a version at or below yours (highest minimum: ${highest?.family.minVersion ?? '?'}, ${highest?.family.name ?? '?'})`
      : `  documented   not met: ${unmet.map((f) => `${f.family.name} needs ${f.family.minVersion}`).join(', ')}`,
  );
  const major = version[0];
  lines.push(`  Manul target 25.x or later (Manul's own target, not an Open Dental rule): ${major !== undefined && major >= Number(MANUL_TARGET) ? 'met' : 'not met'}`);
  return lines;
}

function familyRow(f: FamilyReport): string[] {
  if (f.access.kind === 'refused') {
    const why = f.access.versionTooLow ? `version is below the documented minimum ${f.family.minVersion}` : 'the key or the version does not allow it';
    return [f.family.name, 'no', '-', `HTTP ${f.access.status}: ${why}`];
  }
  const c = f.count;
  if (c === null || c.kind === 'unavailable') return [f.family.name, 'yes', '-', c === null ? '' : `count failed (HTTP ${c.status})`];
  return [f.family.name, 'yes', c.kind === 'exact' ? n(c.rows) : `more than ${n(c.atLeast - 1)}`, ''];
}

export function renderReport(report: Report, toolVersion: string): string {
  const out: string[] = [];
  out.push(`manul-od-check ${toolVersion}: read-only, GET requests only, no telemetry`, '');
  out.push('Key');
  out.push('  works        yes');
  out.push(`  mode         ${report.mode} (${report.baseUrl})`);
  out.push(`  practice     ${report.practiceTitle ?? '(no practice title is set)'}`);
  out.push(`  pace         ${paceLine(report)}`, '');
  out.push('Open Dental version', ...versionLines(report), '');

  out.push('Families', ...table(['family', 'can read', 'rows', ''], report.families.map(familyRow)));
  out.push('  Rows are counted with one-row probes, not by reading every page. The count is exact unless rows are added or deleted during the run.', '');

  const rows = rowsByFamily(report);
  if (Object.keys(rows).length > 0) {
    out.push(`First load and reconcile of the families above (${report.mode} mode, ${Math.round(report.requestMs)} ms per request, measured in this run)`);
    const body = scenariosFor(report.mode).map((s) => {
      const e = estimate(rows, s, report.requestMs);
      return [s.label, n(e.loadRequests), formatDuration(e.loadSeconds), n(e.reconcileRequests), formatDuration(e.reconcileSeconds), s.forTier === report.tier ? '<- your key' : ''];
    });
    out.push(...table(['throttle and page size', 'load requests', 'load time', 'reconcile requests', 'reconcile time', ''], body));
    out.push(...wrap('Each load starts with 4 identity reads and 1 clock read per family, each reconcile with the 4 identity reads. Confirming deleted rows costs more, see the notes. A request costs the larger of the throttle and its real time.', 2), '');
  } else {
    out.push('No family could be read, so there is no load estimate.', '');
  }

  const notes = syncNotes(report);
  out.push('Sync notes for this practice');
  for (const note of notes) {
    const [first = '', ...rest] = wrap(`${note.text} [${note.ids.join(', ')}]`, 4);
    out.push(`  - ${first.trimStart()}`, ...rest);
  }
  out.push('');
  out.push(`Checked with ${n(report.requests)} GET requests in ${formatDuration(report.elapsedSeconds)}. This output holds counts only: no patient value was printed or kept.`);
  out.push(CLOSING_LINE);
  return out.join('\n');
}
