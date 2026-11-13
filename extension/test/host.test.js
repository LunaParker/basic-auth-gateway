import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOST_NAME, HostError, TIMEOUT_MS, createHostClient } from '../lib/host.js';

function fakeTimers() {
  const timers = [];
  return {
    timers,
    setTimer: (fn, ms) => {
      const timer = { fn, ms, cleared: false };
      timers.push(timer);
      return timer;
    },
    clearTimer: (timer) => {
      timer.cleared = true;
    },
    fire: () => timers.filter((timer) => !timer.cleared).forEach((timer) => timer.fn()),
  };
}

test('getPassword sends a get and returns the password', async () => {
  const sent = [];
  const timers = fakeTimers();
  const send = async (name, message) => {
    sent.push([name, message]);
    return { ok: true, password: 'pw' };
  };
  const host = createHostClient({ send, ...timers });
  assert.deepEqual(await host.getPassword('team-dev'), { ok: true, password: 'pw' });
  assert.deepEqual(sent, [[HOST_NAME, { op: 'get', profile: 'team-dev' }]]);
  assert.equal(timers.timers[0].ms, TIMEOUT_MS);
  assert.ok(timers.timers[0].cleared);
});

test('getPassword maps failures to badge reasons', async () => {
  const cases = [
    [async () => ({ ok: false, error: 'not_found' }), 'no-password'],
    [async () => ({ ok: false, error: 'store_error' }), 'host-error'],
    [async () => { throw new Error('Specified native messaging host not found.'); }, 'host-missing'],
    [async () => { throw new Error('Access to the specified native messaging host is forbidden.'); }, 'host-forbidden'],
    [async () => { throw new Error('Native host has exited.'); }, 'host-error'],
  ];
  for (const [send, reason] of cases) {
    const host = createHostClient({ send, ...fakeTimers() });
    assert.deepEqual(await host.getPassword('p'), { ok: false, reason });
  }
});

test('a host that never answers times out', async () => {
  const timers = fakeTimers();
  const host = createHostClient({ send: () => new Promise(() => {}), ...timers });
  const pending = host.getPassword('p');
  timers.fire();
  assert.deepEqual(await pending, { ok: false, reason: 'timeout' });
});

test('hello checks the protocol version', async () => {
  const current = createHostClient({ send: async () => ({ ok: true, version: '0.1.0', protocol: 1, store: 'memory' }), ...fakeTimers() });
  assert.equal((await current.hello()).store, 'memory');
  const newer = createHostClient({ send: async () => ({ ok: true, version: '9.0.0', protocol: 2, store: 'memory' }), ...fakeTimers() });
  await assert.rejects(newer.hello(), (error) => error instanceof HostError && error.kind === 'host-outdated');
});

test('has, setPassword and deletePassword', async () => {
  const sent = [];
  const replies = [{ ok: true, set: true }, { ok: true }, { ok: true }, { ok: false, error: 'bad_request' }];
  const send = async (_name, message) => {
    sent.push(message);
    return replies.shift();
  };
  const host = createHostClient({ send, ...fakeTimers() });
  assert.equal(await host.has('p'), true);
  await host.setPassword('p', 'pw');
  await host.deletePassword('p');
  await assert.rejects(host.setPassword('p', ''), (error) => error.kind === 'host-error' && error.message === 'bad_request');
  assert.deepEqual(sent.map((message) => message.op), ['has', 'set', 'delete', 'set']);
});
