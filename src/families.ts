// The seven families the checker looks at. Every field below is a documented or observed fact:
//  path: S-URL (lowercase plural resources); minVersion: D-24 and docs/families.md (the "Version Added" notes of
//  S-APPT-GET, S-PROC-GET, S-CLAIM-GET, S-CPROC-GET, S-CPAY-GET, S-PAY-GET, S-SPLIT-GET);
//  filter: D-11, D-12, D-14 and E-25 (which family has a change filter, and of what kind);
//  singleGet: E-37 and E-39 (payments and pay splits have no single-row GET).

export type FamilyName = 'appointments' | 'procedurelogs' | 'claims' | 'claimprocs' | 'claimpayments' | 'payments' | 'paysplits';

export type ChangeFilter =
  | { readonly kind: 'stamp'; readonly param: string }
  | { readonly kind: 'date'; readonly param: string }
  | { readonly kind: 'none' };

export interface FamilySpec {
  readonly name: FamilyName;
  readonly path: string;
  readonly minVersion: string;
  readonly filter: ChangeFilter;
  readonly singleGet: boolean;
}

export const FAMILIES: readonly FamilySpec[] = [
  { name: 'appointments', path: '/appointments', minVersion: '21.1', filter: { kind: 'stamp', param: 'DateTStamp' }, singleGet: true },
  { name: 'procedurelogs', path: '/procedurelogs', minVersion: '21.1', filter: { kind: 'stamp', param: 'DateTStamp' }, singleGet: true },
  { name: 'claims', path: '/claims', minVersion: '23.3.11', filter: { kind: 'stamp', param: 'SecDateTEdit' }, singleGet: true },
  { name: 'claimprocs', path: '/claimprocs', minVersion: '23.2.16', filter: { kind: 'none' }, singleGet: true },
  { name: 'claimpayments', path: '/claimpayments', minVersion: '23.2.15', filter: { kind: 'stamp', param: 'SecDateTEdit' }, singleGet: true },
  { name: 'payments', path: '/payments', minVersion: '23.3.11', filter: { kind: 'date', param: 'DateEntry' }, singleGet: false },
  { name: 'paysplits', path: '/paysplits', minVersion: '24.4.24', filter: { kind: 'none' }, singleGet: false },
];

export function family(name: FamilyName): FamilySpec {
  const found = FAMILIES.find((f) => f.name === name);
  if (found === undefined) throw new Error(`unknown family ${name}`);
  return found;
}
