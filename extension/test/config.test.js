import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PRESET_FORMAT,
  PresetError,
  addExtraHost,
  mergePreset,
  originsFor,
  originsToRelease,
  removeExtraHost,
  removeProfile,
  validatePreset,
} from '../lib/config.js';

const preset = (profiles) => ({ format: PRESET_FORMAT, profiles });
const teamDev = {
  id: 'team-dev',
  label: 'Team DEV sites',
  username: 'reviewer',
  hosts: ['*.dev.example.com', 'Staging.Example.org'],
};
const stored = (id, presetHosts, extraHosts = []) => ({ id, label: id, username: 'u', presetHosts, extraHosts });

test('a valid preset is normalised', () => {
  assert.deepEqual(validatePreset(preset([teamDev])), [
    { id: 'team-dev', label: 'Team DEV sites', username: 'reviewer', hosts: ['*.dev.example.com', 'staging.example.org'] },
  ]);
});

test('the example preset in the repo is valid', () => {
  const url = new URL('../../examples/example.preset.json', import.meta.url);
  const profiles = validatePreset(JSON.parse(readFileSync(url, 'utf8')));
  assert.ok(profiles.some((profile) => profile.id === 'httpbin'));
});

test('passwords are refused wherever they appear', () => {
  const withPassword = [
    { ...preset([teamDev]), password: 'x' },
    preset([{ ...teamDev, Password: 'x' }]),
    preset([{ ...teamDev, hosts: [{ password: 'x' }] }]),
  ];
  for (const data of withPassword) {
    assert.throws(() => validatePreset(data), (error) => error instanceof PresetError && /never carry passwords/.test(error.message));
  }
});

test('structural problems are rejected', () => {
  const cases = [
    null,
    [],
    {},
    { format: 'other', profiles: [teamDev] },
    preset([]),
    { ...preset([teamDev]), extra: 1 },
    preset([{ ...teamDev, extra: 1 }]),
    preset([{ ...teamDev, id: 'Team' }]),
    preset([{ ...teamDev, id: 'x'.repeat(65) }]),
    preset([teamDev, teamDev]),
    preset([{ ...teamDev, label: ' ' }]),
    preset([{ ...teamDev, label: 'x'.repeat(101) }]),
    preset([{ ...teamDev, username: '' }]),
    preset([{ ...teamDev, username: 'a:b' }]),
    preset([{ ...teamDev, hosts: [] }]),
    preset([{ ...teamDev, hosts: ['*'] }]),
    preset([{ ...teamDev, hosts: ['*.ca'] }]),
    preset([teamDev, { ...teamDev, id: 'other', hosts: ['*.dev.example.com'] }]),
  ];
  for (const data of cases) assert.throws(() => validatePreset(data), PresetError, JSON.stringify(data));
});

test('re-import replaces preset hosts and keeps hosts the user added', () => {
  const before = [stored('team-dev', ['*.dev.example.com'], ['one.client.example'])];
  const incoming = validatePreset(preset([{ ...teamDev, hosts: ['*.stage.example.com'] }]));
  assert.deepEqual(mergePreset(before, incoming), [
    { id: 'team-dev', label: 'Team DEV sites', username: 'reviewer', presetHosts: ['*.stage.example.com'], extraHosts: ['one.client.example'] },
  ]);
  assert.deepEqual(before[0].presetHosts, ['*.dev.example.com'], 'the stored list is not mutated');
});

test('import keeps profiles missing from the file and adds new ones', () => {
  const after = mergePreset([stored('other', ['other.example.net'])], validatePreset(preset([teamDev])));
  assert.deepEqual(after.map((profile) => profile.id), ['other', 'team-dev']);
  assert.deepEqual(after[1].extraHosts, []);
});

test('an added host that the new preset covers moves to the preset list', () => {
  const before = [stored('team-dev', ['*.dev.example.com'], ['staging.example.org'])];
  assert.deepEqual(mergePreset(before, validatePreset(preset([teamDev])))[0].extraHosts, []);
});

test('a rule cannot belong to two profiles', () => {
  assert.throws(() => mergePreset([stored('other', [], ['staging.example.org'])], validatePreset(preset([teamDev]))), PresetError);
  assert.throws(() => addExtraHost([stored('a', ['x.example.com']), stored('b', [])], 'b', 'X.example.com'), PresetError);
});

test('adding and removing extra hosts', () => {
  const profiles = [stored('a', ['*.example.com'])];
  const { profiles: added, rule } = addExtraHost(profiles, 'a', ' Site.Client.Example ');
  assert.equal(rule, 'site.client.example');
  assert.deepEqual(added[0].extraHosts, ['site.client.example']);
  assert.deepEqual(addExtraHost(added, 'a', 'site.client.example').profiles, added);
  assert.throws(() => addExtraHost(profiles, 'a', '*.ca'));
  assert.deepEqual(removeExtraHost(added, 'a', 'site.client.example')[0].extraHosts, []);
});

test('origins to request and to release', () => {
  const a = stored('a', ['*.example.com'], ['site.client.example']);
  const b = stored('b', ['staging.example.org']);
  assert.deepEqual(originsFor([a, b]), ['https://*.example.com/*', 'https://site.client.example/*', 'https://staging.example.org/*']);
  assert.deepEqual(originsToRelease([a, b], removeProfile([a, b], 'b')), ['https://staging.example.org/*']);
  assert.deepEqual(originsToRelease([a, b], [a, b]), []);
});
