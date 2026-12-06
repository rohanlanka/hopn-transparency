# Mini N-tier Supply Chain Transparency System

A browser-based prototype for the HOPn internship exercise. It generates a synthetic manufacturing network, audits each input record, builds a provenance-bearing graph, and simulates a sanctions disruption.

## Run locally

Requires Node.js 24 and a modern browser. There are no package dependencies. The public demo needs no credentials. The workspace uses a local SQLite database by default.

```sh
node serve.mjs
node --test
```

Open http://127.0.0.1:3000. You can also use `npm start` and `npm test`.

Open **Workspace** and sign up with an invented address ending in `@example.test` and a password of at least 12 characters. This creates a separate organisation loaded with synthetic fixtures. On a fresh database, set `HOPN_DEMO_A_PASSWORD` and `HOPN_DEMO_B_PASSWORD` for the seeded administrator accounts `admin-a@example.test` and `admin-b@example.test`. Keep credentials separate and provide them securely to authorised reviewers.

## Deploy to Vercel

Import the repository into Vercel using **Other** and Node.js 24. The configuration serves `public/` and routes workspace API requests to the Node function. Provision a durable Upstash Redis database and set the variables below before deploying. Production fails closed if storage is unavailable. Test the changes on a separate deployment before promoting them to the demo's production domain.

| Environment variable | Purpose |
|---|---|
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Set automatically by the Vercel Upstash integration. Standalone Upstash can use `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` instead. |
| `HOPN_STORAGE_KEY` | Optional Redis state key. Use separate values for preview and production. |
| `HOPN_PUBLIC_URL` | Canonical HTTPS URL used in invitation links. |
| `HOPN_DEMO_A_PASSWORD`, `HOPN_DEMO_B_PASSWORD` | Optional seeded administrator credentials. Set before the first API request to a fresh database. |
| `RESEND_API_KEY`, `HOPN_MAIL_FROM`, `HOPN_TEST_MAILBOX` | Optional invitation delivery to one authorised test mailbox. Configure a verified sender and use a non-personal team test mailbox. With mail disabled or unavailable, the admin receives a copyable, single-use test link. |
| `HOPN_DB_PATH` | Optional local SQLite path. Defaults to `hopn.sqlite` and is ignored by Redis deployments. |

### Input formats

The approved workspace accepts synthetic JSON through its record editor and bounded bulk import. Import an array of 1–200 record objects. Each record supports `kind`, `id`, `source`, and `observedAt` in UTC ISO 8601 format with seconds. The kind-specific references and fields are defined in [the ontology](ARCHITECTURE.md) and [fixture generator](public/model.mjs). For example:

```json
[{"kind":"org","id":"EXAMPLE-SUPPLIER","name":"Example Synthetic Supplier","region":"Copperbelt","source":"Synthetic sample","observedAt":"2026-12-06T10:00:00Z"}]
```

Sign-up and manual imports are for synthetic testing. CSV/Excel mapping, partner REST/webhooks and the EU public connector are in Step 2. Google sign-in is optional and is outside this implementation.

### Tenant-isolation verification

Run `node --test`. The [HTTP integration test](tests/workspace.test.mjs) signs into both seeded organisations, then verifies that Tenant A cannot read, edit, import into, query, or run a scenario against Tenant B. It attempts to reuse a Tenant B record ID under Tenant A, and finally checks that Tenant B's records and scenarios remain intact. A second test verifies invitation redemption, role checks, quarantine review, audit entries, and storage persistence across restart.

### Workspace limits

The demo stores a bounded versioned document in SQLite or Redis. Updates use compare-and-swap to avoid lost writes. For larger workloads, split data by tenant into indexed tables and move off request-time graph rebuilding. The prototype retains the most recent 500 audit entries and 40 scenarios per organisation. An Admin can approve a threshold-based quarantine. Underlying integrity problems must be repaired first. Any record edits clear its previous decision and rerun checks. No simulated record or scenario triggers external action.

## Demonstration

1. Select **Juniper Cobalt Smelting** in Tier 4. Open its graph evidence to see the primary supply link and an older cross-supply link.
2. In **Data quality**, inspect the issues. Filter by each route or select **All records** to audit all 249 rows.
3. Emit the **Register match** event with Juniper selected. The trace returns two products, seven intermediate lots, and two customers. The cross-supply link has trust 80 and remains visible in the evidence.
4. Emit the **Unverified report**. A human-review alert appears, with candidate exposure for inspection. Network impact highlighting is cleared, and no operational action occurs.
5. Ask the default Copperbelt question and open the graph evidence. Try Atacama to see a single linked product.

## Assumptions

- The 32 tiered suppliers, focal company, customers, shipments, and sanctions signals are fictional. The fixed quality snapshot is 3 December 2026 at 12:00 UTC. Event timestamps use the browser clock.
- Both Pass and Pass with flag routes are accepted. A quarantined certificate removes certification evidence and does not erase otherwise valid physical lineage.
- Each manifest describes a specific shipment lot feeding one output lot or finished product. Potential exposure follows these links, with no business decision or enforcement action.
- The stream is a browser-local asynchronous simulation. It resets on reload, and the query uses a deterministic region parser.

## Design and improvements

See [architecture and ontology](ARCHITECTURE.md). Given more time, add supplier identifiers and identity adjudication, bitemporal evidence and durable event replay, persistent reviewer decisions, proportional lot allocation, and event/trust calibration against supplier records.

## AI use

OpenAI Codex drafted the data generator, quality gate, graph and UI, tests, and accompanying documentation. The architecture note explains the rules and limitations for review.
