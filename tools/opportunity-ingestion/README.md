# Deterministic catalogue ingestion (Python 3.10+, stdlib)
This is a staging importer, not an outreach bot. No AI, browser automation, account creation, CAPTCHA or paid membership bypass. Source content is read only when robots permit on an explicitly allowlisted HTTPS origin; errors and restricted pages stop collection. One request at a time, crawl delay respected, redirects limited to registered origins, 2 MB response cap and 12-second timeout.

## Storage contract
- Public static JSON is schemaVersion 2: IDs, bilingual names/terms, country, status and dates, **no URLs or contacts**. Private registry and all outputs must be stored outside this public clone. Never commit them here.
- Registry schema: `sources[]` each with stable id, adapter, exact url, allowed origins, curated marker alternatives, optional record (public fields only), explicit public institutional contact allowlist, optional contact pages, discovery pages, closure pattern and review days. `public_index` uses a regex for native listing paths and notes its access/membership restriction. Unsupported sources use an explicit unimplemented/covered status; do not masquerade as checked.
- Coverage: curated direct source adapters and public indices; new source discovery = candidate links from same approved origin or public XML sitemap/RSS with matching path. Candidate links are private research leads, not published offers. This is not whole-internet discovery and not a claim that all directory sources support extraction.
- Source status separates observed pages, blocked/failed robots, access errors, and verified unchanged programme terms. First check or changed content requires a browser/official evidence review by the editor. Positive markers alone do not authorize publication; a previously reviewed full visible-text hash and markers must still match. Explicit operator closure/expiry is terminal; missing/blocked/404/unknown or changed content is review, not a fake closure. Existing expiry dates are retained. Archive retains all previously published IDs and total count. Native-index candidates may need membership; only independent official host public contact with confirmed business provenance enters handoff; not private individuals or scraped account details.
- Handoff dedup groups the same domain+contact; verify prior Gmail/CRM/WhatsApp/other brand accounts and draft recipient-specific registration invitation before separate authorized send. No messages are sent by this tool.

## Local example
```sh
python -m unittest discover -s tools/opportunity-ingestion -p 'test_*.py'
python tools/opportunity-ingestion/ingest.py --registry /private/registry.json \
  --catalog opportunities/catalog.json --private-out /private/run --discover
```
Review `sourceStatus.json`, `discovery.json`, `handoff.json`, `public.json`, `privateLinks.json`, and `state.json` in private run output. Verify exact source terms, notes and proposed public fields. To approve one reviewed version, run with `--approve stable-id=observedSha256` (repeat per approved ID); this accepts only the exact observed full-text hash after a new fetch and matching marker groups. Do not use approvals in unattended execution.

## Scheduling & publishing
Run on authorized persistent host cron or equivalent with private filesystem and restricted egress. This script stages results, never touches production or pushes data. Do not use GitHub Actions quota. The Clubika auth-link worker requires synchronized private LINKS_JSON map (stableId → {sourceUrl, sourceKind, directContact}) and public schemaVersion 2 catalog; use its approved deploy mechanism. Compare staged output and live state, verify public URL/contact leakage tests, then publish metadata and server-only link map together with rollback. Do not deploy a scheduled publisher until storage and permissions are configured. No Cloudflare Worker cron is installed by this branch. A Python runtime/private state adapter must be explicitly provisioned for actual scheduling.
