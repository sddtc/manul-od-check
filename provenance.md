# Provenance

Every Open Dental fact in this repository's README, docs and program output traces to an id below. The ids come from `manul-e`, the research project behind Manul (the paid SDK this checker advertises), which records every fact from Open Dental's public sources. A check line that no id here supports is a bug: please open an issue.

## Id schemes

| Prefix | Meaning |
|---|---|
| `S-*` | A documented fact from Open Dental's public website, with URL and a verbatim quote (table below). All quotes were retrieved on 2026-12-06 by manul-e. |
| `D-nn` | A design decision in manul-e (`provenance/decisions.md`), which names the facts it rests on. |
| `E-nn` | An entry in manul-e's evidence table (`docs/evidence.md`), with its class: LIVE (reproduced on Open Dental's public test database), DOC (documented), UNIT (shown only against a fake server), NONE (an assumption). |
| `L-nn` | A manul-e live probe on the public test database (`provenance/live/probe-nn-*.json`, counts and field types only). |
| `C-nn` | This repository's own live evidence, in `provenance/live/`. |

## Sources statement

Open Dental facts in this repository come only from Open Dental's public documentation and its public test database: the ids above or from the live evidence saved in `provenance/live/`. Live requests to the public test database were GET only, with the key Open Dental publishes for it (S-AUTH). No third-party Open Dental client code was read. This repository contains no code that can send anything but GET (`test/unit/guarantees.test.ts`).

## Own live evidence

| Id | File | What it shows |
|---|---|---|
| C-01 | `provenance/live/probe-01-count-by-offset.json`, from `scripts/probe-01-count-by-offset.mjs` | On the public test database, counting a family with one-row offset probes gave exactly the count from reading every page of 100, for all seven families (8 to 12 requests per family against 1 to 3 pages here). The key's permissions gave the tier `enterprise`. `claimprocs` with `SecDateTEdit=2999-01-01 00:00:00` returned a row (filter ignored) and `claims` with the same value returned none (filter honoured). |
| C-02 | `provenance/live/live-test.txt`, from `npm run test:live` | The checker run against the public test database exits 0, reads all seven families, prints counts that lie between two independent full reads taken before and after, ends with the closing line, and prints neither key. |

## Claims, by where they appear

### Output: key, mode, practice, pace

| Claim | Ids | Class |
|---|---|---|
| The key is sent as `Authorization: ODFHIR {developerKey}/{customerKey}` | S-AUTH, E-01 | LIVE (DOC) |
| `GET /securityperms` answers 200 with a permission list for a good key, 400 for a wrong customer key, 401 without a header | E-01, L-01, S-SECPERMS | LIVE |
| The three modes and their addresses: remote `https://api.opendental.com/api/v1`, Local `http://localhost:30222/api/v1`, Service `http://{private ip}:30223/api/v1` | S-MODES, S-URL, E-02, E-03 | DOC, remote LIVE |
| The practice title is the preference `PracticeTitle`, read with `GET /preferences?PrefName=PracticeTitle` | S-PREFS, E-47, D-23, L-02 | LIVE (DOC) |
| A key with only `ApiReadAll` is throttled to one request per 5 s, any other permission relaxes it to 1 s | S-THROTTLE, E-05 | DOC |
| The Enterprise permission (`ApiEnterprise` in the permission list) gives 500 ms in remote mode and larger pages | S-TIERS, E-05, E-13, L-01 | DOC, permission name LIVE |
| The checker reads the tier off the permission list. This is the checker's own inference from the two rows above, not a documented rule, and `--tier` overrides it | S-THROTTLE, S-TIERS, D-03 | inference |
| Requests for one customer key are processed one at a time, the interval includes the request's own run time, so the checker paces start to start | S-THROTTLE, D-04, E-07 | DOC |
| Local and Service modes are not throttled | S-THROTTLE, E-06 | DOC |
| 429 carries `Retry-After` and is retried after that wait; 400, 401, 404 are not retried; a request times out at 60 s on the server | S-STATUS, D-05, E-08 | DOC |

### Output: version

| Claim | Ids | Class |
|---|---|---|
| The version is the preference `ProgramVersion` | E-47, S-PREFS, L-02 | LIVE (DOC) |
| Open Dental answers 400 when the practice's version is too low for a method | S-STATUS | DOC |
| Each family is available from a minimum version: appointments 21.1, procedure logs 21.1, claims 23.3.11, claim procedures 23.2.16, claim payments 23.2.15, payments 23.3.11, pay splits 24.4.24 | D-24, E-50, S-APPT-GET, S-PROC-GET, S-CLAIM-GET, S-CPROC-GET, S-CPAY-GET, S-PAY-GET, S-SPLIT-GET | DOC |
| "Manul targets 25.x or later" is Manul's own target. It is not an Open Dental rule: manul-e's sources do not state a 25.x floor, and the checker says so in its output | D-24 | Manul's target, not a source fact |

### Output: families and counts

| Claim | Ids | Class |
|---|---|---|
| The seven families are read at lowercase plural paths with `Limit` and `Offset` | S-URL, S-PAGE, E-02, E-11 | DOC |
| A key with `ApiReadAll` may read all seven families | S-READALL | DOC |
| `GET /{family}?Limit=1&Offset=N` answers 200 with an empty list past the end of the list, so a family's row count is the first offset with no row | S-PAGE, E-15, C-01 | LIVE |
| Counting by offset is exact on a quiet database, and off by the rows added or deleted during the run | E-16, E-19 | LIVE |
| The checker reads one row per request while counting | S-PAGE, C-01 | LIVE |

### Output: load and reconcile estimate, and docs/capacity.md

| Claim | Ids | Class |
|---|---|---|
| A walk of N rows with pages of P and an overlap of 5 takes about N / (P - 5) requests, plus one that confirms the end | D-08, D-30, E-57, D-27 | UNIT in manul-e (`pagedRequests` equals a real walk) |
| A load costs the walk plus 4 identity requests and 1 clock read, a reconcile the walk plus 4 identity requests | D-27, D-31 (capacity page rules) | UNIT |
| One request costs the larger of the tier's interval and its real time | S-THROTTLE, D-04, D-27 | DOC |
| Page sizes: 100 everywhere, 1,000 for Enterprise remotely and for the Local API, 10,000 for Enterprise in Local and Service mode | S-PAGE, S-TIERS, E-11, E-13 | DOC |
| Service mode without Enterprise is assumed to allow 1,000, as the Local API does | E-14 | NONE |
| A request takes 300 to 600 ms remotely (observed on the public test database); 100 ms in Local and Service mode is an assumption | E-58, L-08 | LIVE (NONE) |
| The mid-sized practice table in docs/capacity.md equals manul-e's published table | D-27, E-57 | `test/unit/capacity.test.ts`, `test/unit/docs.test.ts` |
| A reconcile looks up each unseen stored row by id, one request each; payments and pay splits need a second full read | D-20, E-39 | UNIT (LIVE for the by-id 404) |

### Output: sync notes

| Note | Ids | Class |
|---|---|---|
| Claim procedures and pay splits have no change filter, so a sync reads the whole list | D-14, E-25, S-CPROC-GET, S-SPLIT-GET, L-04 | LIVE (DOC) |
| Payments filter only by `DateEntry`, a date, so edits to old payments do not show in a filtered read | D-12, E-26, S-PAY-GET, S-SCHEMA-PAY | LIVE (DOC) |
| A deleted claim, claim payment or pay split leaves no row and no stamp; a deleted procedure stays with status D | E-30, D-19, S-PROC-DELETE, S-SCHEMA-PROC | LIVE (DOC) |
| Confirm a missing row by `GET /{family}/{id}`: a 404 means gone; payments and pay splits have no single-row GET | D-20, E-37, E-38, E-39 | LIVE |
| An unsupported or misspelled filter parameter is silently ignored and every row comes back; the checker observes this on the practice with one request (claim procedures, `SecDateTEdit=2999-01-01 00:00:00`, `Limit=1`) | E-24, D-09, L-04, C-01 | LIVE |
| Change stamps carry no time zone, and an hour can repeat when the clocks go back | E-32, D-13, S-TYPES | LIVE (NONE): the repeat itself was not observed |
| Plain `Offset` paging skips a row when an earlier row is deleted between two requests, which matters on a long first load | E-19, D-08, S-PAGE | LIVE (UNIT) |

### README and SECURITY.md

| Claim | Ids | Class |
|---|---|---|
| Open Dental publishes keys for a public test database that developers may test against | S-AUTH, S-TESTDB | DOC |
| API developers should have a Business Associate Agreement with their clients | S-BAA | DOC |
| Throttling is per customer key, not per developer key | S-THROTTLE | DOC |
| The checker sends only GET, writes no file, prints no key and no patient value | D-01 (design in manul-e), `test/unit/guarantees.test.ts`, `test/unit/process.test.ts` | UNIT |

### outreach/forum-answer-templates.md

Not shipped in the npm package. Each fact in a template carries its ids in an HTML comment right after it, and `test/unit/docs.test.ts` checks that every such id is defined here. The same page also holds the throttle, page-size and walk-arithmetic claims above, and these:

| Claim | Ids | Class |
|---|---|---|
| Events exist for some deletes (`AppointmentDeleted`, added in 22.4.35) but are set up with a POST subscription; `HistAppointment` records appointment deletes | S-EVENTS, S-HISTAPPT, D-21 | DOC |
| A stamp is maintained by the database on every change made through the API; a change made by direct SQL may leave it alone, and Open Dental's documentation says such queries are blocked | E-28, E-29, S-SCHEMA-STAMP-APPT, S-SCHEMA-BEHAVIOR | LIVE (DOC), NONE |
| A comparison that says most of a large store is gone points at the key or the read, not at the practice | D-20 | UNIT |

## The checker's own choices

These are engineering choices, not Open Dental facts: four attempts per request with a 1 s doubling backoff; a 75 s per-attempt timeout (the server gives up at 60 s, S-STATUS); stopping when a `Retry-After` is longer than two minutes; the probe's gallop of 64, 512, 4,096 ... with a ceiling of 20 million rows; calling a first load "long" past ten minutes; printing the practice title cut to 80 characters with control characters removed.

## Source table (S ids)

URLs and verbatim quotes, as recorded in manul-e's `provenance/sources.md`.

| Id | URL | Quote |
|---|---|---|
| S-AUTH | https://www.opendental.com/site/apisetup.html | "Authorization: ODFHIR {DeveloperKey}/{CustomerKey}" and "Open Dental hosts a test database for developers to test against." |
| S-TESTDB | https://www.opendental.com/site/apisetup.html | "Open Dental hosts a test database for developers to test against." |
| S-URL | https://www.opendental.com/site/apiimplementation.html | "https://api.opendental.com/api/v1" and "Resources in the URL are lowercase plural. Example: /patients" |
| S-MODES | https://www.opendental.com/site/apilocal.html | "Local API: An instance of our API that runs on every workstation as part of opendental.exe." "API Service: An instance of our API that continuously runs on the customer's database server." "Remote: A public facing, cloud-hosted version of our API." |
| S-PAGE | https://www.opendental.com/site/apiimplementation.html | "you will need to use pagination to get chunks of up to 100 items at a time. Use Limit and Offset." "GET /appointments?Offset=400" "This will return appointments 400 through 499." "The local API has an increased limit of 1000 items per request." |
| S-TYPES | https://www.opendental.com/site/apiimplementation.html | "DateTime: String with "yyyy-MM-dd HH:mm:ss" format by default." |
| S-STATUS | https://www.opendental.com/site/apiimplementation.html | "Versioning - The version of the dental office is not high enough to use the specified API method" "429 TooManyRequests: Too many requests are queued for processing. Retry the request after the time specified in the Retry-After response header" "504 Gateway Timeout: The specified API resource did not complete processing within the 60 second time limit" |
| S-THROTTLE | https://www.opendental.com/site/apiimplementation.html | "API developers who only have the ApiReadAll permission have their customers' requests throttled to one request per five seconds. This time includes the execution of the request itself." "Throttling is relaxed to one request per one second if the API user possesses any other API permission" "Throttling is applied on a per CustomerKey basis, not per DeveloperKey." "Requests made using the Local API or the API Service are not throttled at all." |
| S-TIERS | https://www.opendental.com/site/apipermissions.html | "Free - Read All (1 request per 5 seconds throttle)" "$15 - Comm, Documents, InsuranceSimple, Setup, and Queries (1 request per 1 second throttle)" "Added in version 23.3. Increases Limit for Remote mode to 1000 elements, and Local/Service mode to 10,000 elements. Also reduces throttle to 500ms, for Remote mode." |
| S-READALL | https://www.opendental.com/site/apipermissions.html | The ReadAll list: Appointments, ClaimProcs, ClaimPayments, Claims, Payments, PaySplits, ProcedureLogs GET, and Preferences GET |
| S-SECPERMS | https://www.opendental.com/site/apisecurity.html | "Gets all API Permissions for a single dental office. Uses the Customer's API Key specified in the API request header." |
| S-PREFS | https://www.opendental.com/site/apipreferences.html | "GET /preferences?PrefName=RecallDaysPast" and "PrefName is optional. Otherwise you end up with all ~1000 preferences, paginated." |
| S-APPT-GET | https://www.opendental.com/site/apiappointments.html | "Version Added: 21.1" |
| S-PROC-GET | https://www.opendental.com/site/apiprocedurelogs.html | "Version Added: 21.1" |
| S-CLAIM-GET | https://www.opendental.com/site/apiclaims.html | "Version Added: 23.3.11" |
| S-CPROC-GET | https://www.opendental.com/site/apiclaimprocs.html | "PatNum: (Optional after version 23.2.16) FK to patient.PatNum." (no change filter is listed) |
| S-CPAY-GET | https://www.opendental.com/site/apiclaimpayments.html | "Version Added: 23.2.15" |
| S-PAY-GET | https://www.opendental.com/site/apipayments.html | "Version Added: 22.2.32" and "DateEntry: String in "yyyy-MM-dd" format. Gets all payments made on or after a certain date." |
| S-SPLIT-GET | https://www.opendental.com/site/apipaysplits.html | "Version Added: 22.4.16" and "PatNum: (Optional after version 24.4.24) Get all PaySplits for a single patient." |
| S-PROC-DELETE | https://www.opendental.com/site/apiprocedurelogs.html | "Deletes a procedure. Can only delete procedures with a ProcStatus of TP, TPi, or (added in version 23.1.11) C." |
| S-SCHEMA-PROC | https://www.opendental.com/OpenDentalDocumentation26-1.xml | "A procedure can NEVER be deleted. Status can just be changed to "deleted"." |
| S-SCHEMA-PAY | https://www.opendental.com/OpenDentalDocumentation26-1.xml | "The date that this payment was entered. Not user editable." |
| S-EVENTS | https://www.opendental.com/site/apievents.html | "Open Dental and the API Service generate these events by polling the database at the frequency you specify for any rows modified since the subscription's DateTimeStart." "AppointmentDeleted (Added in version 22.4.35)" "Subscribe to UI and/or Database Events with Subscriptions POST." |
| S-HISTAPPT | https://www.opendental.com/site/apihistappointments.html | "A new HistAppointment entry is created anytime an appointment is created, changed, missed, cancelled, or deleted." |
| S-SCHEMA-STAMP-APPT | https://www.opendental.com/OpenDentalDocumentation26-1.xml | "Automatically updated by MySQL every time a row is added or changed. Could be changed due to user editing, custom queries or program updates. Not user editable." |
| S-SCHEMA-BEHAVIOR | https://www.opendental.com/site/apiimplementation.html | "In contrast, direct queries that change the database are strictly forbidden and we use our Database Integrity feature to actively block such queries." |
| S-BAA | https://www.opendental.com/site/apispecification.html | "API developers should have a Business Associate Agreement (BAA) in place with their clients." |

## Decision and evidence ids used

| Id | Summary (manul-e) | Class |
|---|---|---|
| D-01 | The SDK can only issue GET | UNIT, LIVE |
| D-03 | Three modes and a tier; limits per mode and tier; the tier is not detected by the SDK (the permission list cannot tell Free from $15 reliably), which is why the checker labels its own reading an inference | DOC |
| D-04 | One request at a time, paced start to start, because the documented interval includes the request's own run time | DOC (UNIT) |
| D-05 | 429 honours Retry-After; 400, 401, 404, 410 are never retried | DOC (UNIT) |
| D-08 | Overlap paging with anchors, because plain `Offset += Limit` skips a row whenever an earlier row is deleted between two requests | LIVE (UNIT) |
| D-09 | Fail closed on every page, because an unrecognised parameter is silently ignored | UNIT, LIVE |
| D-11 | Appointments, procedure logs, claims and claim payments have a change-stamp filter (`DateTStamp` or `SecDateTEdit`) | LIVE |
| D-12 | Payments are filtered by entry date only; an edit to an old payment is invisible to the filter | LIVE (UNIT) |
| D-13 | Stamps carry no time zone; a two-hour lookback covers a repeated hour at fall-back | UNIT |
| D-14 | Claim procedures and pay splits have no server filter, so sync scans the whole list | LIVE (UNIT) |
| D-19 | Reconcile enumerates without any filter and compares each row | UNIT, LIVE |
| D-20 | A row is reported deleted only after a second look: by id (404 means gone), or a second full read for payments and pay splits | LIVE (UNIT) |
| D-21 | Events, subscriptions and history were considered and not used: subscriptions need POST, cover few families and are driven by the same modified-row polling; `HistAppointments` would reveal appointment deletes only | DOC |
| D-23 | Practice identity from the preferences `PracticeTitle`, `PracticePhone`, `PracticeZip`, `ProgramVersion` | LIVE (NONE) |
| D-24 | Each family has a minimum version; "the requirements' floor of 25.x is above every one of these" | DOC |
| D-27 | Capacity estimates count requests with the walk's exact arithmetic and multiply by the larger of the interval and the latency | UNIT, DOC |
| D-30 | One request for one row confirms the end of every list | UNIT |
| D-31 | The state remembers which practice it came from (the 4 identity requests every load and reconcile start with) | UNIT |
| E-01 | The ODFHIR header is accepted; wrong customer key 400, no header 401, wrong scheme 401 | LIVE (DOC) |
| E-02 | Remote base URL, lowercase plural resources, id in the path, JSON content type | LIVE (DOC) |
| E-03 | Local API on port 30222, API Service on port 30223 | DOC |
| E-05 | Remote throttle 5 s with only ReadAll, 1 s with any other permission, 500 ms with Enterprise | DOC |
| E-06 | Local and Service modes are not throttled | DOC |
| E-07 | Requests for one customer key are processed one at a time | DOC (UNIT) |
| E-08 | 429 carries Retry-After; 504 means a 60 s timeout; 400, 401, 404, 410 are not transient | DOC (UNIT) |
| E-10 | Eight back-to-back requests on the test key all succeed, at 300 to 1100 ms each | LIVE |
| E-11 | Lists take `Limit` and `Offset`; the hard limit is 100 rows without Enterprise | DOC |
| E-13 | Enterprise raises the limit to 1000 remotely and 10,000 in Local and Service mode; Local without Enterprise is 1000 | DOC |
| E-14 | Service mode without Enterprise also allows 1000 | NONE |
| E-15 | An offset past the end answers 200 with an empty list | LIVE |
| E-16 | On a quiet database two walks return the same sequence, and paging at 7 or 10 rows equals one request | LIVE |
| E-19 | Plain offset paging skips rows when an earlier row is deleted between requests | LIVE (UNIT) |
| E-24 | An unrecognised or unsupported parameter is silently ignored and returns every row | LIVE |
| E-25 | Claim procedures and pay splits have no change filter; a stamp parameter is silently ignored | LIVE (DOC) |
| E-26 | Payments filter only by `DateEntry`, a date, so only inserts show | LIVE (DOC) |
| E-28 | A row's stamp is set by the database on every add or change made through the API: every kept-field edit moved it, in all seven families, and a PUT that changed nothing did not | LIVE (DOC) |
| E-29 | A change can leave the stamp alone (a direct-database tool; the documentation says such queries are blocked, so this is rarer than it sounds). No call of the API can produce it | NONE |
| E-30 | A procedure log delete leaves the row with status D; a deleted claim, claim payment or pay split leaves no row and no stamp | LIVE (DOC) |
| E-32 | Stamps carry no time zone; at a daylight-saving fall-back an hour of stamps repeats | LIVE (NONE) |
| E-37 | `GET /{resource}/{id}` returns the same row as the list | LIVE |
| E-38 | An unknown id gives 404 with a string body | LIVE |
| E-39 | Payments and pay splits have no single GET | LIVE |
| E-47 | The preferences `PracticeTitle`, `PracticePhone`, `PracticeZip` and `ProgramVersion` can be read by name; an unknown name gives 400 | LIVE (DOC) |
| E-50 | Each family exists from the version in families.md | DOC |
| E-57 | The capacity request count equals the requests a real walk makes | UNIT |
| E-58 | Request time is 300 to 600 ms remotely; 100 ms in Local and Service mode is an assumption | LIVE (NONE) |
| L-01 | Probe 01: the permission list shape and names (`ApiReadAll`, `ApiEnterprise`, ...), and the 200, 400, 401 answers | LIVE |
| L-02 | Probe 02: `ProgramVersion` and the identity preferences are readable by name; an unknown name gives 400 | LIVE |
| L-04 | Probe 04: an unsupported stamp parameter on claim procedures returned every row | LIVE |
| L-08 | Probe 08: eight back-to-back requests, 300 to 1100 ms each, no 429 | LIVE |
