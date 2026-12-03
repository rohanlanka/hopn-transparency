# Architecture and ontology

## Data flow

`Synthetic records → quality gate → accepted graph → impact traversal → browser views`

The same JavaScript modules run in the browser and under Node.js tests. A dependency-free, in-memory directed property graph uses adjacency lists, so Vercel serves only static assets and every visitor gets an isolated simulation. The input generator creates 32 tiered suppliers, one focal company and eight customers. The browser builds the graph and evaluates event deliveries locally. There is no shared persistence, external stream, or real sanctions integration.

## Quality decisions

Each row starts at 100. Issues subtract points down to a floor of zero. The strongest issue determines the route, so a valid-looking score cannot override a critical failure.

| Route | Representative checks |
|---|---|
| Pass | All checks pass. |
| Pass with flag | Source observation older than 90 days (−20). |
| Quarantine | Missing field (−30), duplicate (−35), expired certificate (−45), conflicting ID (−65), invalid lineage (−50), or unresolved reference (−40). |
| Reject | Invalid type or value (−60), future observation or shipment (−60), or unknown record type (−100). |

Identifiers are globally unique. Identical repeated rows retain one copy. Conflicting rows with the same ID are all quarantined. For matching normalized company names, a supplier-register row is preferred when available. Name matching may wrongly group distinct legal entities. A fixed-point pass removes accepted rows whose references point to unavailable or wrongly typed entities. Data-quality edge trust describes the emitting record and is not a probability.

## Ontology

Eight node classes and eight directed relations form the graph. A ninth input type, supply manifest, is evidence for two graph relations. Its fields tie the supplier and buyer to a shipment and downstream lot or product.

| Relation | From → to |
|---|---|
| operates | Organization → Facility |
| produces | Facility → Lot |
| hasMaterial | Lot → Material |
| carries | Shipment → Lot |
| hasCertificate | Facility → Certificate |
| supplies | Organization → Organization |
| feeds | Lot → Lot or Product |
| serves | Product → Customer |

Each edge stores the emitting record ID, source, UTC observation timestamp and trust score.

## Three rules

1. **Compute tier from supply links.** The focal company is tier 0. Breadth-first traversal upstream gives each reachable supplier its shortest distance. A visited set bounds traversal even if the input contains cycles.
2. **Propagate through specific lot evidence.** Follow `operates → produces` from the affected organization, then `feeds` until a finished product and `serves` to its customers. The shipment lot must originate at the supplier's facility. An intermediate output lot must belong to the receiving organization. A supply link alone cannot implicate every product sold by the buyer.
3. **Separate signal confidence from dependency evidence.** A well-formed register signal with trust at least 80 produces a highlighted impact analysis. A lower-trust or unverified signal produces a human-review alert and may display candidate exposure. Both branches leave the graph and commercial workflows unchanged. Individual edge scores remain visible, including the stale cross-supply evidence.

The region question identifies accepted organizations in the named region and reuses the same trace. Region is a field on the company, so the answer assumes a single origin region per organization. The system reports potential exposure based on accepted lineage and does not infer inventory shortages, quantities at risk, or demand impact.
