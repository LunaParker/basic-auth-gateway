// Answers each covered host at most once per request, with records that outlive a worker restart.
// Simultaneous challenges for one profile revision share one host call.
import { decide } from './decide.js';
import { findProfile } from './match.js';

export const ANSWERED_TTL_MS = 60 * 60 * 1000;

const own = (records, requestId) => (Object.hasOwn(records, requestId) ? records[requestId] : undefined);

export function createChallenges({ getPassword, loadProfiles, store, now = Date.now }) {
  let records = {};
  let writes = Promise.resolve();
  const inFlight = new Map();
  const loaded = store.load().then(
    (stored) => {
      records = stored ?? {};
    },
    () => {},
  );

  function persist() {
    const snapshot = structuredClone(records);
    writes = writes.then(() => store.save(snapshot)).catch(() => {});
    return writes;
  }

  function prune() {
    const cutoff = now() - ANSWERED_TTL_MS;
    for (const [requestId, entry] of Object.entries(records)) if (entry.at < cutoff) delete records[requestId];
  }

  function release(requestId, host) {
    const entry = own(records, requestId);
    if (!entry) return;
    delete entry.hosts[host];
    if (!Object.keys(entry.hosts).length) delete records[requestId];
    persist();
  }

  function passwordFor(profile) {
    const key = `${profile.id}@${profile.rev ?? 0}`;
    let pending = inFlight.get(key);
    if (!pending) {
      pending = Promise.resolve()
        .then(() => getPassword(profile.id))
        .finally(() => inFlight.delete(key));
      inFlight.set(key, pending);
    }
    return pending;
  }

  // The profile must still own the host, at the same revision and unpaused, when the password arrives.
  async function stillCurrent(profile, host) {
    const current = findProfile(await loadProfiles(), host);
    return current?.id === profile.id && (current.rev ?? 0) === (profile.rev ?? 0) && !current.paused;
  }

  // Resolves to { response, event }: the response goes to the browser, the event to the badge.
  async function handle(details) {
    await loaded;
    const profiles = await loadProfiles();
    prune();
    const decision = decide(details, profiles, records);
    if (decision.action === 'pass') {
      const event = decision.reason === 'paused' ? { type: 'paused', profileId: decision.profile.id, host: decision.host } : null;
      return { response: {}, event };
    }
    const { profile, host } = decision;
    if (decision.action === 'cancel') {
      return { response: { cancel: true }, event: { type: 'refused', profileId: profile.id, host } };
    }
    const entry = own(records, details.requestId) ?? { at: now(), hosts: {} };
    records[details.requestId] = entry;
    entry.hosts[host] = { profileId: profile.id, state: 'pending' };
    persist();
    const result = await passwordFor(profile);
    if (!result.ok) {
      release(details.requestId, host);
      return { response: {}, event: { type: result.reason, profileId: profile.id, host } };
    }
    if (!(await stillCurrent(profile, host))) {
      release(details.requestId, host);
      return { response: {}, event: null };
    }
    entry.hosts[host].state = 'answered';
    await persist();
    return { response: { authCredentials: { username: profile.username, password: result.password } }, event: null };
  }

  // Profile ids whose password worked: non-empty once per answered request that finished without a 401.
  async function finished(requestId, statusCode) {
    await loaded;
    const entry = own(records, requestId);
    if (!entry) return [];
    delete records[requestId];
    persist();
    if (statusCode === 401) return [];
    const answered = Object.values(entry.hosts).filter((record) => record.state === 'answered');
    return [...new Set(answered.map((record) => record.profileId))];
  }

  async function forget(requestId) {
    await loaded;
    if (!own(records, requestId)) return;
    delete records[requestId];
    persist();
  }

  return { handle, finished, forget, size: () => Object.keys(records).length };
}
