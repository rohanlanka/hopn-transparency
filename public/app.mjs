try {
const { makeDataset, qualityGate, buildGraph, evaluateEvent, answerQuestion } = await import('./model.mjs');

const $ = id => document.getElementById(id);
function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  if (className) node.className = className;
  return node;
}
const audit = qualityGate(makeDataset());
const graph = buildGraph(audit);
const companies = [...graph.nodes.values()].filter(r => r.kind === 'org' && r.id !== 'HUB');
const label = id => graph.nodes.get(id)?.name ?? id;
const routes = ['Pass', 'Pass with flag', 'Quarantine', 'Reject'];
const links = graph.edges.filter(edge => edge.type === 'supplies');
const supplyByCompany = new Map();
for (const edge of links) {
  for (const id of [edge.from, edge.to]) {
    if (!supplyByCompany.has(id)) supplyByCompany.set(id, []);
    supplyByCompany.get(id).push(edge);
  }
}
for (const [count, name] of [[companies.length, 'Accepted suppliers'], [graph.edges.length, 'Graph edges'], [audit.length, 'Records evaluated'], [audit.filter(r => r.route !== 'Pass').length, 'Records with issues']]) {
  const tile = element('div', null, 'metric');
  tile.append(element('strong', count), element('span', name));
  $('metrics').append(tile);
}

const network = $('graph');
const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
svg.setAttribute('aria-hidden', 'true');
network.append(svg);
const buttons = new Map();
let active;
let highlighted = new Set();
function evidenceTable(edges) {
  const details = element('details');
  details.append(element('summary', `Graph evidence (${edges.length} edges)`));
  const wrap = element('div', null, 'scroll table-box');
  const table = element('table');
  const header = table.createTHead().insertRow();
  for (const name of ['From', 'Relation', 'To', 'Record', 'Source', 'Observed UTC', 'Trust']) header.append(element('th', name));
  const body = table.createTBody();
  for (const edge of edges) {
    const row = body.insertRow();
    for (const value of [edge.from, edge.type, edge.to, edge.recordId, edge.source, edge.timestamp, edge.trust]) row.append(element('td', value));
  }
  wrap.append(table);
  details.append(wrap);
  return details;
}
function selectCompany(org) {
  buttons.get(active)?.setAttribute('aria-pressed', 'false');
  active = org.id;
  buttons.get(active).setAttribute('aria-pressed', 'true');
  const related = supplyByCompany.get(org.id) ?? [];
  $('selection').replaceChildren(
    element('strong', `${org.name} · ${org.region} · ${org.id === 'HUB' ? 'Focal company' : 'Tier ' + graph.tiers.get(org.id)}`),
    element('p', related.map(edge => `${label(edge.from)} → ${label(edge.to)}`).join(' • ')),
    evidenceTable(related)
  );
}
for (let tier = 4; tier >= 0; tier--) {
  const column = element('div', null, 'tier');
  column.append(element('strong', tier ? `Tier ${tier}` : 'Focal company'));
  const members = tier ? companies.filter(org => graph.tiers.get(org.id) === tier) : [graph.nodes.get('HUB')];
  for (const org of members) {
    const button = element('button', org.name, tier ? 'node' : 'node hub');
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => selectCompany(org));
    buttons.set(org.id, button);
    column.append(button);
    if (tier === 4) $('supplier').add(new Option(org.name, org.id));
  }
  network.append(column);
}
function drawLinks() {
  const box = network.getBoundingClientRect();
  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
  for (const edge of links) {
    if (!buttons.has(edge.from) || !buttons.has(edge.to)) continue;
    const from = buttons.get(edge.from).getBoundingClientRect();
    const to = buttons.get(edge.to).getBoundingClientRect();
    const x1 = from.right - box.left, y1 = from.top + from.height / 2 - box.top;
    const x2 = to.left - box.left, y2 = to.top + to.height / 2 - box.top;
    const middle = (x1 + x2) / 2;
    const path = document.createElementNS(svg.namespaceURI, 'path');
    const affected = highlighted.has(edge.recordId);
    path.setAttribute('d', `M${x1} ${y1} C${middle} ${y1} ${middle} ${y2} ${x2} ${y2}`);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', affected ? '#a64215' : edge.trust < 100 ? '#84640b' : '#9ebac2');
    path.setAttribute('stroke-width', affected ? '2.5' : '1.4');
    if (edge.trust < 100) path.setAttribute('stroke-dasharray', '4 3');
    svg.append(path);
  }
}
new ResizeObserver(drawLinks).observe(network);

for (const route of ['With issues', ...routes, 'All records']) $('route').add(new Option(route, route));
function renderAudit() {
  const filter = $('route').value;
  const rows = audit.filter(r => filter === 'All records' || (filter === 'With issues' ? r.route !== 'Pass' : r.route === filter));
  $('records').replaceChildren();
  for (const { record, score, route, reasons } of rows) {
    const row = $('records').insertRow();
    for (const value of [record.id + (record.name ? ' · ' + record.name : ''), record.kind, score, route, reasons.join(', ') || '—', `${record.source} · ${record.observedAt}`]) row.append(element('td', value));
    row.cells[3].className = ['pass', 'flag', 'quarantine', 'reject'][routes.indexOf(route)];
  }
  $('record-count').textContent = `${rows.length} of ${audit.length} records shown`;
}
$('route').addEventListener('change', renderAudit);
renderAudit();

function renderImpact(container, impact) {
  const results = element('div', null, 'results');
  for (const [name, values] of [
    ['Organizations', impact.organizations.map(id => `${label(id)} (T${graph.tiers.get(id)})`)],
    ['Products', impact.products.map(node => node.name)],
    ['Lots', impact.lots.map(node => `${node.id} · ${label(node.material)}`)],
    ['Customers', impact.customers.map(node => node.name)]
  ]) {
    const block = element('div', null, 'result');
    block.append(element('strong', `${name} (${values.length})`), element('p', values.join(' • ') || 'None found'));
    results.append(block);
  }
  container.append(results, evidenceTable(impact.evidence));
}

let eventSequence = 0;
$('emit').addEventListener('click', () => {
  const verified = $('signal').value === 'verified';
  const event = {
    id: `EV-${++eventSequence}`, type: 'sanctions-flag', org: $('supplier').value,
    source: verified ? 'Simulated sanctions register' : 'Unverified report',
    trust: verified ? 95 : 35,
    timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
  };
  $('emit').disabled = true;
  $('event-status').textContent = `Receiving ${event.id}…`;
  // An asynchronous single-event delivery simulates a stream in this tab.
  setTimeout(() => {
    const { status, impact } = evaluateEvent(graph, event);
    const review = status === 'Human review required';
    const message = `${event.id} · ${status} · ${event.trust}/100 · ${event.source} · ${event.timestamp}`;
    $('event-status').textContent = review ? `${message}. Candidate exposure is shown for review only. No action taken.` : message;
    $('event-log').prepend(element('li', message));
    $('impact').replaceChildren();
    if (impact) renderImpact($('impact'), impact);
    highlighted = new Set(review ? [] : impact.evidence.filter(edge => edge.type === 'feeds').map(edge => edge.recordId));
    for (const [id, button] of buttons) button.classList.toggle('hit', !review && impact.organizations.includes(id));
    drawLinks();
    $('emit').disabled = false;
  }, 350);
});

$('question-form').addEventListener('submit', event => {
  event.preventDefault();
  const answer = answerQuestion(graph, $('question').value);
  const container = $('answer');
  container.replaceChildren(element('p', answer.error ??
    `${answer.products.length} product(s) with accepted graph evidence for ${answer.region}.`));
  if (!answer.error && answer.products.length) renderImpact(container, answer);
});
$('demo-status').hidden = true;
} catch {
  document.getElementById('demo-status').textContent = 'The demo could not load. Reload this page to try again.';
}
