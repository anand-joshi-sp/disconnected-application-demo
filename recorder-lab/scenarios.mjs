export const factors = {
  login: ['single', 'split', 'reuse-id'],
  gate: ['none', 'department'],
  delay: ['instant', 'delayed'],
  grid: ['table', 'aria'],
  paging: ['next', 'numbered', 'more', 'virtual', 'none'],
  detail: ['inline', 'page', 'iframe', 'shadow'],
  outcome: ['normal', 'empty', 'error'],
};

const keys = Object.keys(factors);
export const defaults = Object.fromEntries(keys.map(key => [key, factors[key][0]]));
export const presets = [
  ['Baseline: native table, Next, inline detail', {}],
  ['Two-page login: same input ID and name', { login: 'reuse-id' }],
  ['Two-page login: different selectors', { login: 'split' }],
  ['Replay compatibility: required department dropdown', { gate: 'department' }],
  ['Delayed ARIA table and numbered pages', { delay: 'delayed', grid: 'aria', paging: 'numbered', detail: 'page' }],
  ['Load more and iframe detail', { paging: 'more', detail: 'iframe' }],
  ['Virtual scroll and open shadow detail', { paging: 'virtual', detail: 'shadow' }],
  ['Empty directory', { outcome: 'empty' }],
  ['Directory error', { outcome: 'error' }],
];

export function configFrom(query) {
  return Object.fromEntries(keys.map(key => {
    const value = query.get(key);
    return [key, factors[key].includes(value) ? value : defaults[key]];
  }));
}

export function scenarioQuery(scenario) {
  const query = new URLSearchParams({ run: '1' });
  for (const key of keys) query.set(key, scenario[key] ?? defaults[key]);
  return query;
}

function pairs(scenario) {
  return keys.flatMap((first, i) => keys.slice(i + 1).map(second =>
    `${first}:${scenario[first]}|${second}:${scenario[second]}`
  ));
}

export function pairwise() {
  const variants = keys.reduce((all, key) =>
    all.flatMap(row => factors[key].map(value => ({ ...row, [key]: value }))), [{}]);
  const candidates = variants.map(scenario => ({ scenario, coverage: pairs(scenario) }));
  const uncovered = new Set(candidates.flatMap(candidate => candidate.coverage));
  const result = [];
  while (uncovered.size) {
    let best;
    let score = 0;
    for (const candidate of candidates) {
      const count = candidate.coverage.filter(pair => uncovered.has(pair)).length;
      if (count > score) {
        best = candidate;
        score = count;
      }
    }
    result.push(best.scenario);
    best.coverage.forEach(pair => uncovered.delete(pair));
  }
  return result;
}

export const accounts = Array.from({ length: 23 }, (_, index) => {
  const number = index + 1;
  const id = `LAB-${String(number).padStart(3, '0')}`;
  return {
    id,
    username: number >= 22 ? 'duplicate' : `user${String(number).padStart(2, '0')}`,
    name: ['Avery', 'Blake', 'Casey', 'Drew'][index % 4] + ` Example ${number}`,
    email: `${id.toLowerCase()}@example.test`,
    status: number % 5 === 0 ? 'Inactive' : 'Active',
  };
});

export function searchAccounts(text, field = 'identity') {
  const term = text.trim().toLowerCase();
  return accounts.filter(account => {
    if (!term) return true;
    if (field === 'name') return account.name.toLowerCase().includes(term);
    return account.id.toLowerCase() === term || account.username === term;
  });
}
