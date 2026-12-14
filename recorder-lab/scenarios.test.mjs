import assert from 'node:assert/strict';
import test from 'node:test';
import { accounts, configFrom, defaults, factors, pairwise, scenarioQuery, searchAccounts } from './scenarios.mjs';

test('all pairs of factor values are represented in the generated matrix', () => {
  const matrix = pairwise();
  const entries = Object.entries(factors);
  entries.forEach(([a, first], index) => {
    entries.slice(index + 1).forEach(([b, second]) => {
      for (const x of first) for (const y of second) {
        assert.ok(matrix.some(row => row[a] === x && row[b] === y), `${a}=${x}, ${b}=${y}`);
      }
    });
  });
  assert.ok(matrix.length < 50);
  for (const row of matrix) assert.deepEqual(configFrom(scenarioQuery(row)), row);
});

test('invalid scenario options fall back to defaults', () => {
  assert.deepEqual(configFrom(new URLSearchParams('login=other&paging=unknown')), defaults);
});

test('fixture has exact, absent, and ambiguous lookups with unique native IDs', () => {
  assert.equal(accounts.length, 23);
  assert.equal(new Set(accounts.map(account => account.id)).size, 23);
  assert.deepEqual(searchAccounts(' User01 ').map(account => account.id), ['LAB-001']);
  assert.deepEqual(searchAccounts('lab-023').map(account => account.username), ['duplicate']);
  assert.deepEqual(searchAccounts('duplicate').map(account => account.id), ['LAB-022', 'LAB-023']);
  assert.deepEqual(searchAccounts('no-such-user'), []);
});
