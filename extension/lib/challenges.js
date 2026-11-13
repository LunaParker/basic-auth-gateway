// Remembers answered requests and shares one host call between simultaneous challenges for a profile.
import { decide } from './decide.js';

export const ANSWERED_TTL_MS = 2 * 60 * 1000;

export function createChallenges({ getPassword, now = Date.now }) {
  const answered = new Map();
  const inFlight = new Map();

  function prune() {
    const cutoff = now() - ANSWERED_TTL_MS;
    for (const [requestId, entry] of answered) if (entry.at < cutoff) answered.delete(requestId);
  }

  function passwordFor(profileId) {
    let pending = inFlight.get(profileId);
    if (!pending) {
      pending = Promise.resolve()
        .then(() => getPassword(profileId))
        .finally(() => inFlight.delete(profileId));
      inFlight.set(profileId, pending);
    }
    return pending;
  }

  // Resolves to { response, event }: the response goes to the browser, the event to the badge.
  async function handle(details, profiles) {
    prune();
    const decision = decide(details, profiles, answered);
    if (decision.action === 'pass') return { response: {}, event: null };
    const { profile, host } = decision;
    if (decision.action === 'cancel') {
      answered.delete(details.requestId);
      return { response: { cancel: true }, event: { type: 'refused', profileId: profile.id, host } };
    }
    const result = await passwordFor(profile.id);
    if (!result.ok) return { response: {}, event: { type: result.reason, profileId: profile.id, host } };
    answered.set(details.requestId, { at: now(), profileId: profile.id });
    return { response: { authCredentials: { username: profile.username, password: result.password } }, event: null };
  }

  // True when a request we answered finished without a 401, so the password worked.
  function finished(requestId, statusCode) {
    const entry = answered.get(requestId);
    answered.delete(requestId);
    return Boolean(entry) && statusCode !== 401;
  }

  return { handle, finished, forget: (requestId) => answered.delete(requestId), size: () => answered.size };
}
