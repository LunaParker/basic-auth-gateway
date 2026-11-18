import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide } from '../lib/decide.js';

const team = { id: 'team-dev', label: 'Team', username: 'reviewer', presetHosts: ['*.dev.example.com'], extraHosts: [] };
const site = { id: 'site', label: 'Site', username: 'other', presetHosts: [], extraHosts: ['a.dev.example.com'] };
const details = (overrides = {}) => ({ requestId: '1', url: 'https://www.dev.example.com/', isProxy: false, scheme: 'basic', ...overrides });

test('passes proxy challenges', () => {
  assert.deepEqual(decide(details({ isProxy: true }), [team], {}), { action: 'pass', reason: 'proxy' });
});

test('passes plain http and unparseable URLs', () => {
  assert.deepEqual(decide(details({ url: 'http://www.dev.example.com/' }), [team], {}), { action: 'pass', reason: 'not-https' });
  assert.deepEqual(decide(details({ url: 'nonsense' }), [team], {}), { action: 'pass', reason: 'bad-url' });
});

test('passes hosts that no profile covers', () => {
  assert.deepEqual(decide(details({ url: 'https://example.org/' }), [team], {}), { action: 'pass', reason: 'no-profile' });
});

test('answers the first challenge for a covered host', () => {
  assert.deepEqual(decide(details(), [team], {}), { action: 'answer', profile: team, host: 'www.dev.example.com' });
});

test('cancels a repeat challenge from the same host and request only', () => {
  const answered = { 1: { at: 0, hosts: { 'www.dev.example.com': { profileId: 'team-dev', state: 'answered' } } } };
  assert.equal(decide(details(), [team], answered).action, 'cancel');
  assert.equal(decide(details({ requestId: '2' }), [team], answered).action, 'answer');
  assert.equal(decide(details({ url: 'https://b.dev.example.com/' }), [team], answered).action, 'answer');
});

test('the most specific profile answers', () => {
  assert.equal(decide(details({ url: 'https://a.dev.example.com/x' }), [team, site], {}).profile, site);
});

test('matching ignores the realm and the port', () => {
  const challenge = details({ url: 'https://www.dev.example.com:8443/', realm: 'Something else' });
  assert.equal(decide(challenge, [team], {}).action, 'answer');
});

test('answers only Basic challenges', () => {
  assert.equal(decide(details({ scheme: 'Basic' }), [team], {}).action, 'answer');
  for (const scheme of ['digest', 'ntlm', 'negotiate', undefined]) {
    assert.deepEqual(decide(details({ scheme }), [team], {}), { action: 'pass', reason: 'not-basic' }, String(scheme));
  }
});

test('answers requests the user could have made', () => {
  const action = (overrides) => decide(details(overrides), [team, site], {}).action;
  assert.equal(action({}), 'answer', 'no initiator: typed, bookmarked or automated');
  assert.equal(action({ initiator: 'https://a.dev.example.com', type: 'image', method: 'GET' }), 'answer', 'a covered site');
  assert.equal(action({ initiator: 'https://tracker.example.net', type: 'main_frame', method: 'GET' }), 'answer', 'a link from another site');
  assert.equal(action({ initiator: 'https://tracker.example.net', type: 'main_frame', method: 'HEAD' }), 'answer');
});

test('passes cross-site requests a page could make on its own', () => {
  const cases = [
    { initiator: 'https://evil.example.net', type: 'xmlhttprequest', method: 'GET' },
    { initiator: 'https://evil.example.net', type: 'image', method: 'GET' },
    { initiator: 'https://evil.example.net', type: 'sub_frame', method: 'GET' },
    { initiator: 'https://evil.example.net', type: 'main_frame', method: 'POST' },
    { initiator: 'http://www.dev.example.com', type: 'xmlhttprequest', method: 'GET' },
    { initiator: 'null', type: 'xmlhttprequest', method: 'GET' },
    { initiator: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop', type: 'xmlhttprequest', method: 'GET' },
  ];
  for (const overrides of cases) {
    assert.deepEqual(decide(details(overrides), [team], {}), { action: 'pass', reason: 'cross-site' }, JSON.stringify(overrides));
  }
});

test('a trailing dot and capitals name the same host', () => {
  const answered = { 1: { at: 0, hosts: { 'www.dev.example.com': { profileId: 'team-dev', state: 'answered' } } } };
  assert.equal(decide(details({ url: 'https://www.dev.example.com./' }), [team], answered).action, 'cancel');
  assert.equal(decide(details({ url: 'https://WWW.dev.example.com./' }), [team], {}).host, 'www.dev.example.com');
});

test('a paused profile passes without falling back to a broader one', () => {
  const paused = { ...site, paused: 'saving' };
  assert.deepEqual(decide(details({ url: 'https://a.dev.example.com/' }), [team, paused], {}), {
    action: 'pass',
    reason: 'paused',
    profile: paused,
    host: 'a.dev.example.com',
  });
});

test('a cross-site request to a paused profile passes as cross-site', () => {
  const challenge = details({ initiator: 'https://evil.example.net', type: 'image', method: 'GET' });
  assert.equal(decide(challenge, [{ ...team, paused: 'saving' }], {}).reason, 'cross-site');
});

test('a page on a paused profile\'s host is not a trusted initiator', () => {
  const granted = { id: 'granted', label: 'Granted', username: 'g', presetHosts: [], extraHosts: ['granted.example.net'], paused: 'confirm-stored' };
  const challenge = details({ initiator: 'https://granted.example.net', type: 'image', method: 'GET' });
  assert.deepEqual(decide(challenge, [team, granted], {}), { action: 'pass', reason: 'cross-site' });
});

test('a challenge while the first answer is still pending passes quietly', () => {
  const answered = { 1: { at: 0, hosts: { 'www.dev.example.com': { profileId: 'team-dev', state: 'pending' } } } };
  assert.deepEqual(decide(details(), [team], answered), { action: 'pass', reason: 'pending' });
});

test('record lookups ignore inherited names', () => {
  const local = { ...team, presetHosts: [], extraHosts: ['constructor'] };
  assert.equal(decide(details({ url: 'https://constructor/' }), [local], {}).action, 'answer');
  assert.equal(decide(details({ requestId: 'toString' }), [team], {}).action, 'answer');
});
