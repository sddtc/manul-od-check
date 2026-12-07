# manul-od-check

Not affiliated with, endorsed by, or partnered with Open Dental Software, Inc. 'Open Dental' is a trademark of its owner, used only to describe compatibility.

A free, read-only command-line checker for Open Dental API sync readiness. You run it on your own machine with your own Open Dental keys. It tells you whether the key works, what version you are on, which of the seven data families the key can read and how many rows each holds, what a first load and a reconcile will cost at each API tier, and which sync hazards apply to this practice. It is unofficial.

```sh
export OD_DEVELOPER_KEY=...   # your Open Dental developer key
export OD_CUSTOMER_KEY=...    # the practice's customer key
npx github:sddtc/manul-od-check
```

With no keys, `npx github:sddtc/manul-od-check --test-database` runs against Open Dental's public test database with the keys Open Dental publishes for it. If you run in a terminal and the variables are unset, it asks for the keys with hidden input.

Needs Node 20.3 or later. No runtime dependencies. MIT licensed.

## What it reports

1. **The key.** Whether it works, the API mode (remote, Local or Service), the practice it resolves to (the practice title only, so you can confirm it is the right practice), and the tier it is throttled at, read from the key's permissions.
2. **The version.** The Open Dental version, whether it meets the documented minimum of each family, and whether it meets 25.x. The 25.x line is Manul's own target, not an Open Dental rule, and the output says so.
3. **The seven families.** For appointments, procedure logs, claims, claim procedures, claim payments, payments and pay splits: whether the key can read it, and its row count.
4. **Load and reconcile cost.** Requests and time for a first load and for a reconcile at each tier, using the documented throttle, the page size and the request time measured in your run. The same table, for a mid-sized practice, is in [docs/capacity.md](docs/capacity.md).
5. **Sync notes.** Plain notes on the hazards that matter for this practice, for example families with no change filter, deletes that need confirmation by id, and filters the server ignores silently. Each note ends with the id of the research entry it rests on.

The output holds counts only, and no patient value. There is no telemetry.

## Sample output

A real run of `manul-od-check --test-database` from the packed tarball, installed into an empty folder. The public test database is shared and changes, so your counts will differ.

```text
manul-od-check 0.1.0: read-only, GET requests only, no telemetry

Key
  works        yes
  mode         remote (https://api.opendental.com/api/v1)
  practice     Relaxation Dental
  pace         enterprise (read from the key's permissions): 500 ms between requests, pages up to 1,000 rows

Open Dental version
  version      26.2.9.0
  documented   every family is available from a version at or below yours (highest minimum: 24.4.24, paysplits)
  Manul target 25.x or later (Manul's own target, not an Open Dental rule): met

Families
  family         can read  rows
  appointments   yes       51
  procedurelogs  yes       200
  claims         yes       15
  claimprocs     yes       140
  claimpayments  yes       4
  payments       yes       10
  paysplits      yes       12
  Rows are counted with one-row probes, not by reading every page. The count is exact unless rows are added or deleted during the run.

First load and reconcile of the families above (remote mode, 466 ms per request, measured in this run)
  throttle and page size                load requests  load time  reconcile requests  reconcile time
  5 s, 100-row pages (ReadAll only)     52             4.3 min    45                  3.8 min
  1 s, 100-row pages (any paid tier)    52             52 s       45                  45 s
  500 ms, 100-row pages (Enterprise)    52             26 s       45                  23 s
  500 ms, 1,000-row pages (Enterprise)  49             25 s       42                  21 s            <- your key
  Each load starts with 4 identity reads and 1 clock read per family, each reconcile with the 4
  identity reads. Confirming deleted rows costs more, see the notes. A request costs the larger of
  the throttle and its real time.

Sync notes for this practice
  - claimprocs (140 rows) and paysplits (12 rows) have no change filter. A sync cannot ask what
    changed, so it reads the whole list each time: about 4 requests, 2 s per pass at this key's
    pace. [D-14, E-25]
  - Payments can be filtered only by DateEntry, a date with no time. A filtered read shows new
    payments. An edit to an older payment does not show in it, and only a comparison with a full
    read finds it. [D-12, E-26]
  - A deleted claim, claim payment or pay split leaves no row and no timestamp behind, so no filter
    shows it. It is noticed only when a row you stored is missing from a full read. Procedure logs
    are the exception: a deleted procedure stays in the list with status D. [E-30, D-19]
  - Do not call a row deleted because one read missed it. Ask for it by id (for example GET
    /claims/{id}), and only a 404 means it is gone. Payments and pay splits have no single-row GET,
    so confirming them takes a second full read: about 4 requests, 2 s. [D-20, E-37, E-38, E-39]
  - Open Dental does not reject a filter it does not support. It ignores the parameter and returns
    every row, so a misspelled or unsupported filter looks like success. On this server, claimprocs
    with SecDateTEdit set to the year 2999 returned rows, so that filter is ignored here. Check each
    returned row's stamp against the filter you sent. [E-24, D-09]
  - Change stamps carry no time zone, and an hour of them can repeat when the clocks go back. Read
    from a couple of hours before your last high-water mark, not exactly at it. [E-32, D-13]

Checked with 68 GET requests in 41 s. This output holds counts only: no patient value was printed or kept.
Want the sync written for you? Manul (unofficial, not affiliated with Open Dental): https://manul.gumroad.com/l/manul
```

## Options

| Option | Meaning |
|---|---|
| `--mode remote\|service\|local` | API mode. Default `remote` (`https://api.opendental.com/api/v1`). |
| `--base-url <url>` | Address of your Local or Service API, for example `http://10.0.0.5:30223/api/v1`. Not allowed in remote mode. |
| `--tier readAll\|standard\|enterprise` | Use this tier instead of the one read from the key's permissions. |
| `--test-database` | Use the public test database and its published keys. |
| `--help`, `--version` | Print usage or the version. |

Exit codes: `0` every family can be read, `2` some family cannot be read, `1` the check could not run (bad key, no answer), `64` bad usage.

## Privacy and safety

- **Read-only.** The only request the program can make is GET. The transport has no method argument, and a test fails if any other HTTP method appears in the source.
- **Keys.** They come from `OD_DEVELOPER_KEY` and `OD_CUSTOMER_KEY` or a hidden prompt. They are never accepted as arguments, so they stay out of shell history and process lists. They are held in memory, sent only in the `Authorization` header to the Open Dental address, and never written to disk, printed or logged. A key object prints as `[redacted]` however it is turned into text.
- **No patient values.** The report is built from counts, status words, versions and the practice title. The checker reads one row per request while counting and drops it immediately.
- **No telemetry, no other network calls.** The one place that opens a connection is `src/od.ts`, and it connects only to the Open Dental address you chose. A test checks that no source file writes a file, starts a process or imports a package.
- **Paced by the documented throttle.** One request at a time, spaced start to start: 5 s for a key with only ReadAll, 1 s with any other permission, 500 ms with Enterprise, none for Local and Service. A 429 is retried after its `Retry-After`.

The tests that back these statements are `test/unit/guarantees.test.ts`, `test/unit/process.test.ts` (the real binary against a real local HTTP server, checking the methods sent, that nothing was written, and that no key or patient value reached the output) and `test/unit/od.test.ts`. See [SECURITY.md](SECURITY.md).

If you run it against a client's practice, Open Dental's documentation says API developers should have a Business Associate Agreement in place with their clients.

## How to read the numbers

- **Row counts** come from one-row probes at chosen offsets, not from reading every page. A family of 250,000 rows costs about 23 requests instead of 2,500. The count is exact while nobody adds or deletes rows during the run. On the public test database the probe matched a full read on all seven families (`provenance/live/probe-01-count-by-offset.json`). The mid-sized practice of the capacity page takes about 165 requests to count: about 14 minutes on a key throttled to one request per 5 s, about 3 minutes at one per second.
- **The tier** is read from the permission list: only `ApiReadAll` means 5 s, any other permission means 1 s, `ApiEnterprise` means 500 ms and larger pages. That is an inference from Open Dental's throttle documentation. Use `--tier` if it is wrong for your key.
- **Load and reconcile times** are arithmetic, not a run: the number of requests a full read takes (pages of 100 rows, or 1,000 or 10,000 where the documentation allows) times the larger of the throttle and your measured request time. In Local and Service mode the request time is whatever your run measured.
- **Not yet checked on a real practice.** The program has been run against the public test database only. The throttle and page limits come from Open Dental's documentation and have not been exercised on a key of each tier.

[provenance.md](provenance.md) maps every claim in this README and in the output to its source id.

## When you want the sync written for you

The checker tells you what a sync needs. It does not do one. Manul is a paid TypeScript SDK that copies the seven families out of Open Dental through its API into your own database and keeps the copy current: a resumable first load, an incremental sync and a reconcile that finds deletes and edits the change filters miss. It runs in your environment. Manul is unofficial and not affiliated with Open Dental.

https://manul.gumroad.com/l/manul

## License

MIT, copyright sddtc. See [LICENSE](LICENSE).
