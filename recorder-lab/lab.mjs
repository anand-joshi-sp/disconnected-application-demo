import { accounts, configFrom, defaults, factors, pairwise, presets, scenarioQuery, searchAccounts } from './scenarios.mjs';

const app = document.querySelector('#app');
const query = new URLSearchParams(location.search);
const config = configFrom(query);
const base = scenarioQuery(config);
const sessionKey = `recorder-lab:v1:${base}`;
const delay = config.delay === 'delayed' ? 1000 : 0;
const pageSize = 5;
const rowHeight = 42;
/** Synthetic fixture accounts only — not production credentials. */
const fixtureAccounts = new Map([
  ['lab-admin', 'Fixture-only-42!'],
  ['admin', 'admin123'],
]);

function pendingUserKey() {
  return `${sessionKey}:pending-user`;
}

function isKnownUsername(name) {
  return typeof name === 'string' && fixtureAccounts.has(name);
}

function credentialsValid(username, password) {
  return isKnownUsername(username) && fixtureAccounts.get(username) === password;
}

function url(params = {}, scenario = config) {
  const next = scenarioQuery(scenario);
  for (const [key, value] of Object.entries(params)) next.set(key, value);
  return `?${next}`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function home() {
  const links = (items) => items.map(([name, scenario]) =>
    `<li><a href="${escapeHtml(url({}, scenario))}">${escapeHtml(name)}</a></li>`).join('');
  const variants = pairwise();
  app.innerHTML = `
    <h1>Disconnected application recorder lab</h1>
    <p>Launch a scenario in the managed app, then start the corresponding recording from your ISC test source.
      Keep its URL and use the same scenario for replay.</p>
    <p>Fixture credentials (synthetic only): <code>lab-admin</code> / <code>Fixture-only-42!</code> or
      <code>admin</code> / <code>admin123</code>.</p>
    <section><h2>Targeted scenarios</h2><ul>${links(presets)}</ul></section>
    <section><h2>Compose a scenario</h2><form method="get" class="configuration">
      <input type="hidden" name="run" value="1">
      ${Object.entries(factors).map(([key, choices]) => `<label>${key}
        <select name="${key}">${choices.map(choice =>
          `<option${choice === defaults[key] ? ' selected' : ''}>${choice}</option>`).join('')}</select>
      </label>`).join('')}
      <button>Open scenario</button>
    </form></section>
    <section><h2>Get Object and Iterate expectations</h2>
      <ul>
        <li><code>user01</code> → exactly <code>LAB-001</code>; <code>no-such-user</code> → zero results.</li>
        <li><code>duplicate</code> → <code>LAB-022</code> and <code>LAB-023</code>; a strict read must not pick either automatically.</li>
        <li>Blank search → 23 unique account IDs in a normal scenario; empty and error scenarios are distinct.</li>
      </ul>
    </section>
    <details><summary>${variants.length} pairwise combinations</summary>
      <p>Each pair of factor values occurs at least once. This does not cover every interaction of three or more factors.</p>
      <ol>${links(variants.map((scenario, i) => [`Case ${i + 1}: ${Object.values(scenario).join(' / ')}`, scenario]))}</ol>
    </details>`;
}

function auth() {
  const passwordPage = config.login !== 'single' && query.get('stage') === 'password' &&
    sessionStorage.getItem(sessionKey) === 'username-approved' &&
    isKnownUsername(sessionStorage.getItem(pendingUserKey()));
  const split = config.login !== 'single';
  const same = config.login === 'reuse-id';
  const userField = same ? 'credential' : 'username';
  const passField = same ? 'credential' : 'password';
  const username = `<label for="${userField}">Username</label>
    <input id="${userField}" name="${userField}" autocomplete="username" required>`;
  const password = `<label for="${passField}">Password</label>
    <input id="${passField}" name="${passField}" type="password" autocomplete="current-password" required>`;
  app.innerHTML = `<section class="auth"><h1>${passwordPage ? 'Enter password' : 'Sign in'}</h1>
    <form id="login-form" method="post">
      ${!split ? username + password : passwordPage ? password : username}
      <button id="${same ? 'login-button' : (split && !passwordPage ? 'next-button' : 'login-button')}">
        ${split && !passwordPage ? 'Next' : 'Sign in'}
      </button>
      <p id="login-error" role="alert"></p>
    </form>
  </section>`;
  const form = document.querySelector('#login-form');
  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const typedUser = passwordPage ? sessionStorage.getItem(pendingUserKey()) : data.get(userField);
    const typedPassword = data.get(passField);
    if (split && !passwordPage) {
      if (!isKnownUsername(typedUser)) {
        document.querySelector('#login-error').textContent = 'Invalid fixture credentials.';
        return;
      }
      sessionStorage.setItem(sessionKey, 'username-approved');
      sessionStorage.setItem(pendingUserKey(), typedUser);
      location.assign(url({ stage: 'password' }));
      return;
    }
    if (!credentialsValid(typedUser, typedPassword)) {
      document.querySelector('#login-error').textContent = 'Invalid fixture credentials.';
      return;
    }
    sessionStorage.removeItem(pendingUserKey());
    sessionStorage.setItem(sessionKey, config.gate === 'department' ? 'department-required' : 'signed-in');
    location.assign(url());
  });
}

function department() {
  app.innerHTML = `<section class="auth"><h1>Choose a department</h1>
    <form id="department-form">
      <label for="department">Department</label>
      <select id="department" name="department" required>
        <option value="">Choose one</option><option value="south">South office</option><option value="north">North office</option>
      </select>
      <button id="department-go">Continue</button><p id="department-error" role="alert"></p>
    </form></section>`;
  document.querySelector('#department-form').addEventListener('submit', event => {
    event.preventDefault();
    if (document.querySelector('#department').value !== 'north') {
      document.querySelector('#department-error').textContent = 'Choose North office to open the directory.';
      return;
    }
    sessionStorage.setItem(sessionKey, 'signed-in');
    location.assign(url());
  });
}

function detailMarkup(account) {
  return `<article id="account-detail"><h2>Account details</h2><dl>
    <dt>Account ID</dt><dd id="account-id">${account.id}</dd>
    <dt>Username</dt><dd id="account-username">${account.username}</dd>
    <dt>Full name</dt><dd id="account-name">${account.name}</dd>
    <dt>Email</dt><dd id="account-email">${account.email}</dd>
    <dt>Status</dt><dd id="account-status">${account.status}</dd>
  </dl></article>`;
}

function renderDetail(container, account) {
  container.textContent = 'Loading account details…';
  const show = () => {
    if (config.detail === 'iframe' && query.get('frame') !== '1') {
      const frame = document.createElement('iframe');
      frame.title = 'Account details';
      frame.src = url({ account: account.id, frame: '1' });
      container.replaceChildren(frame);
    } else if (config.detail === 'shadow') {
      const host = document.createElement('div');
      host.id = 'account-detail-host';
      host.attachShadow({ mode: 'open' }).innerHTML = detailMarkup(account);
      container.replaceChildren(host);
    } else {
      container.innerHTML = detailMarkup(account);
    }
  };
  if (delay && (config.detail !== 'iframe' || query.get('frame') === '1')) setTimeout(show, delay);
  else show();
}

function directory() {
  app.innerHTML = `<div class="heading"><h1>Account directory</h1><button id="sign-out">Sign out</button></div>
    <form id="search-form">
      <label for="search">Account ID or username</label><input id="search" name="identity" type="search">
      <label for="search-name">Full name contains</label><input id="search-name" name="name" type="search">
      <button id="search-button">Search</button>
    </form>
    <p id="search-status" role="status">Search to load accounts.</p>
    <div id="results"></div><nav id="pagination" aria-label="Results pages"></nav><section id="detail"></section>`;
  document.querySelector('#sign-out').addEventListener('click', () => {
    sessionStorage.removeItem(sessionKey);
    location.assign(url());
  });
  const status = document.querySelector('#search-status');
  const results = document.querySelector('#results');
  const controls = document.querySelector('#pagination');
  const detail = document.querySelector('#detail');
  const columns = ['Account ID', 'Username', 'Full name', 'Status'];
  const native = config.grid === 'table';
  const gridHeader = native
    ? `<thead><tr>${columns.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>`
    : `<div role="row" class="aria-row">${columns.map(label => `<div role="columnheader">${label}</div>`).join('')}</div>`;
  let matches = [];
  let page = 0;
  let request = 0;

  function row(account) {
    const accountLink = `<a href="${escapeHtml(url({ account: account.id }))}" data-id="${account.id}">${account.id}</a>`;
    const values = [accountLink, account.username, account.name, account.status];
    return native
      ? `<tr>${values.map(value => `<td>${value}</td>`).join('')}</tr>`
      : `<div role="row" class="aria-row">${values.map(value => `<div role="gridcell">${value}</div>`).join('')}</div>`;
  }

  function spacer(rows) {
    if (!rows) return '';
    const style = `style="height:${rows * rowHeight}px"`;
    return native ? `<tr aria-hidden="true"><td colspan="4" ${style}></td></tr>` : `<div aria-hidden="true" ${style}></div>`;
  }

  function renderResults() {
    const virtual = config.paging === 'virtual';
    const title = 'Accounts';
    results.innerHTML = `<div id="grid-viewport" class="${virtual ? 'virtual' : ''}"${virtual ? ' tabindex="0" aria-label="Scrollable accounts"' : ''}>
      ${native
        ? `<table id="account-grid" aria-label="${title}">${gridHeader}<tbody id="grid-body"></tbody></table>`
        : `<div role="grid" id="account-grid" aria-label="${title}">${gridHeader}<div id="grid-body" role="rowgroup"></div></div>`}
    </div>`;
    const viewport = document.querySelector('#grid-viewport');
    const body = document.querySelector('#grid-body');
    if (virtual) {
      const renderWindow = () => {
        const start = Math.min(Math.floor(viewport.scrollTop / rowHeight), Math.max(0, matches.length - pageSize));
        const end = Math.min(start + pageSize + 2, matches.length);
        body.innerHTML = spacer(start) + matches.slice(start, end).map(row).join('') + spacer(matches.length - end);
      };
      viewport.addEventListener('scroll', renderWindow);
      renderWindow();
    } else {
      const start = ['next', 'numbered'].includes(config.paging) ? page * pageSize : 0;
      const end = config.paging === 'none' ? matches.length : (page + 1) * pageSize;
      body.innerHTML = matches.slice(start, end).map(row).join('');
    }
    const last = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
    if (config.paging === 'numbered' && last > 0) {
      controls.innerHTML = Array.from({ length: last + 1 }, (_, index) =>
        `<button data-page="${index}" aria-label="Page ${index + 1}" ${page === index ? 'aria-current="page"' : ''}>${index + 1}</button>`).join('');
    } else if (config.paging === 'next' && last > 0) {
      controls.innerHTML = `<button id="previous-page" data-page="${page - 1}" ${page === 0 ? 'disabled' : ''}>Previous</button>
        <span>Page ${page + 1} of ${last + 1}</span><button id="next-page" data-page="${page + 1}" ${page === last ? 'disabled' : ''}>Next</button>`;
    } else if (config.paging === 'more' && last > 0) {
      controls.innerHTML = `<button id="load-more" data-page="${page + 1}" ${page === last ? 'disabled' : ''}>Load more</button>`;
    } else {
      controls.replaceChildren();
    }
  }

  controls.addEventListener('click', event => {
    const button = event.target.closest('button[data-page]');
    if (!button || button.disabled) return;
    page = Number(button.dataset.page);
    renderResults();
  });

  document.querySelector('#search-form').addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const current = ++request;
    detail.replaceChildren();
    if (delay) {
      status.textContent = 'Searching…';
      results.setAttribute('aria-busy', 'true');
    }
    const finish = () => {
      if (current !== request) return;
      results.removeAttribute('aria-busy');
      page = 0;
      if (config.outcome === 'error') {
        matches = [];
        results.replaceChildren();
        controls.replaceChildren();
        status.textContent = 'Directory unavailable. No results were loaded.';
        return;
      }
      const nameIds = new Set(searchAccounts(data.get('name'), 'name').map(account => account.id));
      matches = config.outcome === 'empty' ? [] : searchAccounts(data.get('identity')).filter(account => nameIds.has(account.id));
      status.textContent = matches.length === 0 ? 'No matching accounts.' :
        `${matches.length} matching account${matches.length === 1 ? '' : 's'}.`;
      renderResults();
    };
    if (delay) setTimeout(finish, delay);
    else finish();
  });

  results.addEventListener('click', event => {
    const anchor = event.target.closest('a[data-id]');
    if (!anchor) return;
    if (results.getAttribute('aria-busy') === 'true') {
      event.preventDefault();
      return;
    }
    if (config.detail === 'page' || event.button !== 0 || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.altKey) return;
    event.preventDefault();
    const target = document.createElement('div');
    detail.replaceChildren(target);
    renderDetail(target, matches.find(account => account.id === anchor.dataset.id));
  });
}

function run() {
  if (query.get('reset') === '1') {
    sessionStorage.removeItem(sessionKey);
    sessionStorage.removeItem(pendingUserKey());
    location.replace(url());
    return;
  }
  const state = sessionStorage.getItem(sessionKey);
  if (state === 'department-required') {
    department();
  } else if (state !== 'signed-in') {
    auth();
  } else {
    const accountId = query.get('account');
    const account = accounts.find(row => row.id === accountId);
    if (account && config.outcome === 'normal') {
      if (query.get('frame') === '1') document.querySelector('header').hidden = true;
      else app.innerHTML = `<p><a href="${escapeHtml(url())}">Back to account directory</a></p>`;
      const detail = document.createElement('section');
      app.append(detail);
      renderDetail(detail, account);
    } else {
      directory();
    }
  }
  if (query.get('frame') !== '1') {
    const reset = document.createElement('a');
    reset.href = url({ reset: '1' });
    reset.id = 'reset-scenario';
    reset.textContent = 'Reset scenario';
    document.querySelector('header').append(reset);
  }
}

if (query.get('run') === '1') run();
else home();
