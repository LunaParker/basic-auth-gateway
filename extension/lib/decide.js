// First challenge for a covered https host: answer. A second one for the same request means
// the server refused the password, so cancel and let the 401 page show.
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
  if (answered.has(details.requestId)) return { action: 'cancel', profile, host };
  return { action: 'answer', profile, host };
}
