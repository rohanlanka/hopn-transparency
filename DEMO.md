# Four-minute screen recording outline

| Time | Show | Explain |
|---|---|---|
| 0:00–0:35 | Open the production URL in a signed-out browser. Show the top metrics and the four supplier columns. | The fixture contains 32 tiered suppliers and 249 auditable records. The browser builds the graph from the accepted records. |
| 0:35–1:10 | Select Juniper Cobalt Smelting and open its graph evidence. | Two supply links connect this supplier to Tier 3. Point out the source, observation timestamp and trust 80 on the older link. |
| 1:10–1:55 | Show Data quality. Switch to Quarantine, Reject, then Pass with flag. | Explain the expired certificate, duplicate company name, conflicting shipment, and negative quantity. The stale observation is accepted with a flag. |
| 1:55–2:46 | Select Register match, emit the event, and expand evidence. Return to the graph to show the highlighted trace. | The trace follows lot-to-lot and lot-to-product manifest evidence. It reaches two products, seven lots, two customers and all four supplier tiers. |
| 2:46–3:20 | Emit the Unverified report, then open the event log. | The signal goes to human review. The candidate exposure remains inspectable and the highlighted impact state clears. |
| 3:20–3:50 | Ask the default Copperbelt question and open the evidence. Replace Copperbelt with Atacama and ask again. | The same graph answers both questions. Copperbelt returns two products and Atacama returns one. |
| 3:50–4:05 | Return to the graph. | The demo uses a browser-local simulated stream and deterministic scoring. A durable event log and identity review are the next improvements. |
