// Dependency-free smoke check in Chromium. Run the site build first.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { scenarioQuery } from './scenarios.mjs';

const chromePath = process.env.CHROME_BIN || (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  : 'chromium');
const profile = await mkdtemp(join(tmpdir(), 'recorder-lab-chrome-'));
const files = {
  'index.html': 'text/html',
  'lab.css': 'text/css',
  'lab.mjs': 'text/javascript',
  'scenarios.mjs': 'text/javascript',
};
const server = http.createServer(async (req, res) => {
  const file = new URL(req.url, 'http://localhost').pathname.split('/').pop();
  if (!Object.hasOwn(files, file)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(new URL(`../site/recorder-lab/${file}`, import.meta.url));
    res.writeHead(200, { 'Content-Type': files[file] }).end(body);
  } catch {
    res.writeHead(404).end('Build the fixture first with node scripts/build-site.mjs');
  }
});
let browser;
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const origin = `http://127.0.0.1:${server.address().port}/recorder-lab/index.html`;
  browser = spawn(chromePath, ['--headless', '--disable-gpu', '--no-first-run', '--disable-background-networking',
    `--user-data-dir=${profile}`, '--remote-debugging-pipe', 'about:blank'],
  { stdio: ['ignore', 'ignore', 'inherit', 'pipe', 'pipe'] });
  let nextId = 0;
  let received = '';
  let browserError;
  const pending = new Map();
  const failBrowser = error => {
    browserError = error;
    for (const { reject } of pending.values()) reject(error);
  };
  browser.on('error', failBrowser);
  browser.on('exit', (code, signal) => failBrowser(new Error(`Chrome exited (${signal ?? code})`)));
  browser.stdio[3].on('error', failBrowser);
  browser.stdio[4].setEncoding('utf8').on('data', chunk => {
    received += chunk;
    const frames = received.split('\0');
    received = frames.pop();
    for (const frame of frames) {
      if (!frame) continue;
      const { id, result, error } = JSON.parse(frame);
      const request = pending.get(id);
      if (!request) continue;
      if (error) request.reject(new Error(error.message));
      else request.resolve(result);
    }
  });
  function cdp(method, params = {}, sessionId) {
    if (browserError) return Promise.reject(browserError);
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, 8000);
      function cleanup() {
        clearTimeout(timeout);
        pending.delete(id);
      }
      pending.set(id, {
        resolve: value => { cleanup(); resolve(value); },
        reject: error => { cleanup(); reject(error); },
      });
      browser.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    });
  }
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });

  async function evaluate(expression) {
    const { result, exceptionDetails } = await cdp('Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  async function until(expression) {
    for (let attempt = 0; attempt < 160; attempt++) {
      const value = await evaluate(expression);
      if (value) return value;
      await wait(50);
    }
    throw new Error(`Not observed: ${expression}`);
  }
  async function open(path = '') {
    await cdp('Page.navigate', { url: origin + path }, sessionId);
  }
  async function submit(form, fields) {
    await evaluate(`(() => {
      for (const [id, value] of Object.entries(${JSON.stringify(fields)})) document.getElementById(id).value = value;
      document.querySelector(${JSON.stringify(form)}).requestSubmit();
    })()`);
  }
  async function signIn(scenario) {
    await open(`?${scenarioQuery(scenario)}&reset=1`);
    await until(`document.querySelector('#login-form') && !location.search.includes('reset=1')`);
    if (scenario.login === 'reuse-id' || scenario.login === 'split') {
      const reuse = scenario.login === 'reuse-id';
      await submit('#login-form', { [reuse ? 'credential' : 'username']: 'lab-admin' });
      await until(`document.querySelector('#${reuse ? 'credential' : 'password'}[type=password]') !== null`);
      await submit('#login-form', { [reuse ? 'credential' : 'password']: 'Fixture-only-42!' });
    } else {
      await submit('#login-form', { username: 'lab-admin', password: 'Fixture-only-42!' });
    }
    if (scenario.gate === 'department') {
      await until(`document.querySelector('#department-form') !== null`);
      await submit('#department-form', { department: 'south' });
      assert.match(await evaluate(`document.querySelector('#department-error').textContent`), /North/);
      await submit('#department-form', { department: 'north' });
    }
    await until(`document.querySelector('#search-form') !== null`);
  }
  const ids = `Array.from(document.querySelectorAll('#grid-body a'), a => a.textContent)`;
  const status = `document.querySelector('#search-status')?.textContent`;
  await open();
  await until(`document.querySelector('.configuration') !== null`);
  await signIn({ login: 'reuse-id', gate: 'department' });
  await submit('#search-form', { search: 'user01' });
  assert.deepEqual(await evaluate(ids), ['LAB-001']);
  await evaluate(`document.querySelector('[data-id="LAB-001"]').click()`);
  assert.equal(await evaluate(`document.querySelector('#account-email').textContent`), 'lab-001@example.test');
  await submit('#search-form', { search: 'duplicate' });
  assert.deepEqual(await evaluate(ids), ['LAB-022', 'LAB-023']);
  await submit('#search-form', { search: 'no-such-user' });
  assert.deepEqual(await evaluate(ids), []);

  const expectedIds = Array.from({ length: 23 }, (_, i) => `LAB-${String(i + 1).padStart(3, '0')}`);
  for (const [paging, grid, button] of [
    ['next', 'table', '#next-page'], ['numbered', 'aria', '[data-page]'], ['more', 'aria', '#load-more'],
    ['virtual', 'aria', null], ['virtual', 'table', null], ['none', 'aria', null],
  ]) {
    await signIn({ paging, grid });
    await submit('#search-form', {});
    const first = await evaluate(ids);
    const seen = new Set(first);
    const concatenated = [...first];
    if (paging === 'virtual') {
      for (let top = 168; top < 1100; top += 168) {
        await evaluate(`document.querySelector('#grid-viewport').scrollTop = ${top}`);
        const values = await evaluate(`new Promise(resolve => requestAnimationFrame(() => resolve(${ids})))`);
        values.forEach(id => seen.add(id));
      }
    } else if (button) {
      for (let i = 1; i < 5; i++) {
        const selector = paging === 'numbered' ? `[data-page="${i}"]` : button;
        await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
        const values = await evaluate(ids);
        values.forEach(id => seen.add(id));
        if (paging === 'more') assert.deepEqual(values, expectedIds.slice(0, (i + 1) * 5));
        else concatenated.push(...values);
      }
    }
    assert.deepEqual([...seen], expectedIds, `${paging} ${grid}`);
    if (['next', 'numbered', 'none'].includes(paging)) assert.deepEqual(concatenated, expectedIds);
  }
  for (const [detail, target] of [
    ['page', `document.querySelector('#account-id')`],
    ['iframe', `document.querySelector('iframe')?.contentDocument?.querySelector('#account-id')`],
    ['shadow', `document.querySelector('#account-detail-host')?.shadowRoot?.querySelector('#account-id')`],
  ]) {
    await signIn({ detail, delay: 'delayed', login: 'split' });
    await submit('#search-form', { search: 'user02' });
    await submit('#search-form', { search: 'user01' });
    await until(`${status} === '1 matching account.'`);
    assert.deepEqual(await evaluate(ids), ['LAB-001']);
    await evaluate(`document.querySelector('[data-id="LAB-001"]').click()`);
    await until(`(${target})?.textContent === 'LAB-001'`);
  }
  for (const [outcome, expected] of [['empty', /^No matching/], ['error', /^Directory unavailable/]]) {
    await signIn({ outcome });
    await submit('#search-form', {});
    assert.match(await evaluate(status), expected);
    assert.deepEqual(await evaluate(ids), []);
  }
  console.log('Chrome smoke passed: sign-in, gate, zero/one/duplicate, all pagination modes, details, delay and error.');
} finally {
  if (browser?.pid && browser.exitCode === null && browser.signalCode === null) {
    const exited = new Promise(resolve => browser.once('exit', resolve));
    browser.kill();
    await exited;
  }
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
