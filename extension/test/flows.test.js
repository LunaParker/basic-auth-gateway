import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAUSE, addProfile, editProfile, validatePreset } from '../lib/config.js';
import {
  importPreset,
  missingOrigins,
  reconcileGrants,
  releaseUnneeded,
  saveProfile,
  setPassword,
  storedCredentials,
  useStoredPassword,
} from '../lib/flows.js';
import { HostError } from '../lib/host.js';

const team = { id: 'team', label: 'Team', username: 'u', presetHosts: [], extraHosts: ['a.example.com', 'b.example.com'], rev: 1, paused: null };

// In-memory storage, host and permissions. `failSave(n)` makes the nth profile save throw.
function fakes({ profiles = [team], has = async () => false, failSet = null, failSave = () => false, removeResult = true } = {}) {
  let stored = structuredClone(profiles);
  const calls = { saves: 0, has: [], set: [], removed: [], forgot: [] };
  const state = {
    profiles: async () => structuredClone(stored),
    async saveProfiles(next) {
      calls.saves += 1;
      if (failSave(calls.saves)) throw new Error('QUOTA_BYTES quota exceeded');
      stored = structuredClone(next);
    },
    async forgetRefusal(id) {
      calls.forgot.push(id);
    },
  };
  const host = {
    async has(id) {
      calls.has.push(id);
      return has(id);
    },
    async setPassword(id, password) {
      calls.set.push({ id, password, profile: stored.find((profile) => profile.id === id) });
      if (failSet) throw failSet;
    },
  };
  const permissions = {
    async remove({ origins }) {
      calls.removed.push(...origins);
      return removeResult;
    },
  };
  return { deps: { state, host, permissions }, calls, stored: () => stored };
}

const editJob = (input, extra = {}) => ({
  id: 'team',
  isEdit: true,
  password: '',
  origins: ['https://a.example.com/*', 'https://c.example.com/*'],
  known: [team],
  attempt: (profiles, paused) => editProfile(profiles, 'team', input, { paused }),
  ...extra,
});
const addJob = (input, extra = {}) => ({
  id: input.id,
  isEdit: false,
  password: '',
  origins: ['https://new.example.com/*'],
  known: [team],
  attempt: (profiles, paused) => addProfile(profiles, input, { paused }),
  ...extra,
});
const newHosts = { label: 'Team', username: 'u', hosts: ['a.example.com', 'c.example.com'] };
const fresh = { id: 'fresh', label: 'Fresh', username: 'f', hosts: ['new.example.com'] };

test('a typed password is stored while the profile is paused with its new hosts, then it resumes', async () => {
  const { deps, calls, stored } = fakes();
  const outcome = await saveProfile(editJob(newHosts, { password: 'new-pw' }), deps);
  assert.deepEqual(outcome, { saved: true, label: 'Team', paused: null, problem: null, unreleased: [] });
  const during = calls.set[0].profile;
  assert.equal(during.paused, 'saving');
  assert.deepEqual(during.extraHosts, ['a.example.com', 'c.example.com']);
  assert.deepEqual([stored()[0].paused, stored()[0].rev], [null, 3]);
  assert.deepEqual(calls.forgot, ['team']);
  assert.deepEqual(calls.removed, ['https://b.example.com/*'], 'access the edit dropped is given back');
});

test('a failed password save leaves the profile paused and says why', async () => {
  const { deps, stored } = fakes({ failSet: new HostError('timeout') });
  const outcome = await saveProfile(editJob(newHosts, { password: 'new-pw' }), deps);
  assert.equal(outcome.saved, true);
  assert.equal(outcome.paused, 'saving');
  assert.equal(outcome.problem.kind, 'timeout');
  assert.equal(stored()[0].paused, 'saving');
});

test('a failed resume leaves the profile paused', async () => {
  const { deps, stored } = fakes({ failSave: (n) => n === 2 });
  const outcome = await saveProfile(editJob(newHosts, { password: 'new-pw' }), deps);
  assert.equal(outcome.paused, 'saving');
  assert.match(outcome.problem.message, /QUOTA/);
  assert.equal(stored()[0].paused, 'saving');
});

test('an edit without a password keeps the stored password and any pause, and asks the host nothing', async () => {
  const { deps, calls, stored } = fakes({ profiles: [{ ...team, paused: PAUSE.confirmStored }] });
  const outcome = await saveProfile(editJob(newHosts), deps);
  assert.equal(outcome.paused, 'confirm-stored');
  assert.equal(stored()[0].paused, 'confirm-stored');
  assert.deepEqual([calls.has, calls.set], [[], []]);
});

test('a new profile starts paused when a password may already be stored under its ID', async () => {
  for (const [has, paused] of [
    [async () => true, 'confirm-stored'],
    [async () => { throw new HostError('host-missing'); }, 'confirm-stored'],
    [async () => false, null],
  ]) {
    const { deps, calls, stored } = fakes({ has });
    const outcome = await saveProfile(addJob(fresh), deps);
    assert.equal(outcome.paused, paused);
    assert.equal(stored()[1].paused, paused);
    assert.deepEqual(calls.has, ['fresh']);
  }
});

test('a new profile with a typed password replaces any stored one without asking first', async () => {
  const { deps, calls, stored } = fakes({ has: async () => true });
  const outcome = await saveProfile(addJob(fresh, { password: 'pw' }), deps);
  assert.equal(outcome.paused, null);
  assert.deepEqual(calls.has, []);
  assert.equal(calls.set[0].profile.paused, 'saving');
  assert.equal(stored()[1].paused, null);
});

test('field errors and a closed dialog save nothing and give back what was granted', async () => {
  const clash = fakes({ profiles: [team, { ...team, id: 'other', extraHosts: ['c.example.com'] }] });
  const errors = await saveProfile(editJob(newHosts), clash.deps);
  assert.equal(errors.saved, false);
  assert.match(errors.errors.hosts, /is in both/);
  assert.deepEqual(clash.calls.removed, [], 'both requested origins are still needed by stored profiles');
  const closed = fakes();
  assert.deepEqual(await saveProfile(addJob(fresh), { ...closed.deps, abandoned: () => true }), { saved: false, abandoned: true });
  assert.equal(closed.calls.saves, 0);
  assert.deepEqual(closed.calls.removed, ['https://new.example.com/*']);
});

test('a storage failure gives back what was granted', async () => {
  const { deps, calls } = fakes({ failSave: () => true });
  const outcome = await saveProfile(addJob(fresh), deps);
  assert.equal(outcome.saved, false);
  assert.match(outcome.error.message, /QUOTA/);
  assert.deepEqual(calls.removed, ['https://new.example.com/*']);
});

test('access that could not be given back is reported', async () => {
  const { deps } = fakes({ removeResult: false });
  const outcome = await saveProfile(editJob(newHosts), deps);
  assert.deepEqual(outcome.unreleased, ['https://b.example.com/*']);
  assert.deepEqual(await releaseUnneeded(deps.permissions, ['https://z.example.com/*'], [team]), ['https://z.example.com/*']);
});

test('setting a password on the card resumes a paused profile', async () => {
  const { deps, stored, calls } = fakes({ profiles: [{ ...team, paused: PAUSE.saving }] });
  await setPassword('team', 'pw', deps);
  assert.equal(stored()[0].paused, null);
  assert.deepEqual(calls.forgot, ['team']);
  const active = fakes();
  await setPassword('team', 'pw', active.deps);
  assert.equal(active.calls.saves, 0, 'an active profile is not rewritten');
});

test('using the stored password resumes the profile', async () => {
  const { deps, stored } = fakes({ profiles: [{ ...team, paused: PAUSE.confirmStored }] });
  await useStoredPassword('team', 1, deps);
  assert.deepEqual([stored()[0].paused, stored()[0].rev], [null, 2]);
});

const changedElsewhere = { message: 'This profile changed in another tab. Reload the page to see it.' };

test('using the stored password leaves a profile paused mid-save alone', async () => {
  const { deps, calls, stored } = fakes({ profiles: [{ ...team, paused: PAUSE.saving }] });
  await assert.rejects(useStoredPassword('team', 1, deps), changedElsewhere);
  assert.equal(stored()[0].paused, 'saving');
  assert.equal(calls.saves, 0);
});

test('using the stored password leaves a profile changed since the card showed it alone', async () => {
  const { deps, calls, stored } = fakes({ profiles: [{ ...team, paused: PAUSE.confirmStored, rev: 2 }] });
  await assert.rejects(useStoredPassword('team', 1, deps), changedElsewhere);
  assert.deepEqual([stored()[0].paused, stored()[0].rev], ['confirm-stored', 2]);
  assert.equal(calls.saves, 0);
});

const preset = (profiles) => validatePreset({ format: 'basic-auth-gateway/preset@1', profiles });

test('an import starts new profiles paused when a password may be stored under their ID', async () => {
  const incoming = preset([
    { id: 'team', label: 'Team', username: 'u', hosts: ['a.example.com'] },
    { id: 'orphan', label: 'Orphan', username: 'o', hosts: ['orphan.example.com'] },
    { id: 'clean', label: 'Clean', username: 'c', hosts: ['clean.example.com'] },
    { id: 'unknown', label: 'Unknown', username: 'x', hosts: ['unknown.example.com'] },
  ]);
  const has = async (id) => {
    if (id === 'unknown') throw new HostError('timeout');
    return id === 'orphan';
  };
  const { deps, calls, stored } = fakes({ has });
  const outcome = await importPreset(incoming, [], { ...deps, known: [team] });
  assert.deepEqual(outcome, { imported: true, paused: ['orphan', 'unknown'], unreleased: [] });
  assert.deepEqual(calls.has, ['orphan', 'clean', 'unknown'], 'only IDs new to this browser, one at a time');
  assert.deepEqual(stored().map((profile) => [profile.id, profile.paused]), [['team', null], ['orphan', 'confirm-stored'], ['clean', null], ['unknown', 'confirm-stored']]);
});

test('an import keeps a save that lands during its look-ups', async () => {
  const incoming = preset([{ id: 'fresh', label: 'Fresh', username: 'f', hosts: ['new.example.com'] }]);
  const newer = { ...team, extraHosts: ['a.example.com'], rev: 3 };
  let landed = false;
  const fake = fakes({
    async has() {
      if (!landed) await fake.deps.state.saveProfiles([newer]);
      landed = true;
      return false;
    },
  });
  const outcome = await importPreset(incoming, [], { ...fake.deps, known: [team] });
  assert.deepEqual(outcome, { imported: true, paused: [], unreleased: [] });
  assert.deepEqual(fake.stored()[0], newer, 'the newer save keeps its hosts and its rev');
  assert.deepEqual(fake.stored().map((profile) => profile.id), ['team', 'fresh']);
});

test('a failed import gives back what it was granted that stored profiles do not need', async () => {
  const incoming = preset([{ id: 'fresh', label: 'Fresh', username: 'f', hosts: ['new.example.com'] }]);
  const { deps, calls } = fakes({ failSave: () => true });
  const outcome = await importPreset(incoming, ['https://a.example.com/*', 'https://new.example.com/*'], { ...deps, known: [team] });
  assert.equal(outcome.imported, false);
  assert.match(outcome.error.message, /QUOTA/);
  assert.deepEqual(calls.removed, ['https://new.example.com/*']);
});

test('stored credentials are looked up one at a time', async () => {
  let running = 0;
  let most = 0;
  const host = {
    async has(id) {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setImmediate(resolve));
      running -= 1;
      if (id === 'b') throw new HostError('timeout');
      return id === 'a';
    },
  };
  assert.deepEqual([...(await storedCredentials(host, ['a', 'b', 'c']))], [['a', true], ['b', null], ['c', false]]);
  assert.equal(most, 1);
});

test('startup removes host access that no stored profile needs', async () => {
  const removed = [];
  const permissions = {
    getAll: async () => ({ origins: ['https://a.example.com/*', 'https://stale.example.org/*', 'https://*.old.example.net/*'] }),
    remove: async ({ origins }) => {
      removed.push(...origins);
      return true;
    },
  };
  const extra = await reconcileGrants({ permissions, loadProfiles: async () => [team] });
  assert.deepEqual(extra, ['https://stale.example.org/*', 'https://*.old.example.net/*']);
  assert.deepEqual(removed, extra);
  removed.length = 0;
  await reconcileGrants({ permissions: { ...permissions, getAll: async () => ({ origins: ['https://a.example.com/*'] }) }, loadProfiles: async () => [team] });
  assert.deepEqual(removed, [], 'nothing to remove makes no call');
});

test('a profile reports the hosts the browser gives no access to', async () => {
  const profile = { ...team, extraHosts: ['*.dev.example.com', 'b.example.com'] };
  const granting = (...granted) => ({ contains: async ({ origins }) => origins.every((origin) => granted.includes(origin)) });
  const [wildcard, exact] = ['https://*.dev.example.com/*', 'https://b.example.com/*'];
  assert.deepEqual(await missingOrigins(granting(), profile), [wildcard, exact]);
  assert.deepEqual(await missingOrigins(granting(wildcard), profile), [exact]);
  assert.deepEqual(await missingOrigins(granting(wildcard, exact), profile), []);
});

test('a browser that cannot say is not reported as missing access', async () => {
  const permissions = { contains: async () => { throw new Error('no answer'); } };
  assert.deepEqual(await missingOrigins(permissions, team), []);
});
