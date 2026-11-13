// Preset import: strict validation, then a merge that keeps the hosts a user added.
import { originPattern, parseRule, rulesOf } from './match.js';

export const PRESET_FORMAT = 'basic-auth-gateway/preset@1';
export const PROFILE_ID = /^[a-z0-9-]{1,64}$/;

export class PresetError extends Error {}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function findPasswordKey(value, path) {
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const hit = findPasswordKey(item, `${path}[${index}]`);
      if (hit) return hit;
    }
  } else if (isObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      const here = path ? `${path}.${key}` : key;
      if (key.toLowerCase() === 'password') return here;
      const hit = findPasswordKey(item, here);
      if (hit) return hit;
    }
  }
  return null;
}

function rejectUnknownKeys(object, allowed, where) {
  const unknown = Object.keys(object).find((key) => !allowed.includes(key));
  if (unknown) throw new PresetError(`${where} has an unknown key "${unknown}"`);
}

export function validatePreset(data) {
  const passwordAt = findPasswordKey(data, '');
  if (passwordAt) throw new PresetError(`Presets never carry passwords: remove "${passwordAt}"`);
  if (!isObject(data)) throw new PresetError('The file is not a preset');
  rejectUnknownKeys(data, ['format', 'profiles'], 'The preset');
  if (data.format !== PRESET_FORMAT) throw new PresetError(`Unsupported format: expected "${PRESET_FORMAT}"`);
  if (!Array.isArray(data.profiles) || data.profiles.length === 0) throw new PresetError('The preset has no profiles');
  const ids = new Set();
  const owners = new Map();
  return data.profiles.map((profile, index) => {
    const where = `profiles[${index}]`;
    if (!isObject(profile)) throw new PresetError(`${where} is not an object`);
    rejectUnknownKeys(profile, ['id', 'label', 'username', 'hosts'], where);
    const { id, label, username, hosts } = profile;
    if (typeof id !== 'string' || !PROFILE_ID.test(id)) {
      throw new PresetError(`${where}.id must be 1–64 characters of a-z, 0-9 and -`);
    }
    if (ids.has(id)) throw new PresetError(`Profile id "${id}" appears twice`);
    ids.add(id);
    if (typeof label !== 'string' || !label.trim() || label.trim().length > 100) {
      throw new PresetError(`${where}.label must be 1–100 characters`);
    }
    if (typeof username !== 'string' || !username || username.includes(':')) {
      throw new PresetError(`${where}.username must be non-empty and contain no ":"`);
    }
    if (!Array.isArray(hosts) || hosts.length === 0) throw new PresetError(`${where}.hosts must list at least one host`);
    const rules = [];
    for (const raw of hosts) {
      let parsed;
      try {
        parsed = parseRule(raw);
      } catch (error) {
        throw new PresetError(`${where}.hosts: ${error.message}`);
      }
      const owner = owners.get(parsed.rule);
      if (owner && owner !== id) throw new PresetError(`"${parsed.rule}" is in both "${owner}" and "${id}"`);
      owners.set(parsed.rule, id);
      if (!rules.includes(parsed.rule)) rules.push(parsed.rule);
    }
    return { id, label: label.trim(), username, hosts: rules };
  });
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

export function mergePreset(stored, incoming) {
  const result = stored.map((profile) => ({ ...profile, extraHosts: [...profile.extraHosts] }));
  for (const preset of incoming) {
    const existing = result.find((profile) => profile.id === preset.id);
    if (existing) {
      Object.assign(existing, { label: preset.label, username: preset.username, presetHosts: preset.hosts });
      existing.extraHosts = existing.extraHosts.filter((rule) => !preset.hosts.includes(rule));
    } else {
      result.push({ id: preset.id, label: preset.label, username: preset.username, presetHosts: preset.hosts, extraHosts: [] });
    }
  }
  assertRulesUnique(result);
  return result;
}

export function addExtraHost(profiles, id, raw) {
  const { rule } = parseRule(raw);
  const result = profiles.map((profile) =>
    profile.id !== id || rulesOf(profile).includes(rule) ? profile : { ...profile, extraHosts: [...profile.extraHosts, rule] },
  );
  assertRulesUnique(result);
  return { profiles: result, rule };
}

export function removeExtraHost(profiles, id, rule) {
  return profiles.map((profile) =>
    profile.id === id ? { ...profile, extraHosts: profile.extraHosts.filter((r) => r !== rule) } : profile,
  );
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
