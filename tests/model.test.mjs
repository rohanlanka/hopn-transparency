import test from 'node:test';
import assert from 'node:assert/strict';
import { AS_OF, makeDataset, qualityGate, buildGraph, trace, evaluateEvent, answerQuestion } from '../public/model.mjs';

const audit = qualityGate(makeDataset());
const graph = buildGraph(audit);

test('all four routes and seeded defects have the expected disposition', () => {
  const expected = {
    HUB: ['Pass', 100], 'R4-9': ['Pass with flag', 80], 'BAD-ORG': ['Quarantine', 70],
    'CERT4-1': ['Quarantine', 55], 'DUP-ORG': ['Quarantine', 65],
    'BAD-LOT': ['Reject', 40], 'CONFLICT-1': ['Quarantine', 35], 'BAD-CERT': ['Quarantine', 60]
  };
  for (const [id, decision] of Object.entries(expected)) {
    const rows = audit.filter(({ record }) => record.id === id);
    assert.equal(rows.length, id === 'CONFLICT-1' ? 2 : 1);
    for (const { route, score } of rows) assert.deepEqual([route, score], decision);
  }
  assert.equal(audit.length, 249);
  assert.equal(graph.nodes.size, 242);
  assert.equal(graph.edges.length, 234);
  assert.equal(graph.tiers.size, 33);
  for (const edge of graph.edges) {
    assert.ok(graph.nodes.has(edge.from) && graph.nodes.has(edge.to));
    const source = graph.nodes.get(edge.recordId);
    assert.deepEqual([edge.source, edge.timestamp, edge.trust], [source.source, source.observedAt, source.score]);
  }
});

test('trace crosses four tiers and follows only linked lots into products and customers', () => {
  const result = trace(graph, ['T4-1']);
  assert.deepEqual(result.products.map(r => r.id), ['P1', 'P2']);
  assert.deepEqual(result.customers.map(r => r.id), ['C1', 'C2']);
  assert.equal(result.lots.length, 7);
  assert.deepEqual(new Set(result.organizations.map(id => graph.tiers.get(id))), new Set([0, 1, 2, 3, 4]));
  assert.ok(result.evidence.some(edge => edge.recordId === 'R4-9' && edge.trust === 80));
  assert.deepEqual(trace(graph, ['T4-2']).products.map(r => r.id), ['P2']);
});

test('low-trust, unverified, or malformed events require review and preserve the graph', () => {
  const event = { type: 'sanctions-flag', org: 'T4-1', timestamp: AS_OF, trust: 95, source: 'Simulated sanctions register' };
  assert.equal(evaluateEvent(graph, event).status, 'Impact traced');
  assert.equal(evaluateEvent(graph, { ...event, trust: 35 }).status, 'Human review required');
  assert.equal(evaluateEvent(graph, { ...event, source: 'Unverified report' }).status, 'Human review required');
  assert.equal(evaluateEvent(graph, { ...event, trust: 101 }).impact, null);
  assert.equal(graph.edges.length, 234);
});

test('region answers are case-insensitive and include evidence', () => {
  const result = answerQuestion(graph, 'Which of our products depend on materials from region COPPERBELT?');
  assert.deepEqual(result.products.map(r => r.id), ['P1', 'P2']);
  assert.ok(result.evidence.length > 0);
  assert.equal(answerQuestion(graph, 'Which products depend on materials from region Nowhere?').products.length, 0);
  assert.ok(answerQuestion(graph, 'How many suppliers?').error);
});

test('quarantining a shipment removes its dependent relationship', () => {
  const rows = makeDataset();
  rows.find(row => row.id === 'S4-9').from = 'T4-2';
  const results = qualityGate(rows);
  assert.equal(results.find(row => row.record.id === 'R4-9').route, 'Quarantine');
  assert.deepEqual(trace(buildGraph(results), ['T4-1']).products.map(row => row.id), ['P1']);
});
