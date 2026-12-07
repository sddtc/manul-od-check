// Count the rows of a list without reading it: ask for one row at a chosen Offset and see whether there is one.
// Sources: S-PAGE (Limit and Offset; "GET /appointments?Offset=400 ... returns appointments 400 through 499"),
// E-15 (an offset past the end answers 200 with an empty list), E-16 (paging by offset equals one big request on a
// quiet database). Rows N sit at offsets 0 to N-1, so N is the smallest offset with no row. The probe gallops
// (64, 512, 4096 ...) and then halves, which costs about log2(N) + log8(N) requests instead of N / 100.
// This is exact while nobody adds or deletes rows during the count, and off by those rows otherwise.

export type RowCount =
  | { readonly kind: 'exact'; readonly rows: number }
  | { readonly kind: 'over'; readonly atLeast: number };

const GALLOP_START = 64;
const GALLOP_FACTOR = 8;
/** No practice holds this many rows in one family; stop instead of probing forever. */
export const MAX_OFFSET = 20_000_000;

/** `rowAtZero`, when the caller already asked for offset 0, saves one request. */
export async function countRows(hasRowAt: (offset: number) => Promise<boolean>, rowAtZero?: boolean): Promise<RowCount> {
  if (!(rowAtZero ?? (await hasRowAt(0)))) return { kind: 'exact', rows: 0 };
  let lo = 0; // a row exists here
  let hi = GALLOP_START; // looking for an offset with no row
  while (await hasRowAt(hi)) {
    lo = hi;
    hi *= GALLOP_FACTOR;
    if (hi > MAX_OFFSET) return { kind: 'over', atLeast: lo + 1 };
  }
  while (hi - lo > 1) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (await hasRowAt(mid)) lo = mid;
    else hi = mid;
  }
  return { kind: 'exact', rows: hi };
}
