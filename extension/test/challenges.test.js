import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANSWERED_TTL_MS, createChallenges } from '../lib/challenges.js';

const team = { id: 'team-dev', label: 'Team', username: 'reviewer', presetHosts: ['*.dev.example.com'], extraHosts: [] };
const details = (requestId, url = 'https://www.dev.example.com/') => ({ requestId, url, isProxy: false, scheme: 'basic' });

function setup(result = { ok: true, password: 'pw' }) {
  let clock = 1_000;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const calls = [];
  const challenges = createChallenges({
    getPassword: async (profileId) => {
      calls.push(profileId);
      await gate;
      return result;
    },
    now: () => clock,
  });
  return { challenges, calls, release, tick: (ms) => { clock += ms; } };
}

test('answers with the profile username and the host password', async () => {
  const { challenges, release } = setup();
  release();
  assert.deepEqual(await challenges.handle(details('1'), [team]), {
    response: { authCredentials: { username: 'reviewer', password: 'pw' } },
    event: null,
  });
});

test('simultaneous challenges share one host call', async () => {
  const { challenges, calls, release } = setup();
  const pending = ['1', '2', '3'].map((id) => challenges.handle(details(id), [team]));
  release();
  const results = await Promise.all(pending);
  assert.equal(calls.length, 1);
  assert.ok(results.every((result) => result.response.authCredentials.password === 'pw'));
});

test('the password is not cached once the call settles', async () => {
  const { challenges, calls, release } = setup();
  release();
  await challenges.handle(details('1'), [team]);
  await challenges.handle(details('2'), [team]);
  assert.equal(calls.length, 2);
});

test('a second challenge for an answered request cancels and reports the refusal', async () => {
  const { challenges, release } = setup();
  release();
  await challenges.handle(details('1'), [team]);
  assert.deepEqual(await challenges.handle(details('1'), [team]), {
    response: { cancel: true },
    event: { type: 'refused', profileId: 'team-dev', host: 'www.dev.example.com' },
  });
});

test('host failures fall back to the browser prompt and say why', async () => {
  for (const reason of ['no-password', 'host-missing', 'host-forbidden', 'timeout', 'host-error']) {
    const { challenges, release } = setup({ ok: false, reason });
    release();
    const { response, event } = await challenges.handle(details('1'), [team]);
    assert.deepEqual(response, {});
    assert.deepEqual(event, { type: reason, profileId: 'team-dev', host: 'www.dev.example.com' });
    assert.equal(challenges.size(), 0);
  }
});

test('uncovered hosts pass without calling the host', async () => {
  const { challenges, calls, release } = setup();
  release();
  assert.deepEqual(await challenges.handle(details('1', 'https://example.org/'), [team]), { response: {}, event: null });
  assert.equal(calls.length, 0);
});

test('answered requests are forgotten after two minutes', async () => {
  const { challenges, release, tick } = setup();
  release();
  await challenges.handle(details('1'), [team]);
  tick(ANSWERED_TTL_MS + 1);
  const { response } = await challenges.handle(details('1'), [team]);
  assert.ok(response.authCredentials, 'treated as a first challenge again');
});

test('a redirect to another covered host in one request is answered, not refused', async () => {
  const { challenges, release } = setup();
  release();
  const a = await challenges.handle(details('1', 'https://a.dev.example.com/'), [team]);
  const b = await challenges.handle(details('1', 'https://b.dev.example.com/'), [team]);
  assert.equal(a.response.authCredentials.password, 'pw');
  assert.equal(b.response.authCredentials.password, 'pw');
  assert.equal(b.event, null);
});

test('a repeat from the same host stays a refusal, including after a redirect', async () => {
  const { challenges, release } = setup();
  release();
  await challenges.handle(details('1', 'https://a.dev.example.com/'), [team]);
  const again = await challenges.handle(details('1', 'https://a.dev.example.com/'), [team]);
  assert.deepEqual(again.response, { cancel: true });
  await challenges.handle(details('2', 'https://a.dev.example.com/'), [team]);
  await challenges.handle(details('2', 'https://b.dev.example.com/'), [team]);
  assert.deepEqual(await challenges.handle(details('2', 'https://b.dev.example.com/'), [team]), {
    response: { cancel: true },
    event: { type: 'refused', profileId: 'team-dev', host: 'b.dev.example.com' },
  });
});

test('finished returns the answered profile ids once, only without a 401', async () => {
  const other = { id: 'other', label: 'Other', username: 'o', presetHosts: ['*.stage.example.com'], extraHosts: [] };
  const { challenges, release } = setup();
  release();
  await challenges.handle(details('1'), [team, other]);
  await challenges.handle(details('1', 'https://x.stage.example.com/'), [team, other]);
  await challenges.handle(details('2'), [team, other]);
  assert.deepEqual(challenges.finished('1', 200).sort(), ['other', 'team-dev']);
  assert.deepEqual(challenges.finished('1', 200), []);
  assert.deepEqual(challenges.finished('2', 401), []);
  assert.deepEqual(challenges.finished('9', 200), []);
  await challenges.handle(details('3'), [team]);
  challenges.forget('3');
  assert.equal(challenges.size(), 0);
});
