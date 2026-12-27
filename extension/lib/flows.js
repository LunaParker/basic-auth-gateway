// The options page's save and import sequences, after the permission prompt. Storage, the host and
// permissions are passed in.
import { PAUSE, mergePreset, originsFor, originsToRelease, resumeProfile } from './config.js';

// True or false from the host, or null when it can't say.
async function storedCredential(host, id) {
  try {
    return await host.has(id);
  } catch {
    return null;
  }
}

// One at a time: each call starts a host process.
export async function storedCredentials(host, ids) {
  const found = new Map();
  for (const id of ids) found.set(id, await storedCredential(host, id));
  return found;
}

// Resolves to the origins that could not be given back.
async function release(permissions, origins) {
  if (!origins.length) return [];
  try {
    return (await permissions.remove({ origins })) === false ? origins : [];
  } catch {
    return origins;
  }
}

export function releaseUnneeded(permissions, origins, profiles) {
  const needed = new Set(originsFor(profiles));
  return release(permissions, origins.filter((origin) => !needed.has(origin)));
}

export async function setPassword(id, password, { state, host }) {
  await host.setPassword(id, password);
  const profiles = await state.profiles();
  if (profiles.find((profile) => profile.id === id)?.paused) await state.saveProfiles(resumeProfile(profiles, id));
  await state.forgetRefusal(id).catch(() => {});
}

// Resumes only a profile still awaiting the user's say-so, at the revision the card showed.
export async function useStoredPassword(id, rev, { state }) {
  const profiles = await state.profiles();
  const profile = profiles.find((candidate) => candidate.id === id);
  if (profile?.paused !== PAUSE.confirmStored || (profile.rev ?? 0) !== rev) {
    throw new Error('This profile changed in another tab. Reload the page to see it.');
  }
  await state.saveProfiles(resumeProfile(profiles, id));
}

// undefined keeps an edited profile's current pause.
async function pauseFor(job, host) {
  if (job.password) return PAUSE.saving;
  if (job.isEdit) return undefined;
  return (await storedCredential(host, job.id)) === false ? null : PAUSE.confirmStored;
}

// A typed password is stored while the profile is paused, so its new hosts never get the old one.
// A failure after the profile is stored leaves it paused and comes back as `problem`.
export async function saveProfile(job, { state, host, permissions, abandoned = () => false }) {
  let stored = job.known;
  let result;
  try {
    const paused = await pauseFor(job, host);
    stored = await state.profiles();
    result = abandoned() ? null : job.attempt(stored, paused);
    if (!result?.profiles) {
      await releaseUnneeded(permissions, job.origins, stored);
      return result ? { saved: false, errors: result.errors } : { saved: false, abandoned: true };
    }
    await state.saveProfiles(result.profiles);
  } catch (error) {
    await releaseUnneeded(permissions, job.origins, stored);
    return { saved: false, error };
  }
  const profile = result.profiles.find((candidate) => candidate.id === job.id);
  const outcome = {
    saved: true,
    label: profile.label,
    paused: profile.paused,
    problem: null,
    unreleased: await release(permissions, originsToRelease(stored, result.profiles)),
  };
  if (job.password) {
    try {
      await setPassword(job.id, job.password, { state, host });
      outcome.paused = null;
    } catch (error) {
      outcome.problem = error;
    }
  }
  return outcome;
}

const newIds = (incoming, stored) => incoming.map((profile) => profile.id).filter((id) => !stored.some((profile) => profile.id === id));

// Profiles new to this browser start paused when a password may already be stored under their ID.
// It merges into profiles read after the look-ups, so a save made meanwhile survives.
export async function importPreset(incoming, origins, { state, host, permissions, known }) {
  let current = known;
  try {
    current = await state.profiles();
    const found = await storedCredentials(host, newIds(incoming, current));
    current = await state.profiles();
    const pausedIds = new Set(newIds(incoming, current).filter((id) => found.get(id) !== false));
    const merged = mergePreset(current, incoming, { pausedIds });
    await state.saveProfiles(merged);
    return { imported: true, paused: [...pausedIds], unreleased: await release(permissions, originsToRelease(current, merged)) };
  } catch (error) {
    return { imported: false, error, unreleased: await releaseUnneeded(permissions, origins, current) };
  }
}

// Removes host access no stored profile needs. Run it only when no options page can be mid-save.
export async function reconcileGrants({ permissions, loadProfiles }) {
  const { origins = [] } = await permissions.getAll();
  const needed = new Set(originsFor(await loadProfiles()));
  const extra = origins.filter((origin) => !needed.has(origin));
  if (extra.length) await permissions.remove({ origins: extra });
  return extra;
}

// Hosts of this profile the browser won't let the extension work on. Moving to another computer or turning
// site access off leaves a profile without it, and then no login request ever reaches the extension.
export async function missingOrigins(permissions, profile) {
  const origins = originsFor([profile]);
  try {
    const allowed = await Promise.all(origins.map((origin) => permissions.contains({ origins: [origin] })));
    return origins.filter((_origin, index) => !allowed[index]);
  } catch {
    return [];
  }
}
