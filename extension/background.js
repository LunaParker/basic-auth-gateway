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

function onAuthRequired(details, callback) {
  respond(details).then(callback, () => callback({}));
}

function onCompleted(details) {
  challenges
    .finished(details.requestId, details.statusCode)
    .then((worked) => {
      if (!worked.length) return;
      showBadge(CLEAR).catch(() => {});
      for (const profileId of worked) state.forgetRefusal(profileId).catch(() => {});
    })
    .catch(() => {});
}

function onErrorOccurred(details) {
  challenges.forget(details.requestId).catch(() => {});
}

function listen() {
  chrome.webRequest.onAuthRequired.addListener(onAuthRequired, FILTER, ['asyncBlocking']);
  chrome.webRequest.onCompleted.addListener(onCompleted, FILTER);
  chrome.webRequest.onErrorOccurred.addListener(onErrorOccurred, FILTER);
}
listen();

// The browser refuses webRequest listeners while the extension has no host access, as on a fresh install,
// and never retries them, so the first grant after such a start registers them again.
const startedWithoutAccess = chrome.permissions.getAll().then(({ origins = [] }) => !origins.length, () => false);
let relistened = false;
chrome.permissions.onAdded.addListener(async ({ origins = [] }) => {
  if (!origins.length || !(await startedWithoutAccess) || relistened) return;
  relistened = true;
  chrome.webRequest.onAuthRequired.removeListener(onAuthRequired);
  chrome.webRequest.onCompleted.removeListener(onCompleted);
  chrome.webRequest.onErrorOccurred.removeListener(onErrorOccurred);
  listen();
});

// Only when no options page can be mid-save: browser start, and install or update.
const reconcile = () => reconcileGrants({ permissions: chrome.permissions, loadProfiles: () => state.profiles() }).catch(() => {});
chrome.runtime.onStartup.addListener(reconcile);
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await reconcile();
  if (reason === 'install') chrome.runtime.openOptionsPage();
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
