import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLEAR, badgeFor } from '../lib/badge.js';

test('each failure gets a ! badge and a tooltip naming it', () => {
  assert.deepEqual(badgeFor({ type: 'refused', host: 'a.example.com' }), {
    text: '!',
    title: 'Basic Auth Gateway: Password refused by a.example.com',
  });
  assert.equal(badgeFor({ type: 'no-password', profileId: 'team-dev' }, 'Team DEV').title, 'Basic Auth Gateway: No password set for Team DEV');
  assert.equal(badgeFor({ type: 'no-password', profileId: 'team-dev' }).title, 'Basic Auth Gateway: No password set for team-dev');
  assert.equal(
    badgeFor({ type: 'paused', profileId: 'team-dev' }, 'Team DEV').title,
    'Basic Auth Gateway: Team DEV is paused: open the options to finish',
  );
  for (const type of ['host-missing', 'host-forbidden', 'host-outdated', 'timeout', 'host-error', 'unexpected']) {
    assert.equal(badgeFor({ type }).text, '!', type);
  }
});

test('clearing restores the plain title', () => {
  assert.deepEqual(CLEAR, { text: '', title: 'Basic Auth Gateway' });
});
