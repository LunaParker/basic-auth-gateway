import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOST_NAME, HostError, TIMEOUT_MS, createHostClient } from '../lib/host.js';

const HELLO = { ok: true, version: '0.1.0', protocol: 1, store: 'memory' };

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

// A current host: answers hello itself and passes every other message to `reply`.
function hostSend(reply, sent = []) {
  return async (name, message) => {
    sent.push([name, message]);
    return message.op === 'hello' ? HELLO : reply(message);
  };
}

test('getPassword says hello, then sends a get and returns the password', async () => {
  const sent = [];
  const timers = fakeTimers();
  const host = createHostClient({ send: hostSend(() => ({ ok: true, password: 'pw' }), sent), ...timers });
  assert.deepEqual(await host.getPassword('team-dev'), { ok: true, password: 'pw' });
  assert.deepEqual(sent, [
    [HOST_NAME, { op: 'hello' }],
    [HOST_NAME, { op: 'get', profile: 'team-dev' }],
  ]);
  assert.ok(timers.timers.every((timer) => timer.ms === TIMEOUT_MS && timer.cleared));
});

test('getPassword maps failures to badge reasons', async () => {
  const cases = [
    [hostSend(() => ({ ok: false, error: 'not_found' })), 'no-password'],
    [hostSend(() => ({ ok: false, error: 'store_error' })), 'host-error'],
    [async () => ({ ok: false, error: 'untrusted_caller' }), 'host-caller'],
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
  const current = createHostClient({ send: async () => HELLO, ...fakeTimers() });
  assert.equal((await current.hello()).store, 'memory');
  const newer = createHostClient({ send: async () => ({ ...HELLO, version: '9.0.0', protocol: 2 }), ...fakeTimers() });
  await assert.rejects(newer.hello(), (error) => error instanceof HostError && error.kind === 'host-outdated');
});

test('has, setPassword and deletePassword', async () => {
  const sent = [];
  const replies = [{ ok: true, set: true }, { ok: true }, { ok: true }, { ok: false, error: 'bad_request' }];
  const host = createHostClient({ send: hostSend(() => replies.shift(), sent), ...fakeTimers() });
  assert.equal(await host.has('p'), true);
  await host.setPassword('p', 'pw');
  await host.deletePassword('p');
  await assert.rejects(host.setPassword('p', ''), (error) => error.kind === 'host-error' && error.message === 'bad_request');
  assert.deepEqual(sent.map(([, message]) => message.op), ['hello', 'has', 'set', 'delete', 'set']);
});

test('one matching hello covers every later operation', async () => {
  const sent = [];
  const host = createHostClient({ send: hostSend((message) => (message.op === 'has' ? { ok: true, set: false } : { ok: true, password: 'pw' }), sent), ...fakeTimers() });
  await Promise.all([host.getPassword('p'), host.has('p')]);
  await host.getPassword('p');
  assert.deepEqual(sent.map(([, message]) => message.op), ['hello', 'get', 'has', 'get']);
});

test('a host on another protocol gets nothing but hello', async () => {
  const ops = [];
  const send = async (_name, message) => {
    ops.push(message.op);
    return message.op === 'hello' ? { ...HELLO, protocol: 2 } : { ok: true, password: 'pw', set: true };
  };
  const host = createHostClient({ send, ...fakeTimers() });
  assert.deepEqual(await host.getPassword('p'), { ok: false, reason: 'host-outdated' });
  const outdated = (error) => error instanceof HostError && error.kind === 'host-outdated';
  await assert.rejects(host.has('p'), outdated);
  await assert.rejects(host.setPassword('p', 'pw'), outdated);
  await assert.rejects(host.deletePassword('p'), outdated);
  assert.ok(ops.every((op) => op === 'hello'), ops.join());
});

test('a failed hello is tried again on the next operation', async () => {
  let installed = false;
  const send = async (_name, message) => {
    if (!installed) throw new Error('Specified native messaging host not found.');
    return message.op === 'hello' ? HELLO : { ok: true, password: 'pw' };
  };
  const host = createHostClient({ send, ...fakeTimers() });
  assert.deepEqual(await host.getPassword('p'), { ok: false, reason: 'host-missing' });
  installed = true;
  assert.deepEqual(await host.getPassword('p'), { ok: true, password: 'pw' });
});

test('has needs a boolean answer', async () => {
  const host = createHostClient({ send: hostSend(() => ({ ok: true })), ...fakeTimers() });
  await assert.rejects(host.has('p'), (error) => error instanceof HostError && error.kind === 'host-error');
});
