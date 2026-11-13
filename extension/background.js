// Wires auth challenges to the native host; every decision lives in lib/.
import { CLEAR, badgeFor } from './lib/badge.js';
import { createChallenges } from './lib/challenges.js';
import { createHostClient } from './lib/host.js';
import { createState } from './lib/state.js';

const FILTER = { urls: ['https://*/*'] };
const BADGE_COLOUR = '#b3261e';

const host = createHostClient({ send: (name, message) => chrome.runtime.sendNativeMessage(name, message) });
const state = createState(chrome.storage.local);
const challenges = createChallenges({ getPassword: (profileId) => host.getPassword(profileId) });

async function showBadge({ text, title }) {
  if (text) await chrome.action.setBadgeBackgroundColor({ color: BADGE_COLOUR });
  await chrome.action.setBadgeText({ text });
  await chrome.action.setTitle({ title });
}

async function report(event, profiles) {
  const label = profiles.find((profile) => profile.id === event.profileId)?.label;
  if (event.type === 'refused') await state.recordRefusal(event.profileId, event.host, Date.now());
  await showBadge(badgeFor(event, label));
}

async function respond(details) {
  const profiles = await state.profiles();
  const { response, event } = await challenges.handle(details, profiles);
  if (event) report(event, profiles).catch(() => {});
  return response;
}

chrome.webRequest.onAuthRequired.addListener(
  (details, callback) => {
    respond(details).then(callback, () => callback({}));
  },
  FILTER,
  ['asyncBlocking'],
);

chrome.webRequest.onCompleted.addListener((details) => {
  const worked = challenges.finished(details.requestId, details.statusCode);
  if (!worked.length) return;
  showBadge(CLEAR).catch(() => {});
  for (const profileId of worked) state.forgetRefusal(profileId).catch(() => {});
}, FILTER);

chrome.webRequest.onErrorOccurred.addListener((details) => {
  challenges.forget(details.requestId);
}, FILTER);

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
