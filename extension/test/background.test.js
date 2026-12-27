import { test } from 'node:test';
import assert from 'node:assert/strict';

// The real worker against fake chrome APIs; node --test runs this file in its own process.
function area(data = {}) {
  return {
    data,
    async get(key) {
      return Object.hasOwn(data, key) ? { [key]: structuredClone(data[key]) } : {};
    },
    async set(items) {
      Object.assign(data, structuredClone(items));
    },
  };
}

const listeners = {};
const on = (name) => ({ addListener: (listener) => { listeners[name] = listener; } });
const sent = [];
const removed = [];
const opened = []; // how much stale access was already removed each time the options page opened
const badge = { text: '', title: '' };
const local = area({
  profiles: [{ id: 'team', label: 'Team', username: 'u', presetHosts: ['*.dev.example.com'], extraHosts: [], rev: 1, paused: null }],
});
const session = area();

globalThis.chrome = {
  runtime: {
    async sendNativeMessage(_name, message) {
      sent.push(message.op);
      return message.op === 'hello' ? { ok: true, version: 'test', protocol: 1, store: 'memory' } : { ok: true, password: 'pw' };
    },
    openOptionsPage() {
      opened.push(removed.length);
    },
    onStartup: on('startup'),
    onInstalled: on('installed'),
  },
  storage: { local, session },
  permissions: {
    getAll: async () => ({ origins: ['https://*.dev.example.com/*', 'https://stale.example.org/*'] }),
    async remove({ origins }) {
      removed.push(...origins);
      return true;
    },
    onAdded: on('added'),
  },
  action: {
    async setBadgeBackgroundColor() {},
    async setBadgeText({ text }) {
      badge.text = text;
    },
    async setTitle({ title }) {
      badge.title = title;
    },
    onClicked: on('click'),
  },
  webRequest: { onAuthRequired: on('auth'), onCompleted: on('completed'), onErrorOccurred: on('error') },
};
await import('../background.js');

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const ask = (overrides = {}) =>
  new Promise((resolve) => {
    listeners.auth({ requestId: '5', url: 'https://a.dev.example.com/', isProxy: false, scheme: 'basic', ...overrides }, resolve);
  });

test('the worker answers once per host, records it in session storage and forgets it when the request ends', async () => {
  assert.deepEqual(await ask(), { authCredentials: { username: 'u', password: 'pw' } });
  assert.deepEqual(sent, ['hello', 'get']);
  assert.equal(session.data.answered['5'].hosts['a.dev.example.com'].state, 'answered');
  assert.deepEqual(await ask(), { cancel: true });
  listeners.completed({ requestId: '5', statusCode: 401 });
  await settle();
  assert.equal(session.data.answered['5'], undefined);
});

test('the worker passes cross-site and non-Basic challenges without asking the host', async () => {
  const before = sent.length;
  assert.deepEqual(await ask({ requestId: '6', initiator: 'https://evil.example.net', type: 'xmlhttprequest', method: 'GET' }), {});
  assert.deepEqual(await ask({ requestId: '7', scheme: 'digest' }), {});
  assert.equal(sent.length, before);
});

test('a paused profile passes and the badge says so', async () => {
  local.data.profiles[0].paused = 'saving';
  assert.deepEqual(await ask({ requestId: '8' }), {});
  await settle();
  assert.equal(badge.text, '!');
  assert.equal(badge.title, 'Basic Auth Gateway: Team is paused: open the options to finish');
  local.data.profiles[0].paused = null;
});

test('a worker that started with host access keeps its listeners when more is granted', async () => {
  const auth = listeners.auth;
  await listeners.added({ origins: ['https://*.stage.example.com/*'], permissions: [] });
  assert.equal(listeners.auth, auth);
});

test('browser start and install remove host access no profile needs', async () => {
  for (const event of ['startup', 'installed']) {
    removed.length = 0;
    await listeners[event]({ reason: 'update' });
    assert.deepEqual(removed, ['https://stale.example.org/*'], event);
  }
});

test('only a first install opens the options page, once the leftover-access check is done', async () => {
  opened.length = 0;
  for (const reason of ['update', 'chrome_update']) {
    listeners.installed({ reason });
    await settle();
  }
  assert.deepEqual(opened, []);
  removed.length = 0;
  listeners.installed({ reason: 'install' });
  await settle();
  assert.deepEqual(opened, [1]);
});
