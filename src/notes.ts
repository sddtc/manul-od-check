// Plain notes on the sync hazards that matter for this practice. Each note is built from facts in the manul-e
// decisions and evidence table, and ends with the ids it rests on; provenance.md maps every id to its source.
// A note appears only when the practice has rows in the families it is about.
import { estimate, formatDuration, scenarioForKey, walkRequests } from './capacity.js';
import type { FamilyName } from './families.js';
import type { Report } from './report.js';
import { rowsByFamily } from './report.js';

export interface Note {
  readonly text: string;
  /** manul-e ids: E-nn evidence entries, D-nn decisions. */
  readonly ids: readonly string[];
}

const SINGULAR: Readonly<Record<FamilyName, string>> = {
  appointments: 'appointment',
  procedurelogs: 'procedure log',
  claims: 'claim',
  claimprocs: 'claim procedure',
  claimpayments: 'claim payment',
  payments: 'payment',
  paysplits: 'pay split',
};

const n = (value: number): string => value.toLocaleString('en-US');
const join = (names: readonly string[], word: 'and' | 'or' = 'and'): string => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} ${word} ${names[names.length - 1]}`);
/** A long first load is one that outlasts a coffee break: ten minutes. */
const LONG_LOAD_SECONDS = 600;

export function syncNotes(report: Report): Note[] {
  const rows = rowsByFamily(report);
  const has = (name: FamilyName): boolean => (rows[name] ?? 0) > 0;
  const withRows = (names: readonly FamilyName[]): FamilyName[] => names.filter(has);

  const scenario = scenarioForKey(report.mode, report.tier);
  const secondsPerRequest = Math.max(scenario.minIntervalMs, report.requestMs) / 1000;
  /** Requests and time of one full read of the given families at this key's page size and pace. */
  const fullRead = (names: readonly FamilyName[]): string => {
    const requests = names.reduce((sum, name) => sum + walkRequests(rows[name] ?? 0, scenario.pageSize), 0);
    return `about ${n(requests)} requests, ${formatDuration(requests * secondsPerRequest)}`;
  };
  const notes: Note[] = [];

  const noFilter = withRows(['claimprocs', 'paysplits']);
  if (noFilter.length > 0) {
    const sizes = noFilter.map((name) => `${name} (${n(rows[name] ?? 0)} rows)`);
    notes.push({
      text: `${join(sizes)} ${noFilter.length > 1 ? 'have' : 'has'} no change filter. A sync cannot ask what changed, so it reads the whole list each time: ${fullRead(noFilter)} per pass at this key's pace.`,
      ids: ['D-14', 'E-25'],
    });
  }

  if (has('payments')) {
    notes.push({
      text: 'Payments can be filtered only by DateEntry, a date with no time. A filtered read shows new payments. An edit to an older payment does not show in it, and only a comparison with a full read finds it.',
      ids: ['D-12', 'E-26'],
    });
  }

  const hardDeleted = withRows(['claims', 'claimpayments', 'paysplits']);
  if (hardDeleted.length > 0) {
    const procedures = has('procedurelogs') ? ' Procedure logs are the exception: a deleted procedure stays in the list with status D.' : '';
    notes.push({
      text: `A deleted ${join(hardDeleted.map((name) => SINGULAR[name]), 'or')} leaves no row and no timestamp behind, so no filter shows it. It is noticed only when a row you stored is missing from a full read.${procedures}`,
      ids: ['E-30', 'D-19'],
    });
  }

  if (Object.values(rows).some((count) => count > 0)) {
    const secondPass = withRows(['payments', 'paysplits']);
    const noSingleGet = secondPass.length > 0 ? ` Payments and pay splits have no single-row GET, so confirming them takes a second full read: ${fullRead(secondPass)}.` : '';
    notes.push({
      text: `Do not call a row deleted because one read missed it. Ask for it by id (for example GET /claims/{id}), and only a 404 means it is gone.${noSingleGet}`,
      ids: ['D-20', 'E-37', 'E-38', 'E-39'],
    });
  }

  const observed =
    report.claimprocFilter === 'ignored'
      ? ' On this server, claimprocs with SecDateTEdit set to the year 2999 returned rows, so that filter is ignored here.'
      : report.claimprocFilter === 'honoured'
        ? ' On this server, claimprocs with SecDateTEdit set to the year 2999 returned no rows, so that filter is honoured here.'
        : '';
  notes.push({
    text: `Open Dental does not reject a filter it does not support. It ignores the parameter and returns every row, so a misspelled or unsupported filter looks like success.${observed} Check each returned row's stamp against the filter you sent.`,
    ids: ['E-24', 'D-09'],
  });

  if (withRows(['appointments', 'procedurelogs', 'claims', 'claimpayments']).length > 0) {
    notes.push({
      text: 'Change stamps carry no time zone, and an hour of them can repeat when the clocks go back. Read from a couple of hours before your last high-water mark, not exactly at it.',
      ids: ['E-32', 'D-13'],
    });
  }

  const load = estimate(rows, scenario, report.requestMs).loadSeconds;
  if (load > LONG_LOAD_SECONDS) {
    notes.push({
      text: `A first load takes about ${formatDuration(load)} at this key's pace. Rows added, deleted or moved while it runs can shift plain Offset paging, which skips a row when an earlier row is deleted between two requests. Compare with a full read afterwards.`,
      ids: ['E-19', 'D-08'],
    });
  }

  return notes;
}
