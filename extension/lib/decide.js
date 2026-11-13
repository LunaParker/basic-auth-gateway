// First challenge from a covered https host in a request: answer. A repeat from the same host
// means the password was refused, so cancel; a redirect to another covered host is answered.
import { findProfile } from './match.js';

export function decide(details, profiles, answered) {
  if (details.isProxy) return { action: 'pass', reason: 'proxy' };
  let url;
  try {
    url = new URL(details.url);
  } catch {
    return { action: 'pass', reason: 'bad-url' };
  }
  if (url.protocol !== 'https:') return { action: 'pass', reason: 'not-https' };
  const host = url.hostname.toLowerCase();
  const profile = findProfile(profiles, host);
  if (!profile) return { action: 'pass', reason: 'no-profile' };
  if (answered.get(details.requestId)?.hosts.has(host)) return { action: 'cancel', profile, host };
  return { action: 'answer', profile, host };
}
