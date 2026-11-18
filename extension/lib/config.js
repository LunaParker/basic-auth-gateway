// Profiles from presets or the options page's dialog: one set of field rules, then merges that keep the hosts a user added.
import { originPattern, parseRule, rulesOf } from './match.js';

export const PRESET_FORMAT = 'basic-auth-gateway/preset@1';
export const PROFILE_ID = /^[a-z0-9-]{1,64}$/;
export const LIMITS = { fileBytes: 256 * 1024, profiles: 100, hosts: 200, username: 256, depth: 8 };
// A paused profile answers nothing: its password is mid-save, or one stored earlier awaits the user's say-so.
export const PAUSE = { saving: 'saving', confirmStored: 'confirm-stored' };

export class PresetError extends Error {}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const nextRev = (profile) => (profile.rev ?? 0) + 1;

function findPasswordKey(value, path, depth = 0) {
  if (depth > LIMITS.depth) throw new PresetError('The preset is nested too deeply');
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const hit = findPasswordKey(item, `${path}[${index}]`, depth + 1);
      if (hit) return hit;
    }
  } else if (isObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      const here = path ? `${path}.${key}` : key;
      if (key.toLowerCase() === 'password') return here;
      const hit = findPasswordKey(item, here, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

function rejectUnknownKeys(object, allowed, where) {
  const unknown = Object.keys(object).filter((key) => !allowed.includes(key));
  if (unknown.length) throw new PresetError(`${where} has an unknown key "${unknown[0]}"`);
}

export function validatePreset(data) {
  const passwordAt = findPasswordKey(data, '');
  if (passwordAt) throw new PresetError(`Presets never carry passwords: remove "${passwordAt}"`);
  if (!isObject(data)) throw new PresetError('The file is not a preset');
  rejectUnknownKeys(data, ['format', 'profiles'], 'The preset');
  if (data.format !== PRESET_FORMAT) throw new PresetError(`Unsupported format: expected "${PRESET_FORMAT}"`);
  if (!Array.isArray(data.profiles) || data.profiles.length === 0) throw new PresetError('The preset has no profiles');
  if (data.profiles.length > LIMITS.profiles) throw new PresetError(`The preset has more than ${LIMITS.profiles} profiles`);
  const ids = new Set();
  const owners = new Map();
  return data.profiles.map((profile, index) => {
    const where = `profiles[${index}]`;
    if (!isObject(profile)) throw new PresetError(`${where} is not an object`);
    rejectUnknownKeys(profile, ['id', 'label', 'username', 'hosts'], where);
    const { profile: checked, errors } = checkProfile(profile, (field) => `${where}.${field}`);
    const first = FIELDS.find((field) => errors[field]);
    if (first) throw new PresetError(errors[first]);
    if (ids.has(checked.id)) throw new PresetError(`Profile id "${checked.id}" appears twice`);
    ids.add(checked.id);
    for (const rule of checked.hosts) {
      const owner = owners.get(rule);
      if (owner && owner !== checked.id) throw new PresetError(`"${rule}" is in both "${owner}" and "${checked.id}"`);
      owners.set(rule, checked.id);
    }
    return checked;
  });
}

const FIELDS = ['id', 'label', 'username', 'hosts'];

// Checks one profile's fields. Presets name each field in the message; the dialog shows it under the field unnamed.
export function checkProfile({ id, label, username, hosts }, name = () => '') {
  const lead = (field, rest) => (name(field) ? `${name(field)} ${rest}` : rest[0].toUpperCase() + rest.slice(1));
  const errors = {};
  if (typeof id !== 'string' || !PROFILE_ID.test(id)) errors.id = lead('id', 'must be 1–64 characters of a-z, 0-9 and -');
  if (typeof label !== 'string' || !label.trim() || label.trim().length > 100) {
    errors.label = lead('label', 'must be 1–100 characters');
  }
  if (typeof username !== 'string' || !username || username.length > LIMITS.username || username.includes(':')) {
    errors.username = lead('username', `must be 1–${LIMITS.username} characters and contain no ":"`);
  }
  const rules = new Set();
  if (!Array.isArray(hosts) || hosts.length === 0) {
    errors.hosts = lead('hosts', 'must list at least one host');
  } else if (hosts.length > LIMITS.hosts) {
    errors.hosts = lead('hosts', `must list at most ${LIMITS.hosts} hosts`);
  } else {
    for (const raw of hosts) {
      try {
        rules.add(parseRule(raw).rule);
      } catch (error) {
        errors.hosts = name('hosts') ? `${name('hosts')}: ${error.message}` : error.message;
        break;
      }
    }
  }
  if (Object.keys(errors).length) return { profile: null, errors };
  return { profile: { id, label: label.trim(), username, hosts: [...rules] }, errors };
}

function hostsError(profiles) {
  try {
    assertRulesUnique(profiles);
    return null;
  } catch (error) {
    return `${error.message}. A host can belong to only one profile.`;
  }
}

export function addProfile(stored, input, { paused = null } = {}) {
  const { profile, errors } = checkProfile(input);
  if (!profile) return { profiles: null, errors };
  if (stored.some((existing) => existing.id === profile.id)) {
    return { profiles: null, errors: { id: 'Another profile already uses this ID. Choose a different one, or edit that profile.' } };
  }
  const { hosts, ...rest } = profile;
  const profiles = [...stored, { ...rest, presetHosts: [], extraHosts: hosts, rev: 1, paused }];
  const clash = hostsError(profiles);
  return clash ? { profiles: null, errors: { hosts: clash } } : { profiles, errors: {} };
}

// The ID never changes on edit; kept hosts stay where they were, new ones count as added.
export function editProfile(stored, id, input, { paused } = {}) {
  const existing = stored.find((profile) => profile.id === id);
  if (!existing) throw new Error(`No profile with the ID "${id}"`);
  const { profile, errors } = checkProfile({ ...input, id });
  if (!profile) return { profiles: null, errors };
  const presetHosts = existing.presetHosts.filter((rule) => profile.hosts.includes(rule));
  const extraHosts = profile.hosts.filter((rule) => !presetHosts.includes(rule));
  const edited = {
    id,
    label: profile.label,
    username: profile.username,
    presetHosts,
    extraHosts,
    rev: nextRev(existing),
    paused: paused === undefined ? (existing.paused ?? null) : paused,
  };
  const profiles = stored.map((other) => (other.id === id ? edited : other));
  const clash = hostsError(profiles);
  return clash ? { profiles: null, errors: { hosts: clash } } : { profiles, errors: {} };
}

// What an import would change per profile. A host the profile already covers, in either list, is not new.
export function describeImport(stored, incoming) {
  return incoming.map((profile) => {
    const existing = stored.find((candidate) => candidate.id === profile.id);
    if (!existing) return { profile, isNew: true, added: profile.hosts, dropped: [], userChanged: false };
    const covered = rulesOf(existing);
    return {
      profile,
      isNew: false,
      added: profile.hosts.filter((rule) => !covered.includes(rule)),
      dropped: existing.presetHosts.filter((rule) => !profile.hosts.includes(rule)),
      userChanged: existing.username !== profile.username,
      previousUser: existing.username,
    };
  });
}

export function exportPreset(profiles) {
  return {
    format: PRESET_FORMAT,
    profiles: profiles.map((profile) => ({ id: profile.id, label: profile.label, username: profile.username, hosts: rulesOf(profile) })),
  };
}

export function slugify(text) {
  const slug = String(text)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.slice(0, 64).replace(/-+$/, '');
}

export function splitHosts(text) {
  return String(text).split(/[\s,]+/).filter(Boolean);
}

export function assertRulesUnique(profiles) {
  const owners = new Map();
  for (const profile of profiles) {
    for (const rule of rulesOf(profile)) {
      const owner = owners.get(rule);
      if (owner && owner !== profile.id) throw new PresetError(`"${rule}" is in both "${owner}" and "${profile.id}"`);
      owners.set(rule, profile.id);
    }
  }
}

// Profiles new to this browser start paused when their ID is in `pausedIds`; existing ones keep their state.
export function mergePreset(stored, incoming, { pausedIds = new Set() } = {}) {
  const result = stored.map((profile) => ({ ...profile, extraHosts: [...profile.extraHosts] }));
  for (const preset of incoming) {
    const existing = result.find((profile) => profile.id === preset.id);
    if (existing) {
      Object.assign(existing, {
        label: preset.label,
        username: preset.username,
        presetHosts: preset.hosts,
        extraHosts: existing.extraHosts.filter((rule) => !preset.hosts.includes(rule)),
        rev: nextRev(existing),
        paused: existing.paused ?? null,
      });
    } else {
      result.push({
        id: preset.id,
        label: preset.label,
        username: preset.username,
        presetHosts: preset.hosts,
        extraHosts: [],
        rev: 1,
        paused: pausedIds.has(preset.id) ? PAUSE.confirmStored : null,
      });
    }
  }
  assertRulesUnique(result);
  return result;
}

export function pauseProfile(profiles, id, reason) {
  return profiles.map((profile) => (profile.id === id ? { ...profile, paused: reason, rev: nextRev(profile) } : profile));
}

export function resumeProfile(profiles, id) {
  return profiles.map((profile) => (profile.id === id ? { ...profile, paused: null, rev: nextRev(profile) } : profile));
}

export function removeProfile(profiles, id) {
  return profiles.filter((profile) => profile.id !== id);
}

export function originsFor(profiles) {
  return [...new Set(profiles.flatMap((profile) => rulesOf(profile).map((rule) => originPattern(parseRule(rule)))))];
}

// Origins granted for `before` that nothing in `after` still needs.
export function originsToRelease(before, after) {
  const keep = new Set(originsFor(after));
  return originsFor(before).filter((origin) => !keep.has(origin));
}
