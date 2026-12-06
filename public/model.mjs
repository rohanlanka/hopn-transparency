export const DAY = 86400000;
export const AS_OF = '2026-12-03T12:00:00Z';
const observedAt = '2026-12-01T10:00:00Z';
export const accepted = result => ['Pass', 'Pass with flag'].includes(result.route);

export function makeDataset() {
  const rows = [];
  const add = (kind, id, fields, source = 'Synthetic ERP') =>
    rows.push({ kind, id, source, observedAt, ...fields });
  add('org', 'HUB', { name: 'Aster Mobility', region: 'Germany' });
  const groups = [
    ['Pack Systems', 'Drive Modules', 'Grid Assembly', 'Mobility Systems', 'Power Units', 'Bus Assemblies', 'Energy Systems', 'Industrial Drives'],
    ['Cell Works', 'Cell Systems', 'Anode Works', 'Separator Works', 'Electrolytes', 'Battery Controls', 'Cell Components', 'Power Cells'],
    ['Cathode Works', 'Carbon Processing', 'Salt Refining', 'Foil Works', 'Polymer Works', 'Copper Refining', 'Nickel Processing', 'Mineral Processing'],
    ['Cobalt Smelting', 'Lithium Mining', 'Graphite Mining', 'Copper Mining', 'Nickel Smelting', 'Bauxite Mining', 'Manganese Mining', 'Silica Mining']
  ];
  const prefixes = ['Juniper', 'Linden', 'Orion', 'Sable', 'Cedar', 'Summit', 'Nova', 'Atlas'];
  const materials = ['Cobalt', 'Lithium', 'Graphite', 'Copper', 'Nickel', 'Aluminium', 'Manganese', 'Silica'];
  const products = ['Urban EV pack', 'Long-range EV pack', 'Grid storage module', 'Delivery van pack', 'Tram power unit', 'Electric bus pack', 'Backup battery', 'Industrial drive pack'];
  const regions = ['Copperbelt', 'Atacama', 'Ontario', 'Andes', 'Sulawesi', 'Queensland', 'Gabon', 'Bavaria'];
  for (let lane = 0; lane < 8; lane++) {
    const n = lane + 1;
    add('customer', `C${n}`, { name: `${prefixes[lane]} Transit Cooperative` }, 'Customer register');
    add('product', `P${n}`, { name: products[lane], customer: `C${n}` }, 'Product catalog');
    for (let tier = 1; tier <= 4; tier++) {
      const org = `T${tier}-${n}`;
      const buyer = tier === 1 ? 'HUB' : `T${tier - 1}-${n}`;
      const material = `M${tier}-${n}`;
      const facility = `F${tier}-${n}`;
      const lot = `L${tier}-${n}`;
      const shipment = `S${tier}-${n}`;
      add('org', org, { name: `${prefixes[lane]} ${groups[tier - 1][lane]}`, region: tier === 4 ? regions[lane] : ['Germany', 'Poland', 'Finland'][tier - 1] }, 'Supplier register');
      add('facility', facility, { name: `Plant ${tier}-${n}`, org }, 'Supplier register');
      add('material', material, { name: [`${materials[lane]} module`, `${materials[lane]} cell`, `${materials[lane]} concentrate`, materials[lane]][tier - 1] }, 'Product catalog');
      add('lot', lot, { material, facility, quantity: 120 + lane }, 'Manufacturing ledger');
      add('shipment', shipment, { lot, from: org, to: buyer, shippedAt: '2026-11-29T10:00:00Z' }, 'Transport ledger');
      add('supply', `R${tier}-${n}`, { from: org, to: buyer, shipment, output: tier === 1 ? `P${n}` : `L${tier - 1}-${n}` }, 'Traceability manifest');
      add('certificate', `CERT${tier}-${n}`, { facility, expiresAt: tier === 4 && lane === 0 ? '2026-11-20T00:00:00Z' : '2027-10-01T00:00:00Z' }, 'Certificate register');
    }
  }
  add('shipment', 'S4-9', { lot: 'L4-1', from: 'T4-1', to: 'T3-2', shippedAt: '2026-11-30T10:00:00Z' }, 'Transport ledger');
  add('supply', 'R4-9', { from: 'T4-1', to: 'T3-2', shipment: 'S4-9', output: 'L3-2', observedAt: '2026-07-01T00:00:00Z' }, 'Traceability manifest');
  add('org', 'BAD-ORG', { name: 'Incomplete supplier' });
  add('org', 'DUP-ORG', { name: '  JUNIPER cobalt smelting ', region: 'Copperbelt' });
  add('lot', 'BAD-LOT', { facility: 'F4-1', material: 'M4-1', quantity: -3 });
  for (const to of ['T3-1', 'T3-2']) {
    add('shipment', 'CONFLICT-1', { lot: 'L4-1', from: 'T4-1', to, shippedAt: '2026-11-30T10:00:00Z' });
  }
  add('certificate', 'BAD-CERT', { facility: 'F-UNKNOWN', expiresAt: '2027-01-01T00:00:00Z' });
  return rows;
}

const schema = {
  org: { name: 'text', region: 'text' },
  facility: { name: 'text', org: 'org' },
  material: { name: 'text' },
  lot: { material: 'material', facility: 'facility', quantity: 'positive' },
  shipment: { lot: 'lot', from: 'org', to: 'org', shippedAt: 'date' },
  supply: { from: 'org', to: 'org', shipment: 'shipment', output: 'lot|product' },
  certificate: { facility: 'facility', expiresAt: 'date' },
  product: { name: 'text', customer: 'customer' },
  customer: { name: 'text' }
};
const normalize = name => name.trim().replace(/\s+/g, ' ').toLowerCase();
const routes = ['Pass', 'Pass with flag', 'Quarantine', 'Reject'];
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().replace('.000Z', 'Z') === value;

export function qualityGate(rows, asOf = AS_OF, routeRecord) {
  const ids = new Map();
  const names = new Map();
  const results = rows.map(record => ({ record, score: 100, route: 'Pass', reasons: [] }));
  const issue = (result, code, penalty, severity) => {
    result.reasons.push(code);
    result.score = Math.max(0, result.score - penalty);
    result.route = routes[Math.max(routes.indexOf(result.route), severity)];
  };
  for (const result of results) {
    const r = result.record;
    if (!ids.has(r.id)) ids.set(r.id, []);
    ids.get(r.id).push(result);
    const fields = schema[r.kind];
    if (!fields) issue(result, 'UNKNOWN_TYPE', 100, 3);
    for (const [field, type] of Object.entries({ id: 'text', source: 'text', observedAt: 'date', ...fields })) {
      const value = r[field];
      if (value == null || value === '' || (typeof value === 'string' && !value.trim())) {
        issue(result, `MISSING:${field}`, 30, 2);
      } else if (type === 'date' ? !date(value) : type === 'positive' ? !Number.isFinite(value) || value <= 0 : typeof value !== 'string') {
        issue(result, `INVALID:${field}`, 60, 3);
      }
    }
    if (date(r.observedAt)) {
      const age = Date.parse(asOf) - Date.parse(r.observedAt);
      if (age < 0) issue(result, 'FUTURE_OBSERVATION', 60, 3);
      else if (age > 90 * DAY) issue(result, 'STALE_OBSERVATION', 20, 1);
    }
    if (r.kind === 'certificate' && date(r.expiresAt) && r.expiresAt <= asOf) issue(result, 'EXPIRED_CERTIFICATE', 45, 2);
    if (r.kind === 'shipment' && date(r.shippedAt) && r.shippedAt > asOf) issue(result, 'FUTURE_SHIPMENT', 60, 3);
    if (r.kind === 'org' && typeof r.name === 'string' && r.name.trim()) {
      const name = normalize(r.name);
      if (!names.has(name)) names.set(name, []);
      names.get(name).push(result);
    }
  }
  for (const group of ids.values()) {
    if (group.length < 2) continue;
    const fingerprints = group.map(({ record }) => JSON.stringify(Object.entries(record).sort(([a], [b]) => a.localeCompare(b))));
    const conflict = new Set(fingerprints).size > 1;
    for (const result of conflict ? group : group.slice(1)) {
      issue(result, conflict ? 'CONFLICTING_ID' : 'DUPLICATE_ID', conflict ? 65 : 35, 2);
    }
  }
  for (const group of names.values()) {
    // The supplier register is the preferred identity source for this fixture.
    const canonical = group.find(({ record }) => record.source === 'Supplier register');
    if (group.length > 1) {
      for (const result of group.filter(entry => entry !== canonical)) issue(result, 'DUPLICATE_COMPANY_NAME', 35, 2);
    }
  }
  const usable = id => ids.get(id)?.find(accepted)?.record;
  for (const result of results.filter(accepted)) {
    const r = result.record;
    if (r.kind === 'shipment') {
      const producer = usable(usable(r.lot)?.facility)?.org;
      if (r.from === r.to || (producer && producer !== r.from)) issue(result, 'SHIPMENT_PARTY_MISMATCH', 50, 2);
    }
    if (r.kind === 'supply') {
      const shipment = usable(r.shipment);
      const output = usable(r.output);
      const producer = usable(output?.facility)?.org;
      if (r.from === r.to || (shipment && (shipment.from !== r.from || shipment.to !== r.to || shipment.lot === r.output)) ||
          (producer && producer !== r.to) || (output && (output.kind === 'product') !== (r.to === 'HUB'))) {
        issue(result, 'SUPPLY_LINEAGE_MISMATCH', 50, 2);
      }
    }
  }
  if (routeRecord) {
    results.forEach((result, index) => {
      const route = routeRecord(result, index);
      if (route !== result.route) {
        result.reasons.push('WORKSPACE_ROUTING');
        result.route = route;
      }
    });
  }
  let changed;
  do {
    changed = false;
    for (const result of results.filter(accepted)) {
      const r = result.record;
      for (const [field, type] of Object.entries(schema[r.kind])) {
        if (['text', 'date', 'positive'].includes(type)) continue;
        if (!type.split('|').includes(usable(r[field])?.kind)) {
          issue(result, `UNRESOLVED_REFERENCE:${field}`, 40, 2);
          changed = true;
        }
      }
    }
  } while (changed);
  return results;
}

export function buildGraph(results) {
  const nodes = new Map();
  const edges = [];
  const outgoing = new Map();
  const incoming = new Map();
  for (const { record, score, route } of results.filter(accepted)) {
    nodes.set(record.id, { ...record, score, route });
  }
  for (const r of nodes.values()) {
    const edge = (from, type, to) => {
      const item = { from, type, to, recordId: r.id, source: r.source, timestamp: r.observedAt, trust: r.score };
      edges.push(item);
      if (!outgoing.has(from)) outgoing.set(from, []);
      if (!incoming.has(to)) incoming.set(to, []);
      outgoing.get(from).push(item);
      incoming.get(to).push(item);
    };
    if (r.kind === 'facility') edge(r.org, 'operates', r.id);
    if (r.kind === 'lot') {
      edge(r.facility, 'produces', r.id);
      edge(r.id, 'hasMaterial', r.material);
    }
    if (r.kind === 'shipment') edge(r.id, 'carries', r.lot);
    if (r.kind === 'certificate') edge(r.facility, 'hasCertificate', r.id);
    if (r.kind === 'product') edge(r.id, 'serves', r.customer);
    if (r.kind === 'supply') {
      edge(r.from, 'supplies', r.to);
      edge(nodes.get(r.shipment).lot, 'feeds', r.output);
    }
  }
  const tiers = new Map([['HUB', 0]]);
  const queue = ['HUB'];
  for (const buyer of queue) {
    for (const e of incoming.get(buyer) ?? []) {
      if (e.type !== 'supplies' || tiers.has(e.from)) continue;
      tiers.set(e.from, tiers.get(buyer) + 1);
      queue.push(e.from);
    }
  }
  return { nodes, edges, outgoing, tiers };
}

export function trace(graph, orgIds) {
  const queue = [...new Set(orgIds)];
  const seen = new Set(queue);
  const evidence = [];
  const traceTypes = ['operates', 'produces', 'feeds', 'serves'];
  for (const id of queue) {
    for (const e of graph.outgoing.get(id) ?? []) {
      if (!traceTypes.includes(e.type)) continue;
      evidence.push(e);
      if (seen.has(e.to)) continue;
      seen.add(e.to);
      queue.push(e.to);
    }
  }
  const byType = kind => queue.map(id => graph.nodes.get(id)).filter(node => node?.kind === kind);
  const lots = byType('lot');
  const organizations = [...new Set([...orgIds, ...lots.map(lot => graph.nodes.get(lot.facility).org), ...(byType('product').length ? ['HUB'] : [])])];
  return { organizations, lots, products: byType('product'), customers: byType('customer'), evidence };
}

export function evaluateEvent(graph, event) {
  const valid = event.type === 'sanctions-flag' && graph.nodes.get(event.org)?.kind === 'org' &&
    date(event.timestamp) && Number.isFinite(event.trust) && event.trust >= 0 && event.trust <= 100;
  const status = valid && event.source === 'Simulated sanctions register' && event.trust >= 80 ?
    'Impact traced' : 'Human review required';
  return { status, event, impact: valid ? trace(graph, [event.org]) : null };
}

export function answerQuestion(graph, question) {
  const match = /\bregion\s+(.+?)\s*[?!.]*$/i.exec(question.trim());
  if (!match) return { error: 'Try “Which of our products depend on materials from region Copperbelt?”' };
  const region = normalize(match[1]);
  const organizations = [...graph.nodes.values()].filter(r => r.kind === 'org' && normalize(r.region) === region);
  return { region: match[1], ...trace(graph, organizations.map(r => r.id)) };
}
