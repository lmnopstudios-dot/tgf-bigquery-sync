# Shopify order-line refresh

The existing order-line collector owns `shopify_data.order_line_items` and its independent `order_line_refresh_state` watermark. Finance and customer refreshes do not maintain lines. The old collector merged lines without removing stale lines and its backfill selected creation dates; this repair selects updated orders, collects every line page and atomically replaces lines for exactly those orders, including orders with zero lines. It fetches custom attributes and discount allocations as well as the existing financial fields. Do not use `/sync-shopify` or run another line-table writer concurrently.

The source scan checks exact order counts, cursors, identities and order update timestamps before promotion. Shopify access must include older orders updated in the window. Staged orders and lines are checked for counts and duplicates; the destination replacement and checkpoint update share one transaction. Failed captures and transactions do not advance the checkpoint. The scan is not an atomic Shopify snapshot, so scheduled runs replay a two-hour overlap. Preview and backfill windows are half-open UTC, at most 31 days and 8 MB of encoded data.

## Preview and backfill

Use `GOOGLE_PROJECT_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON`, `SHOPIFY_SHOP`, `SHOPIFY_CLIENT_ID` and `SHOPIFY_CLIENT_SECRET`. The service account needs BigQuery query, table creation and DML access to `shopify_data`. Deploy the PR revision first. Preview is read-only:

```sh
node shopify/order-line-refresh.js --mode preview --start 2026-11-10T00:00:00Z --end 2026-12-03T00:00:00Z --project gf-full-data
```

The start overlaps the reported 10 November 12:49 UTC last sync. Review source counts and `destination_before` for missing, extra, duplicate and variant-mismatched lines. Comparison covers fetched orders and line/variant identities, not every other attribute.

```sh
node shopify/order-line-refresh.js --mode backfill --start 2026-11-10T00:00:00Z --end 2026-12-03T00:00:00Z --project gf-full-data
node shopify/order-line-refresh.js --mode preview --start 2026-11-10T00:00:00Z --end 2026-12-03T00:00:00Z --project gf-full-data
```

If the size or call limit is reached, split into contiguous smaller windows in chronological order, preview and backfill each. The first successful backfill seeds the checkpoint; subsequent windows must begin at or before it and end at or after it. If an existing checkpoint is outside that range, inspect it and choose a contiguous interval; never reset it blindly. Retry failures without advancing state. A successful backfill followed by a zero-mismatch preview establishes line/variant identity agreement for the fetched orders at that time.

## Render and live acceptance

The blueprint adds `oracle-shopify-order-lines` every two hours at minute 43 UTC. Sync the updated `render.yaml` in Render and assign the existing Shopify and Google credentials. Configure the job after the backfill succeeds. Its exact command is:

```sh
node shopify/order-line-refresh.js --mode scheduled --project gf-full-data --overlap-minutes 120
```

The job requires the existing successful checkpoint. Each run advances by at most one day, with a five-minute indexing delay and two-hour replay. Verify the first and next scheduled Render runs succeed and their reported `successful_watermark` advances. After the next run, preview a recent interval ending no later than that checkpoint; require zero `missing_or_variant_mismatch`, `extra_or_variant_mismatch`, and `duplicate_lines`. Source counts include `variant_lines`. Retry if Shopify changes during capture. Tests do not establish production freshness; the live preview and subsequent scheduled run are required.
