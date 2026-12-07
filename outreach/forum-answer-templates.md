# Forum answer templates

Four short answers for replying to questions that are already asked on Open Dental's API forum. Each is useful with no link. Each cites its facts in HTML comments, as ids that [../provenance.md](../provenance.md) maps to a source. Strip the HTML comments if the forum shows them as text.

Rules for using them:

- Reply only where the question is really about the topic. Trim the answer to what was asked.
- Keep the last line (the disclosure) every time. The line before it, the link, is optional: drop it unless it helps.
- Repository: https://github.com/sddtc/manul-od-check
- Re-run `npx manul-od-check` against the public test database before you quote a number from it.

---

## 1. Throughput and throttle per tier

Use for: "How fast can I pull data?", "Why am I getting 429?", "What is the rate limit?"

Throttling is per customer key, and the interval depends on the permissions the key holds. <!-- S-THROTTLE, E-05 -->

- A key with only ApiReadAll is held to one request per five seconds. <!-- S-THROTTLE, S-TIERS, E-05 -->
- A key with any other permission is held to one request per second. <!-- S-THROTTLE, E-05 -->
- Enterprise lowers the remote interval to 500 ms and raises the page limit to 1,000 rows (10,000 on the Local API and the API Service). It was added in 23.3. <!-- S-TIERS, E-13 -->
- The Local API and the API Service are not throttled. <!-- S-THROTTLE, E-06 -->

The interval includes the request's own run time, so a 600 ms request on the one-second tier still costs a full second, and a request slower than the interval costs its real time. <!-- S-THROTTLE, D-04 -->
Requests for one customer key are processed one after another. If too many queue up you get a 429 with a Retry-After header, and you should wait that long. <!-- S-THROTTLE, S-STATUS -->

Lists return at most 100 rows per request (1,000 on the Local API), so the interval caps the rows per hour. <!-- S-PAGE, E-11, E-13 -->
At 100 rows per request that is about 72,000 rows an hour at five seconds and 360,000 at one second. <!-- D-27 -->
On the public test database I saw 300 to 600 ms per request, so with Enterprise and 100-row pages the cap is about 600,000 rows an hour, and with 1,000-row pages it is about six million. <!-- E-58, E-10, D-27 -->

Optional: a free read-only checker that reads your key's permissions, paces itself by them, and prints the tier it found: https://github.com/sddtc/manul-od-check
Disclosure: I sell a sync SDK for Open Dental data (Manul).

---

## 2. First-load time

Use for: "How long will the initial sync take?", "Our first load is taking hours."

A first load is the number of requests times the interval. Each family takes about rows divided by 100 requests at the standard page size, plus a handful of startup requests. <!-- S-PAGE, D-27, D-30 -->

Worked numbers, assuming about 600 ms per request: <!-- E-58 -->

- 100,000 rows of one family: about 1,060 requests. That is about 88 minutes at five seconds per request, 18 minutes at one second, and about one minute with Enterprise and 1,000-row pages. <!-- S-THROTTLE, S-TIERS, D-27, E-57 -->
- A mid-sized practice (60,000 appointments, 250,000 procedure logs, 40,000 claims, 150,000 claim procedures, 8,000 claim payments, 40,000 payments, 60,000 pay splits) is about 6,400 requests across the seven families. That is about nine hours at five seconds, 1.8 hours at one second, and under seven minutes with Enterprise and 1,000-row pages. <!-- D-27, E-57, S-THROTTLE, S-TIERS -->

No endpoint returns a row count, but you can find one without reading the list. <!-- D-30 -->
Ask for one row at an offset (`Limit=1&Offset=N`). An offset past the end answers 200 with an empty list, so gallop (64, 512, 4,096 and so on) and then halve. That takes about 23 requests for 250,000 rows instead of 2,500 pages. <!-- S-PAGE, E-15, E-16, C-01 -->

Plain offset paging can skip a row if an earlier row is deleted while a long load runs, so compare against a full read afterwards. <!-- E-19, D-08 -->

Optional: a free read-only checker that counts each family this way and prints the load estimate for your own key: https://github.com/sddtc/manul-od-check
Disclosure: I sell a sync SDK for Open Dental data (Manul).

---

## 3. Detecting deleted rows

Use for: "How do I know a row was deleted?", "Our copy keeps rows that were removed in Open Dental."

What a delete looks like depends on the resource:

- A deleted procedure log stays in the list with status D, and its change stamp moves, so a change filter delivers it. <!-- E-30, S-SCHEMA-PROC -->
- A deleted claim, claim payment or pay split leaves no row and no timestamp, so no changed-since filter can show it. <!-- E-30 -->

The reliable way is to compare the ids you stored with a full read of the list. <!-- D-19 -->
Before you treat a missing id as deleted, ask for it directly, for example `GET /claims/{id}`. A 404 means it is gone. A 200 means your read missed it. <!-- D-20, E-37, E-38 -->
Payments and pay splits have no single-row GET (a path id returns the list), so confirm those with a second full read. <!-- E-39, D-20 -->
If the comparison says most of a large store is gone, suspect the key or a short read before you suspect the practice, and stop instead of deleting. <!-- D-20 -->

For appointments, `AppointmentDeleted` events exist (added in 22.4.35), but you set them up with a POST subscription. A `HistAppointment` entry is also written when an appointment is deleted. <!-- S-EVENTS, S-HISTAPPT, D-21 -->

Optional: a free read-only checker that lists which of your families have this problem for your practice: https://github.com/sddtc/manul-od-check
Disclosure: I sell a sync SDK for Open Dental data (Manul).

---

## 4. Catching edits that a change filter misses

Use for: "DateTStamp did not return my edited row", "How do I sync updates reliably?"

Which filter each family has:

- Appointments and procedure logs: `DateTStamp`. Claims and claim payments: `SecDateTEdit`. <!-- D-11, S-APPT-GET, S-CLAIM-GET -->
- Payments: only `DateEntry`, a date. It filters by the day the payment was entered, not by when it changed, so a later edit to an older payment never shows in a filtered read. <!-- D-12, E-26, S-PAY-GET, S-SCHEMA-PAY -->
- Claim procedures and pay splits: no change filter, so the only way is to read the whole list. <!-- D-14, E-25, S-CPROC-GET, S-SPLIT-GET -->

Things that go wrong:

- A parameter the resource does not support is silently ignored and every row comes back, so a misspelled filter looks like success. Check that each returned row's stamp is at or after the value you sent. <!-- E-24, D-09 -->
- Stamps carry no time zone, and an hour of them can repeat when the clocks go back. Start each read a couple of hours before your last high-water mark, and upsert so the repeats do no harm. <!-- E-32, D-13 -->
- In my tests every edit made through the API moved the row's stamp, and a PUT that changed nothing did not. A change made some other way, such as a direct database query, may not. Open Dental's documentation says such queries are blocked, so this should be rare, but a filter cannot show it. <!-- E-28, E-29, S-SCHEMA-STAMP-APPT, S-SCHEMA-BEHAVIOR -->

The catch-all is a periodic full read that compares each row's fields with your copy. It finds the edits and the deletes that no filter shows. <!-- D-19 -->

Optional: a free read-only checker that prints which of these apply to your practice: https://github.com/sddtc/manul-od-check
Disclosure: I sell a sync SDK for Open Dental data (Manul).
