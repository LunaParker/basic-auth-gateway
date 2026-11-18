// Wires auth challenges to the native host; every decision lives in lib/.
import { CLEAR, badgeFor } from './lib/badge.js';
import { createChallenges } from './lib/challenges.js';
import { reconcileGrants } from './lib/flows.js';
import { createHostClient } from './lib/host.js';
import { createAnsweredStore, createState } from './lib/state.js';

const FILTER = { urls: ['https://*/*'] };
const BADGE_COLOUR = '#b3261e';

const host = createHostClient({ send: (name, message) => chrome.runtime.sendNativeMessage(name, message) });
const state = createState(chrome.storage.local);
const challenges = createChallenges({
  getPassword: (profileId) => host.getPassword(profileId),
  loadProfiles: () => state.profiles(),
  store: createAnsweredStore(chrome.storage.session),
});

async function showBadge({ text, title }) {
  if (text) await chrome.action.setBadgeBackgroundColor({ color: BADGE_COLOUR });
  await chrome.action.setBadgeText({ text });
  await chrome.action.setTitle({ title });
}

async function report(event) {
  const profiles = await state.profiles();
  const label = profiles.find((profile) => profile.id === event.profileId)?.label;
  if (event.type === 'refused') await state.recordRefusal(event.profileId, event.host, Date.now());
  await showBadge(badgeFor(event, label));
}

async function respond(details) {
  const { response, event } = await challenges.handle(details);
  if (event) report(event).catch(() => {});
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
  challenges
    .finished(details.requestId, details.statusCode)
    .then((worked) => {
      if (!worked.length) return;
      showBadge(CLEAR).catch(() => {});
      for (const profileId of worked) state.forgetRefusal(profileId).catch(() => {});
    })
    .catch(() => {});
}, FILTER);

chrome.webRequest.onErrorOccurred.addListener((details) => {
  challenges.forget(details.requestId).catch(() => {});
}, FILTER);

// Only when no options page can be mid-save: browser start, and install or update.
const reconcile = () => reconcileGrants({ permissions: chrome.permissions, loadProfiles: () => state.profiles() }).catch(() => {});
chrome.runtime.onStartup.addListener(reconcile);
chrome.runtime.onInstalled.addListener(reconcile);

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
