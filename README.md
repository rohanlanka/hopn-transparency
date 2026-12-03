# Mini N-tier Supply Chain Transparency System

A browser-based prototype for the HOPn internship exercise. It generates a synthetic manufacturing network, audits each input record, builds a provenance-bearing graph, and simulates a sanctions disruption.

## Run locally

Requires Node.js 20+ and a modern browser. There are no package dependencies or environment secrets.

```sh
node serve.mjs
node --test
```

Open http://127.0.0.1:3000. You can also use `npm start` and `npm test`.

## Deploy to Vercel

Push this directory to a GitHub repository. Import that repository into Vercel, using this directory as the project root and **Other** as the framework preset. The checked-in configuration serves `public/` directly. No build, install, environment variables, or database are needed. Alternatively, run `vercel deploy --prod` here with an authenticated Vercel CLI. Verify the production URL from a signed-out browser and keep the deployment active for at least seven days after submission.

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
