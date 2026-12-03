# Stockroom coverage reconciliation (work in progress)

This branch contains read-only Shopify capture, warehouse snapshot, comparison,
and date-selection primitives. It does **not** publish coverage, schedule a job,
or provide evidence that Stockroom can consume. Do not enable sales-driven
purchasing from these outputs.

The intended owner is `tgf-bigquery-sync`. Shopify Admin orders are the
independent source; Coupler tables remain the sales source. A complete result
must compare every order identity and forecast-relevant line field, and verify
source pagination and scope. A zero-order day requires a complete source scan
and empty warehouse snapshot. `MAX(synced_at)` is a freshness signal only.

## Required work before production

* Validate the GraphQL and warehouse schemas and the exact equivalence of app,
  status, location, variant, quantity, physical-line and setting semantics.
  In particular, invalid JSON, duplicate latest records and missing line IDs
  must fail closed.
* Add an atomic result ledger and aggregate authorized view, with no raw order
  identifiers available to Stockroom. Failures must replace/invalidate older
  success, and overlapping attempts must not publish out of order.
* Implement a durable invalidation protocol for Shopify edits/deletions and
  Coupler updates/backfills to previously checked dates. An old success must
  never survive a change to either source. A source update watermark requires
  bounded pagination, overlap, durable advancement and gap recovery; it must
  account for deletions and retention. The warehouse side needs an equivalent
  check against the current rows. Until this is solved, a historical success is
  not trustworthy merely because it was true once.
* Wire the bounded date selector to a persistent retry queue and scheduler;
  verify the historical window, each completed London day and unresolved dates.
  Prevent partial source scans, failed writes and interrupted jobs from
  publishing complete evidence. Add integration tests and Stockroom's reader.

## Live preflight and eventual deployment

The repository has an existing Shopify client and Render cron patterns, but
actual production configuration was not inspected. Before enabling anything,
confirm Shopify app `read_orders` and `read_all_orders`, including access to the
full historical interval; BigQuery job creation and read access to all three
`shopify_data` tables; write access only to the dedicated reconciliation
ledger; dataset location and billing; and an existing runner with sufficient
runtime, API budget and secrets. The Stockroom identity needs query job creation
and read access only to the authorized aggregate coverage and sales views, not
raw Shopify tables. The operator must create and authorize those views, run a
bounded historical seed and compare discrepancies with Shopify, enable the
existing runner's scheduled check, then verify the next London cutoff and retry
of an unresolved day. No daily Render verification dates should be needed.

Exact deployed permissions, scheduler activation and production data were not
verified here. No production resources or records have been changed.
