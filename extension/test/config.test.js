import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PRESET_FORMAT,
  PresetError,
  addProfile,
  checkProfile,
  describeImport,
  editProfile,
  exportPreset,
  mergePreset,
  originsFor,
  originsToRelease,
  removeProfile,
  slugify,
  splitHosts,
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
});

test('origins to request and to release', () => {
  const a = stored('a', ['*.example.com'], ['site.client.example']);
  const b = stored('b', ['staging.example.org']);
  assert.deepEqual(originsFor([a, b]), ['https://*.example.com/*', 'https://site.client.example/*', 'https://staging.example.org/*']);
  assert.deepEqual(originsToRelease([a, b], removeProfile([a, b], 'b')), ['https://staging.example.org/*']);
  assert.deepEqual(originsToRelease([a, b], [a, b]), []);
});

const work = { id: 'work', label: 'Work', username: 'me', hosts: ['*.work.example'] };

test('a name becomes a profile ID', () => {
  assert.equal(slugify('Work DEV sites'), 'work-dev-sites');
  assert.equal(slugify('  Café: Staging!! '), 'cafe-staging');
  assert.equal(slugify('***'), '');
  assert.equal(slugify('x'.repeat(70)), 'x'.repeat(64));
  assert.equal(slugify(`${'a'.repeat(63)} b`), 'a'.repeat(63));
});

test('a host list splits on lines, commas and spaces', () => {
  assert.deepEqual(splitHosts(' a.example.com\n\n*.b.example.com, c.example.com  d.example.com '), [
    'a.example.com',
    '*.b.example.com',
    'c.example.com',
    'd.example.com',
  ]);
  assert.deepEqual(splitHosts(''), []);
});

test('the form checks every field and names it', () => {
  const { profile, errors } = checkProfile({ id: 'work', label: ' Work ', username: 'me', hosts: ['A.example.com', 'a.example.com'] });
  assert.deepEqual(errors, {});
  assert.deepEqual(profile, { id: 'work', label: 'Work', username: 'me', hosts: ['a.example.com'] });
  const bad = checkProfile({ id: 'Work', label: ' ', username: 'a:b', hosts: [] });
  assert.equal(bad.profile, null);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['hosts', 'id', 'label', 'username']);
  assert.match(bad.errors.id, /^Must be 1–64 characters/);
  assert.match(bad.errors.label, /^Must be 1–100 characters/);
  assert.match(bad.errors.hosts, /^Must list at least one host/);
  assert.equal(checkProfile({ ...work, hosts: ['*.ca'] }).errors.hosts, '"*.ca" is too broad: use a domain under it, such as *.example.ca');
  assert.match(checkProfile({ ...work, id: 'Work' }, (field) => `profiles[0].${field}`).errors.id, /^profiles\[0\]\.id must be/);
});

test('adding a profile puts its hosts with the ones you added', () => {
  const before = [stored('a', ['x.example.com'])];
  const { profiles, errors } = addProfile(before, work);
  assert.deepEqual(errors, {});
  assert.deepEqual(profiles, [
    before[0],
    { id: 'work', label: 'Work', username: 'me', presetHosts: [], extraHosts: ['*.work.example'] },
  ]);
  assert.equal(before.length, 1, 'the stored list is not mutated');
  assert.match(addProfile(before, { ...work, id: 'a' }).errors.id, /already uses this ID/);
  assert.equal(
    addProfile(before, { ...work, hosts: ['X.example.com'] }).errors.hosts,
    '"x.example.com" is in both "a" and "work". A host can belong to only one profile.',
  );
  assert.equal(addProfile(before, { ...work, username: '' }).profiles, null);
});

test('editing a profile keeps preset hosts apart from the ones you added', () => {
  const before = [stored('team', ['*.dev.example.com', 'staging.example.org'], ['one.example.net']), stored('b', ['b.example.com'])];
  const { profiles, errors } = editProfile(before, 'team', {
    id: 'ignored',
    label: 'Team',
    username: 'new',
    hosts: ['two.example.net', 'staging.example.org', 'one.example.net'],
  });
  assert.deepEqual(errors, {});
  assert.deepEqual(profiles[0], {
    id: 'team',
    label: 'Team',
    username: 'new',
    presetHosts: ['staging.example.org'],
    extraHosts: ['two.example.net', 'one.example.net'],
  });
  assert.deepEqual(profiles[1], before[1]);
  assert.deepEqual(before[0].presetHosts, ['*.dev.example.com', 'staging.example.org'], 'the stored list is not mutated');
  assert.match(editProfile(before, 'team', { ...work, hosts: ['b.example.com'] }).errors.hosts, /is in both/);
  assert.throws(() => editProfile(before, 'missing', work));
});

test('an export is a valid preset that imports back to the same profiles', () => {
  const profiles = [stored('a', ['*.example.com'], ['site.client.example']), stored('b', ['staging.example.org'])];
  const file = JSON.parse(JSON.stringify(exportPreset(profiles)));
  assert.equal(file.format, PRESET_FORMAT);
  assert.deepEqual(validatePreset(file), [
    { id: 'a', label: 'a', username: 'u', hosts: ['*.example.com', 'site.client.example'] },
    { id: 'b', label: 'b', username: 'u', hosts: ['staging.example.org'] },
  ]);
  assert.doesNotMatch(JSON.stringify(file), /password/i);
});

test('an import preview counts every host a profile already covers', () => {
  const profiles = [stored('a', ['*.example.com'], ['site.client.example']), stored('mine', [], ['mine.example.net'])];
  for (const change of describeImport(profiles, validatePreset(exportPreset(profiles)))) {
    assert.deepEqual([change.isNew, change.added, change.dropped, change.userChanged], [false, [], [], false], change.profile.id);
  }
  const [changed, fresh] = describeImport(profiles, [
    { id: 'a', label: 'a', username: 'v', hosts: ['site.client.example', 'more.example.org'] },
    { id: 'new', label: 'New', username: 'u', hosts: ['new.example.org'] },
  ]);
  assert.deepEqual([changed.added, changed.dropped, changed.userChanged], [['more.example.org'], ['*.example.com'], true]);
  assert.deepEqual([fresh.isNew, fresh.added], [true, ['new.example.org']]);
});
