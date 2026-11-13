// Options page: import presets and manage hosts and passwords. Passwords go straight to the native host.
import {
  addExtraHost,
  mergePreset,
  originsFor,
  originsToRelease,
  removeExtraHost,
  removeProfile,
  validatePreset,
} from '../lib/config.js';
import { createHostClient } from '../lib/host.js';
import { originPattern, parseRule } from '../lib/match.js';
import { createState } from '../lib/state.js';

const host = createHostClient({ send: (name, message) => chrome.runtime.sendNativeMessage(name, message) });
const state = createState(chrome.storage.local);
const $ = (selector, root = document) => root.querySelector(selector);

const HOST_PROBLEMS = {
  'host-missing': 'The native host is not installed. Run "basic-auth-gateway install", then reload this page.',
  'host-forbidden': "The native host does not allow this extension. Reinstall it with this extension's ID.",
  'host-outdated': 'The native host speaks a different protocol version. Install the matching release.',
  timeout: 'The native host did not answer. Check for a Keychain prompt.',
  'host-error': 'The native host reported an error.',
};
const STORES = { 'macos-keychain': 'macOS Keychain', 'windows-credential-manager': 'Windows Credential Manager' };

let pendingImport = null;
let flash = null; // a message for one profile that must survive the next re-render

function say(element, text, tone = 'info') {
  element.textContent = text;
  element.dataset.tone = tone;
}

function problem(error) {
  return HOST_PROBLEMS[error.kind] ?? error.message;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function checkHost() {
  const status = $('#host-status');
  try {
    const hello = await host.hello();
    say(status, `Native host ${hello.version} is connected (${STORES[hello.store] ?? hello.store}).`, 'ok');
    return true;
  } catch (error) {
    say(status, problem(error), 'problem');
    return false;
  }
}

async function passwordState(profileId, hostOk) {
  if (!hostOk) return null;
  try {
    return await host.has(profileId);
  } catch {
    return null;
  }
}

function hostItem(rule, onRemove) {
  const item = el('li');
  item.append(document.createTextNode(rule));
  if (onRemove) {
    const button = el('button', 'link', 'Remove');
    button.type = 'button';
    button.setAttribute('aria-label', `Remove ${rule}`);
    button.addEventListener('click', onRemove);
    item.append(button);
  }
  return item;
}

async function releaseOrigins(before, after) {
  const origins = originsToRelease(before, after);
  if (origins.length) await chrome.permissions.remove({ origins });
}

async function removeHost(profiles, id, rule, message) {
  try {
    const next = removeExtraHost(profiles, id, rule);
    await state.saveProfiles(next);
    await releaseOrigins(profiles, next);
    await render();
  } catch (error) {
    say(message, `Could not remove ${rule}: ${error.message}`, 'problem');
  }
}

async function renderProfile(profile, profiles, refusal, hostOk) {
  const card = $('#profile-template').content.firstElementChild.cloneNode(true);
  const message = $('.foot .message', card);
  const isSet = await passwordState(profile.id, hostOk);
  card.setAttribute('aria-label', profile.label);
  card.dataset.profile = profile.id;
  $('.profile-label', card).textContent = profile.label;
  $('.profile-id', card).textContent = profile.id;
  $('.profile-username', card).textContent = profile.username;
  $('.password-state', card).textContent = isSet === null ? 'Unknown while the host is unavailable' : isSet ? 'Set' : 'Not set';

  const badges = $('.badges', card);
  if (refusal) badges.append(el('span', 'badge bad', 'Refused'));
  if (isSet === false) badges.append(el('span', 'badge bad', 'No password'));

  if (refusal) {
    const when = new Date(refusal.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    const alert = $('.refusal-alert', card);
    alert.hidden = false;
    alert.append('Last refusal: ', el('code', '', refusal.host), `, ${when}. Save a new password to try again.`);
    $('.refusal-fact', card).hidden = true;
  } else {
    $('.refusal', card).textContent = 'None';
  }
  const formMessage = $('.form-message', card);
  if (flash?.profileId === profile.id) say(formMessage, flash.text, flash.tone);

  $('.preset-hosts', card).append(...profile.presetHosts.map((rule) => hostItem(rule)));
  const extras = profile.extraHosts.map((rule) => hostItem(rule, () => removeHost(profiles, profile.id, rule, formMessage)));
  $('.extra-hosts', card).append(...(extras.length ? extras : [el('li', 'empty-item', 'None yet')]));

  $('.password-form', card).addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = $('.password-input', card);
    const value = input.value;
    input.value = '';
    if (!value) return;
    try {
      await host.setPassword(profile.id, value);
    } catch (error) {
      say(formMessage, `Could not save the password: ${problem(error)}`, 'problem');
      return;
    }
    try {
      await state.forgetRefusal(profile.id);
      flash = { profileId: profile.id, text: `Password saved for ${profile.label}.`, tone: 'ok', focus: '.password-input' };
      await render();
    } catch {
      say(formMessage, 'Password saved, but the page could not refresh. Reload it.', 'problem');
    }
  });

  $('.host-form', card).addEventListener('submit', (event) => {
    event.preventDefault();
    let next;
    try {
      next = addExtraHost(profiles, profile.id, $('.host-input', card).value);
    } catch (error) {
      say(formMessage, error.message, 'problem');
      return;
    }
    if (profile.presetHosts.includes(next.rule) || profile.extraHosts.includes(next.rule)) {
      say(formMessage, `${next.rule} is already covered by this profile.`, 'problem');
      return;
    }
    // permissions.request needs the click's user gesture, so it runs before any await.
    chrome.permissions
      .request({ origins: [originPattern(parseRule(next.rule))] })
      .then(async (granted) => {
        if (!granted) return say(formMessage, `Access to ${next.rule} was not granted, so it was not added.`, 'problem');
        await state.saveProfiles(next.profiles);
        flash = { profileId: profile.id, text: `Added ${next.rule}.`, tone: 'ok', focus: '.host-input' };
        await render();
      })
      .catch((error) => say(formMessage, error.message, 'problem'));
  });

  const remove = $('.remove-profile', card);
  remove.addEventListener('click', async () => {
    if (remove.dataset.armed !== 'true') {
      remove.dataset.armed = 'true';
      remove.textContent = 'Click again to remove';
      setTimeout(() => {
        remove.dataset.armed = 'false';
        remove.textContent = 'Remove profile';
      }, 5000);
      return;
    }
    try {
      await host.deletePassword(profile.id);
    } catch (error) {
      say(message, `Not removed: the stored password could not be deleted. ${problem(error)}`, 'problem');
      return;
    }
    try {
      const next = removeProfile(profiles, profile.id);
      await state.saveProfiles(next);
      await state.forgetRefusal(profile.id);
      await releaseOrigins(profiles, next);
      await render();
    } catch (error) {
      say(message, `Could not finish removing the profile: ${error.message}`, 'problem');
    }
  });

  return card;
}

async function render() {
  const [profiles, refusals, hostOk] = await Promise.all([state.profiles(), state.refusals(), checkHost()]);
  const cards = await Promise.all(profiles.map((profile) => renderProfile(profile, profiles, refusals[profile.id], hostOk)));
  $('#profiles').replaceChildren(...cards);
  $('#no-profiles').hidden = profiles.length > 0;
  // The live region sits outside the cards, so an announcement survives the re-render.
  if (flash) {
    const done = flash;
    const live = $('#live');
    live.textContent = '';
    setTimeout(() => { live.textContent = done.text; }, 50);
    $(`#profiles [data-profile="${CSS.escape(done.profileId)}"] ${done.focus}`)?.focus();
  }
  flash = null;
}

function resetImport() {
  pendingImport = null;
  $('#preset-preview').hidden = true;
  $('#preset-file').value = '';
}

// Lists what the import changes; an existing profile whose hosts or user change gets a caution,
// because its stored password will then be sent to those hosts.
function showPreview(incoming, stored) {
  $('#preset-summary').replaceChildren(
    ...incoming.map((profile) => {
      const item = el('li');
      const existing = stored.find((p) => p.id === profile.id);
      const head = el('div', 'head');
      head.append(el('span', 'what', profile.label), el('code', '', profile.id));
      item.append(head);
      const detail = el('p', 'detail');
      const codes = (list) => list.flatMap((h, i) => (i ? [', ', el('code', '', h)] : [el('code', '', h)]));
      if (!existing) {
        head.append(el('span', 'badge', 'New'));
        detail.append('User ', el('code', '', profile.username), ', hosts ', ...codes(profile.hosts), '.');
        item.append(detail);
        return item;
      }
      const added = profile.hosts.filter((h) => !existing.presetHosts.includes(h));
      const dropped = existing.presetHosts.filter((h) => !profile.hosts.includes(h));
      const userChanged = existing.username !== profile.username;
      if (!added.length && !dropped.length && !userChanged) {
        head.append(el('span', 'badge', 'No change'));
        return item;
      }
      head.append(el('span', 'badge warn', 'Changes'));
      const parts = [];
      if (added.length) parts.push(['Adds ', ...codes(added), '. ']);
      if (dropped.length) parts.push(['Removes ', ...codes(dropped), '. ']);
      if (userChanged) parts.push(['User changes from ', el('code', '', existing.username), ' to ', el('code', '', profile.username), '. ']);
      detail.append(...parts.flat());
      item.append(detail);
      if (added.length || userChanged) {
        const caution = el('p', 'caution');
        if (added.length) caution.append('Its stored password will also be sent to ', ...codes(added), '. ');
        if (userChanged) caution.append('It will log in as ', el('code', '', profile.username), ' from now on. ');
        caution.append('Import only if you trust where this preset came from.');
        item.append(caution);
      }
      return item;
    }),
  );
  $('#preset-preview').hidden = false;
}

$('#preset-file').addEventListener('change', async (event) => {
  const message = $('#import-message');
  say(message, '');
  pendingImport = null;
  $('#preset-preview').hidden = true;
  const [file] = event.target.files;
  if (!file) return;
  try {
    const incoming = validatePreset(JSON.parse(await file.text()));
    const stored = await state.profiles();
    const merged = mergePreset(stored, incoming);
    pendingImport = { incoming, origins: originsFor(merged) };
    showPreview(incoming, stored);
  } catch (error) {
    say(message, error instanceof SyntaxError ? 'The file is not valid JSON.' : error.message, 'problem');
  }
});

$('#preset-import').addEventListener('click', () => {
  if (!pendingImport) return;
  const { incoming, origins } = pendingImport;
  const message = $('#import-message');
  // permissions.request needs the click's user gesture, so it runs before any await.
  chrome.permissions
    .request({ origins })
    .then(async (granted) => {
      if (!granted) return say(message, 'Host access was not granted, so nothing was imported.', 'problem');
      const current = await state.profiles();
      const merged = mergePreset(current, incoming);
      await state.saveProfiles(merged);
      await releaseOrigins(current, merged);
      resetImport();
      say(message, 'Imported.', 'ok');
      await render();
    })
    .catch((error) => say(message, error.message, 'problem'));
});

$('#preset-cancel').addEventListener('click', () => {
  resetImport();
  say($('#import-message'), '');
});

render().catch((error) => say($('#host-status'), problem(error), 'problem'));
