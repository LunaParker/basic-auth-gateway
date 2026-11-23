import { test } from 'node:test';
import assert from 'node:assert/strict';

// A fresh install: the worker starts with no host access, so the browser refuses its webRequest
// listeners, as Chromium does ("You need to request host permissions..."), until access is granted.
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

let granted = [];
const live = {};
const refused = [];
const listeners = {};
const on = (name) => ({ addListener: (listener) => { listeners[name] = listener; } });
const webRequestEvent = (name) => ({
  addListener(listener) {
    if (granted.length) live[name] = listener;
    else refused.push(name);
  },
  removeListener(listener) {
    if (live[name] === listener) delete live[name];
  },
});

globalThis.chrome = {
  runtime: {
    async sendNativeMessage(_name, message) {
      return message.op === 'hello' ? { ok: true, version: 'test', protocol: 1, store: 'memory' } : { ok: true, password: 'pw' };
    },
    openOptionsPage() {},
    onStartup: on('startup'),
    onInstalled: on('installed'),
  },
  storage: {
    local: area({
      profiles: [{ id: 'team', label: 'Team', username: 'u', presetHosts: ['*.dev.example.com'], extraHosts: [], rev: 1, paused: null }],
    }),
    session: area(),
  },
  permissions: {
    getAll: async () => ({ origins: [...granted] }),
    remove: async () => true,
    onAdded: on('added'),
  },
  action: {
    async setBadgeBackgroundColor() {},
    async setBadgeText() {},
    async setTitle() {},
    onClicked: on('click'),
  },
  webRequest: {
    onAuthRequired: webRequestEvent('auth'),
    onCompleted: webRequestEvent('completed'),
    onErrorOccurred: webRequestEvent('error'),
  },
};
await import('../background.js');

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

test('a worker that started without host access answers once access is granted, with no browser restart', async () => {
  await settle();
  assert.deepEqual(refused.sort(), ['auth', 'completed', 'error']);
  assert.deepEqual(live, {});

  granted = ['https://*.dev.example.com/*'];
  await listeners.added({ origins: granted, permissions: [] });
  assert.deepEqual(Object.keys(live).sort(), ['auth', 'completed', 'error']);

  const answer = await new Promise((resolve) => {
    live.auth({ requestId: '1', url: 'https://a.dev.example.com/', isProxy: false, scheme: 'basic' }, resolve);
  });
  assert.deepEqual(answer, { authCredentials: { username: 'u', password: 'pw' } });
});

test('later grants leave the registered listeners alone', async () => {
  const before = { ...live };
  granted = [...granted, 'https://*.stage.example.com/*'];
  await listeners.added({ origins: ['https://*.stage.example.com/*'], permissions: [] });
  assert.deepEqual(live, before);
});
