import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide } from '../lib/decide.js';

const team = { id: 'team-dev', label: 'Team', username: 'reviewer', presetHosts: ['*.dev.example.com'], extraHosts: [] };
const site = { id: 'site', label: 'Site', username: 'other', presetHosts: [], extraHosts: ['a.dev.example.com'] };
const details = (overrides = {}) => ({ requestId: '1', url: 'https://www.dev.example.com/', isProxy: false, ...overrides });

test('passes proxy challenges', () => {
  assert.deepEqual(decide(details({ isProxy: true }), [team], new Map()), { action: 'pass', reason: 'proxy' });
});

test('passes plain http and unparseable URLs', () => {
  assert.deepEqual(decide(details({ url: 'http://www.dev.example.com/' }), [team], new Map()), { action: 'pass', reason: 'not-https' });
  assert.deepEqual(decide(details({ url: 'nonsense' }), [team], new Map()), { action: 'pass', reason: 'bad-url' });
});

test('passes hosts that no profile covers', () => {
  assert.deepEqual(decide(details({ url: 'https://example.org/' }), [team], new Map()), { action: 'pass', reason: 'no-profile' });
});

test('answers the first challenge for a covered host', () => {
  assert.deepEqual(decide(details(), [team], new Map()), { action: 'answer', profile: team, host: 'www.dev.example.com' });
});

test('cancels a repeat challenge from the same host and request only', () => {
  const answered = new Map([['1', { at: 0, hosts: new Map([['www.dev.example.com', 'team-dev']]) }]]);
  assert.equal(decide(details(), [team], answered).action, 'cancel');
  assert.equal(decide(details({ requestId: '2' }), [team], answered).action, 'answer');
  assert.equal(decide(details({ url: 'https://b.dev.example.com/' }), [team], answered).action, 'answer');
});

test('the most specific profile answers', () => {
  assert.equal(decide(details({ url: 'https://a.dev.example.com/x' }), [team, site], new Map()).profile, site);
});

test('matching ignores the realm and the port', () => {
  const challenge = details({ url: 'https://www.dev.example.com:8443/', realm: 'Something else' });
  assert.equal(decide(challenge, [team], new Map()).action, 'answer');
});
