# Security

## No data leaves your machine

`manul-od-check` talks to one place only: the Open Dental API address you point it at (`https://api.opendental.com/api/v1` in remote mode, or your own Local or Service address). It sends no telemetry, no analytics and no crash reports, and it makes no request to the author or to any third party.

## Keys

- The two Open Dental keys come from the environment (`OD_DEVELOPER_KEY`, `OD_CUSTOMER_KEY`) or a hidden prompt. They are never accepted as command-line arguments, so they stay out of shell history and process lists.
- The keys are held in memory for the run, sent only in the `Authorization` header to the Open Dental address, and never written to disk, printed or logged. Error messages do not include them.

## Read-only

The checker's transport can send `GET` and nothing else. It cannot create, change or delete anything in Open Dental.

## What it prints

Counts, status words, version numbers and the practice title (so you can confirm you have the right practice). It prints no patient value. The rows it reads while counting (one row per request) are dropped as soon as they are counted.

## Reporting a problem

If you find a way the checker can leak a key or a patient value, or send a request other than GET, open an issue on the repository, or email hikitten2026@outlook.com. Please do not include real keys or patient data in a report.
