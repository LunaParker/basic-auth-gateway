// First Basic challenge from a covered https host in a request: answer. A repeat from the same host
// means the password was refused, so cancel; a redirect to another covered host is answered.
import { findProfile, normalizeHost } from './match.js';

const NAVIGATION_METHODS = new Set(['GET', 'HEAD']);

// Only what the user could have asked for: no initiator, an https page an active profile covers, or a top-level GET or HEAD.
function fromUser(details, profiles) {
  if (details.initiator === undefined) return true;
  if (details.type === 'main_frame' && NAVIGATION_METHODS.has(String(details.method).toUpperCase())) return true;
  let origin;
  try {
    origin = new URL(details.initiator);
  } catch {
    return false;
  }
  const owner = findProfile(profiles, origin.hostname);
  return origin.protocol === 'https:' && owner !== null && !owner.paused;
}

// This host's state in the request's record: 'pending', 'answered', or null when it has none.
function seen(answered, requestId, host) {
  const hosts = Object.hasOwn(answered, requestId) ? answered[requestId].hosts : {};
  return Object.hasOwn(hosts, host) ? hosts[host].state : null;
}

export function decide(details, profiles, answered) {
  if (details.isProxy) return { action: 'pass', reason: 'proxy' };
  let url;
  try {
    url = new URL(details.url);
  } catch {
    return { action: 'pass', reason: 'bad-url' };
  }
  if (url.protocol !== 'https:') return { action: 'pass', reason: 'not-https' };
  if (String(details.scheme).toLowerCase() !== 'basic') return { action: 'pass', reason: 'not-basic' };
  const host = normalizeHost(url.hostname);
  const profile = findProfile(profiles, host);
  if (!profile) return { action: 'pass', reason: 'no-profile' };
  if (!fromUser(details, profiles)) return { action: 'pass', reason: 'cross-site' };
  if (profile.paused) return { action: 'pass', reason: 'paused', profile, host };
  const state = seen(answered, details.requestId, host);
  if (state === 'pending') return { action: 'pass', reason: 'pending' };
  if (state) return { action: 'cancel', profile, host };
  return { action: 'answer', profile, host };
}
