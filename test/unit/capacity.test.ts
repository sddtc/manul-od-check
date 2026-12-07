import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimate, formatDuration, scenariosFor, walkRequests } from '../../src/capacity.js';

// The mid-sized practice of manul-e docs/capacity.md (E-57, D-27).
const MID_SIZED = { appointments: 60_000, procedurelogs: 250_000, claims: 40_000, claimprocs: 150_000, claimpayments: 8_000, payments: 40_000, paysplits: 60_000 } as const;

test('capacity > a walk costs N / (P - 5) requests plus one that confirms the end', () => {
  assert.equal(walkRequests(0, 100), 1);
  assert.equal(walkRequests(43, 100), 2);
  assert.equal(walkRequests(99, 100), 2);
  assert.equal(walkRequests(100, 100), 3);
  assert.equal(walkRequests(1000, 100), 12);
  assert.equal(walkRequests(1000, 1000), 3);
});

test('capacity > reproduces manul-e docs/capacity.md for its mid-sized practice, tier by tier', () => {
  const [readAll, standard, enterprise100, enterprise1000] = scenariosFor('remote').map((s) => estimate(MID_SIZED, s, 600));
  assert.ok(readAll && standard && enterprise100 && enterprise1000);
  for (const e of [readAll, standard, enterprise100]) {
    assert.equal(e.loadRequests, 6446);
    assert.equal(e.reconcileRequests, 6439);
  }
  assert.equal(formatDuration(readAll.loadSeconds), '9.0 h');
  assert.equal(formatDuration(readAll.reconcileSeconds), '8.9 h');
  assert.equal(formatDuration(standard.loadSeconds), '1.8 h');
  assert.equal(formatDuration(standard.reconcileSeconds), '1.8 h');
  assert.equal(formatDuration(enterprise100.loadSeconds), '64.5 min');
  assert.equal(formatDuration(enterprise100.reconcileSeconds), '64.4 min');
  assert.equal(enterprise1000.loadRequests, 658);
  assert.equal(enterprise1000.reconcileRequests, 651);
  assert.equal(formatDuration(enterprise1000.loadSeconds), '6.6 min');
  assert.equal(formatDuration(enterprise1000.reconcileSeconds), '6.5 min');
});

test('capacity > Local and Service: no throttle, so the cost is the request time (100 ms) times the requests', () => {
  const [pages100] = scenariosFor('local').map((s) => estimate(MID_SIZED, s, 100));
  assert.ok(pages100);
  assert.equal(pages100.loadRequests, 6446);
  assert.equal(pages100.reconcileRequests, 6439);
  assert.equal(formatDuration(pages100.loadSeconds), '10.7 min');
  assert.equal(formatDuration(pages100.reconcileSeconds), '10.7 min');
});

test('capacity > a request that takes longer than the throttle costs its own time, not the throttle', () => {
  const [, standard] = scenariosFor('remote');
  assert.ok(standard);
  const slow = estimate({ claims: 10 }, standard, 2500);
  assert.equal(slow.loadSeconds, slow.loadRequests * 2.5);
});

test('capacity > an empty practice still pays the startup requests of each family it can read', () => {
  const [readAll] = scenariosFor('remote');
  assert.ok(readAll);
  const e = estimate({ appointments: 0, claims: 0 }, readAll, 300);
  assert.equal(e.loadRequests, 2 * (1 + 5));
  assert.equal(e.reconcileRequests, 2 * (1 + 4));
});
