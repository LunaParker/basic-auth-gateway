import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANSWERED_TTL_MS, createChallenges } from '../lib/challenges.js';

const team = { id: 'team-dev', label: 'Team', username: 'reviewer', presetHosts: ['*.dev.example.com'], extraHosts: [], rev: 1, paused: null };
const details = (requestId, url = 'https://www.dev.example.com/') => ({ requestId, url, isProxy: false, scheme: 'basic' });
const settle = () => new Promise((resolve) => setImmediate(resolve));

function memoryStore(initial = {}) {
  const store = {
    data: structuredClone(initial),
    async load() {
      return structuredClone(store.data);
    },
    async save(records) {
      store.data = structuredClone(records);
    },
  };
  return store;
}

// The host call waits on `release`; `current.profiles` is what storage holds at any moment.
function setup({ result = { ok: true, password: 'SENTINEL-PW' }, profiles = [team], store = memoryStore() } = {}) {
  let clock = 1_000;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const calls = [];
  const current = { profiles };
  const challenges = createChallenges({
    getPassword: async (profileId) => {
      calls.push(profileId);
      await gate;
      return result;
    },
    loadProfiles: async () => current.profiles,
    store,
    now: () => clock,
  });
  return { challenges, calls, release, store, current, tick: (ms) => { clock += ms; } };
}

const answer = { response: { authCredentials: { username: 'reviewer', password: 'SENTINEL-PW' } }, event: null };

test('answers with the profile username and the host password', async () => {
  const { challenges, release, store } = setup();
  release();
  assert.deepEqual(await challenges.handle(details('1')), answer);
  assert.doesNotMatch(JSON.stringify(store.data), /SENTINEL/, 'records hold no password');
});

test('simultaneous challenges for one profile revision share one host call', async () => {
  const { challenges, calls, release } = setup();
  const pending = ['1', '2', '3'].map((id) => challenges.handle(details(id)));
  release();
  const results = await Promise.all(pending);
  assert.equal(calls.length, 1);
  assert.ok(results.every((result) => result.response.authCredentials.password === 'SENTINEL-PW'));
});

test('the password is not cached once the call settles', async () => {
  const { challenges, calls, release } = setup();
  release();
  await challenges.handle(details('1'));
  await challenges.handle(details('2'));
  assert.equal(calls.length, 2);
});

test('a second challenge for an answered request cancels and reports the refusal', async () => {
  const { challenges, release } = setup();
  release();
  await challenges.handle(details('1'));
  assert.deepEqual(await challenges.handle(details('1')), {
    response: { cancel: true },
    event: { type: 'refused', profileId: 'team-dev', host: 'www.dev.example.com' },
  });
});

test('a cancelled request stays cancelled until it ends', async () => {
  const { challenges, release } = setup();
  release();
  await challenges.handle(details('1'));
  await challenges.handle(details('1'));
  assert.deepEqual((await challenges.handle(details('1'))).response, { cancel: true });
  assert.deepEqual(await challenges.finished('1', 401), []);
  assert.equal(challenges.size(), 0);
});

test('host failures fall back to the browser prompt, say why and drop the reservation', async () => {
  for (const reason of ['no-password', 'host-missing', 'host-forbidden', 'host-outdated', 'timeout', 'host-error']) {
    const { challenges, release } = setup({ result: { ok: false, reason } });
    release();
    const { response, event } = await challenges.handle(details('1'));
    assert.deepEqual(response, {});
    assert.deepEqual(event, { type: reason, profileId: 'team-dev', host: 'www.dev.example.com' });
    assert.equal(challenges.size(), 0);
  }
});

test('uncovered hosts pass without calling the host', async () => {
  const { challenges, calls, release } = setup();
  release();
  assert.deepEqual(await challenges.handle(details('1', 'https://example.org/')), { response: {}, event: null });
  assert.equal(calls.length, 0);
});

test('a paused profile passes, reports the pause and never calls the host', async () => {
  const { challenges, calls, release } = setup({ profiles: [{ ...team, paused: 'saving' }] });
  release();
  assert.deepEqual(await challenges.handle(details('1')), {
    response: {},
    event: { type: 'paused', profileId: 'team-dev', host: 'www.dev.example.com' },
  });
  assert.equal(calls.length, 0);
});

test('a second challenge while the first is pending passes quietly', async () => {
  const { challenges, release } = setup();
  const first = challenges.handle(details('1'));
  await settle();
  assert.deepEqual(await challenges.handle(details('1')), { response: {}, event: null });
  release();
  assert.deepEqual(await first, answer);
});

test('answered requests are remembered for an hour, not two minutes', async () => {
  const { challenges, release, tick } = setup();
  release();
  assert.equal(ANSWERED_TTL_MS, 60 * 60 * 1000);
  await challenges.handle(details('1'));
  tick(2 * 60 * 1000 + 1);
  assert.deepEqual((await challenges.handle(details('1'))).response, { cancel: true });
  tick(ANSWERED_TTL_MS);
  assert.ok((await challenges.handle(details('1'))).response.authCredentials, 'pruned after the backstop');
});

test('a restarted worker remembers what it answered', async () => {
  const store = memoryStore();
  const before = setup({ store });
  before.release();
  await before.challenges.handle(details('1'));
  const after = setup({ store });
  after.release();
  assert.deepEqual((await after.challenges.handle(details('1'))).response, { cancel: true });
  assert.equal(after.calls.length, 0);
});

test('a trailing dot is the same host', async () => {
  const { challenges, release } = setup();
  release();
  await challenges.handle(details('1'));
  assert.deepEqual((await challenges.handle(details('1', 'https://www.dev.example.com./'))).response, { cancel: true });
});

test('a profile changed while its password was read is not answered', async () => {
  const other = { id: 'other', label: 'Other', username: 'o', presetHosts: [], extraHosts: ['www.dev.example.com'], rev: 1, paused: null };
  const changes = {
    'a newer revision': [{ ...team, rev: 2 }],
    'a pause': [{ ...team, paused: 'saving' }],
    'removal': [],
    'the host moving to another profile': [team, other],
  };
  for (const [name, profiles] of Object.entries(changes)) {
    const { challenges, release, current } = setup();
    const pending = challenges.handle(details('1'));
    await settle();
    current.profiles = profiles;
    release();
    assert.deepEqual(await pending, { response: {}, event: null }, name);
    assert.equal(challenges.size(), 0, name);
  }
});

test('a read for an older revision is not shared with a newer one', async () => {
  const { challenges, calls, release, current } = setup();
  const old = challenges.handle(details('1'));
  await settle();
  current.profiles = [{ ...team, rev: 2 }];
  const fresh = challenges.handle(details('2'));
  await settle();
  release();
  await Promise.all([old, fresh]);
  assert.equal(calls.length, 2);
});

test('a redirect to another covered host in one request is answered, not refused', async () => {
  const { challenges, release } = setup();
  release();
  const a = await challenges.handle(details('1', 'https://a.dev.example.com/'));
  const b = await challenges.handle(details('1', 'https://b.dev.example.com/'));
  assert.equal(a.response.authCredentials.password, 'SENTINEL-PW');
  assert.equal(b.response.authCredentials.password, 'SENTINEL-PW');
  assert.equal(b.event, null);
});

test('a repeat from the same host stays a refusal, including after a redirect', async () => {
  const { challenges, release } = setup();
  release();
  await challenges.handle(details('1', 'https://a.dev.example.com/'));
  assert.deepEqual((await challenges.handle(details('1', 'https://a.dev.example.com/'))).response, { cancel: true });
  await challenges.handle(details('2', 'https://a.dev.example.com/'));
  await challenges.handle(details('2', 'https://b.dev.example.com/'));
  assert.deepEqual(await challenges.handle(details('2', 'https://b.dev.example.com/')), {
    response: { cancel: true },
    event: { type: 'refused', profileId: 'team-dev', host: 'b.dev.example.com' },
  });
});

test('finished returns the answered profile ids once, only without a 401', async () => {
  const other = { id: 'other', label: 'Other', username: 'o', presetHosts: ['*.stage.example.com'], extraHosts: [], rev: 1, paused: null };
  const { challenges, release } = setup({ profiles: [team, other] });
  release();
  await challenges.handle(details('1'));
  await challenges.handle(details('1', 'https://x.stage.example.com/'));
  await challenges.handle(details('2'));
  assert.deepEqual((await challenges.finished('1', 200)).sort(), ['other', 'team-dev']);
  assert.deepEqual(await challenges.finished('1', 200), []);
  assert.deepEqual(await challenges.finished('2', 401), []);
  assert.deepEqual(await challenges.finished('9', 200), []);
  await challenges.handle(details('3'));
  await challenges.forget('3');
  assert.equal(challenges.size(), 0);
});

test('request ids that name inherited properties are ordinary ids', async () => {
  const { challenges, release } = setup();
  release();
  assert.deepEqual(await challenges.handle(details('toString')), answer);
  assert.deepEqual(await challenges.finished('constructor', 200), []);
  await challenges.forget('hasOwnProperty');
  assert.deepEqual(await challenges.finished('toString', 200), ['team-dev']);
});
