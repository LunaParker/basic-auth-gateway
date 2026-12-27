// Options page: add, edit, import and export profiles, and set passwords. Passwords go straight to the native host.
import {
  LIMITS,
  PAUSE,
  addProfile,
  describeImport,
  editProfile,
  exportPreset,
  mergePreset,
  originsFor,
  originsToRelease,
  removeProfile,
  slugify,
  splitHosts,
  validatePreset,
} from '../lib/config.js';
import { importPreset, missingOrigins, saveProfile, setPassword, storedCredentials, useStoredPassword } from '../lib/flows.js';
import { HostError, createHostClient } from '../lib/host.js';
import { rulesOf } from '../lib/match.js';
import { HOST_PAGE, HOST_PROBLEMS, accessText, linkParts } from '../lib/problems.js';
import { createState } from '../lib/state.js';

const host = createHostClient({ send: (name, message) => chrome.runtime.sendNativeMessage(name, message) });
const state = createState(chrome.storage.local);
const $ = (selector, root = document) => root.querySelector(selector);

const STORES = { 'macos-keychain': 'macOS Keychain', 'windows-credential-manager': 'Windows Credential Manager' };

let pendingImport = null;
let latestFile = null; // only the most recently chosen file may open a preview
let flash = null; // a message for one profile that must survive the next re-render
let currentProfiles = [];
const passwordKnown = new Map(); // profile id -> true, false, or null while the host is unavailable

function say(element, text, tone = 'info') {
  element.textContent = text;
  element.dataset.tone = tone;
}

const clause = (text) => String(text).replace(/\.+$/, '');

function problem(error) {
  return HOST_PROBLEMS[error.kind] ?? error.message;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function showHostProblem(error) {
  const status = $('#host-status');
  const { before, link, after } = linkParts(problem(error));
  // One child, so the banner's flex row keeps the sentence and its link together.
  const sentence = el('span', '', before);
  if (link) {
    const anchor = el('a', '', link);
    anchor.href = HOST_PAGE;
    anchor.target = '_blank';
    sentence.append(anchor, after);
  }
  status.replaceChildren(sentence);
  status.dataset.tone = 'problem';
}

async function checkHost() {
  const status = $('#host-status');
  try {
    const hello = await host.hello();
    say(status, `Native host ${hello.version} is connected (${STORES[hello.store] ?? hello.store}).`, 'ok');
    return true;
  } catch (error) {
    showHostProblem(error);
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

function unreleasedNote(origins) {
  return origins.length ? ` Access to ${origins.join(', ')} couldn't be given back; it goes when the browser next starts.` : '';
}

function pausedText(reason, isSet) {
  if (reason === PAUSE.saving) return "Paused: the last save didn't finish. Set the password below; until then this profile answers nothing.";
  if (isSet === true) {
    return 'Paused: a password was already stored under this ID on this computer, by an earlier profile or another browser. Use it, or set a new one below.';
  }
  if (isSet === false) return 'Paused until a password is set. Set one below.';
  return "Paused: the credential store couldn't be checked. Once the host is connected, use a stored password if there is one, or set a new one.";
}

async function releaseOrigins(before, after) {
  const origins = originsToRelease(before, after);
  if (origins.length) await chrome.permissions.remove({ origins });
}

function download(filename, data) {
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json' }));
  const link = el('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showHosts(card, profile) {
  const hostList = (selector, rules) => {
    const list = $(selector, card);
    list.append(...rules.map((rule) => el('li', '', rule)));
    list.hidden = rules.length === 0;
    list.previousElementSibling.hidden = rules.length === 0;
  };
  hostList('.preset-hosts', profile.presetHosts);
  hostList('.extra-hosts', profile.extraHosts);
  if (!profile.presetHosts.length) $('.extra-label', card).textContent = 'Hosts';
}

async function renderProfile(profile, profiles, refusal, hostOk) {
  const card = $('#profile-template').content.firstElementChild.cloneNode(true);
  const message = $('.foot-alert', card);
  const footStatus = $('.foot-status', card);
  const [isSet, missing] = await Promise.all([
    passwordState(profile.id, hostOk),
    missingOrigins(chrome.permissions, profile),
  ]);
  passwordKnown.set(profile.id, isSet);
  card.setAttribute('aria-label', profile.label);
  card.dataset.profile = profile.id;
  $('.profile-label', card).textContent = profile.label;
  $('.profile-id', card).textContent = profile.id;
  $('.profile-username', card).textContent = profile.username;
  $('.password-state', card).textContent = isSet === null ? 'Unknown while the host is unavailable' : isSet ? 'Set' : 'Not set';

  const badges = $('.badges', card);
  if (missing.length) badges.append(el('span', 'badge warn', 'Needs access'));
  if (profile.paused) badges.append(el('span', 'badge warn', 'Paused'));
  if (refusal) badges.append(el('span', 'badge bad', 'Refused'));
  if (isSet === false) badges.append(el('span', 'badge bad', 'No password'));

  if (missing.length) {
    const access = $('.access-alert', card);
    access.hidden = false;
    $('.access-text', access).textContent = accessText(missing.length, originsFor([profile]).length);
    $('.allow-access', access).addEventListener('click', async () => {
      try {
        // First, so the request runs inside the click's user gesture.
        if (!(await chrome.permissions.request({ origins: missing }))) {
          say(message, 'Access was not allowed, so this profile still needs it.', 'problem');
          return;
        }
      } catch (error) {
        say(message, `Could not ask for access: ${error.message}`, 'problem');
        return;
      }
      flash = { profileId: profile.id, text: `The browser now allows ${profile.label} on all its hosts.`, tone: 'ok', focus: '.edit-profile', inFooter: true };
      await render().catch(() => say(message, 'Access was allowed, but the page could not refresh. Reload it.', 'problem'));
    });
  }

  if (profile.paused) {
    const paused = $('.paused-alert', card);
    paused.hidden = false;
    $('.paused-text', paused).textContent = pausedText(profile.paused, isSet);
    const use = $('.use-stored', paused);
    use.hidden = !(profile.paused === PAUSE.confirmStored && isSet === true);
    use.addEventListener('click', async () => {
      use.disabled = true;
      try {
        await useStoredPassword(profile.id, profile.rev ?? 0, { state });
      } catch (error) {
        use.disabled = false;
        say(message, `Could not resume the profile: ${error.message}`, 'problem');
        return;
      }
      flash = { profileId: profile.id, text: `${profile.label} now uses the stored password.`, tone: 'ok', focus: '.edit-profile', inFooter: true };
      await render().catch(() => say(message, 'The profile resumed, but the page could not refresh. Reload it.', 'problem'));
    });
  }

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
  if (flash?.profileId === profile.id) say(flash.inFooter ? footStatus : formMessage, flash.text, flash.tone);

  showHosts(card, profile);

  $('.password-form', card).addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = $('.password-input', card);
    const value = input.value;
    input.value = '';
    if (!value) return;
    try {
      await setPassword(profile.id, value, { state, host });
    } catch (error) {
      const text = error instanceof HostError
        ? `Could not save the password: ${problem(error)}`
        : `The password was saved, but the profile could not resume: ${clause(error.message)}. Save the password again to finish.`;
      say(formMessage, text, 'problem');
      return;
    }
    try {
      flash = { profileId: profile.id, text: `Password saved for ${profile.label}.`, tone: 'ok', focus: '.password-input' };
      await render();
    } catch {
      say(formMessage, 'Password saved, but the page could not refresh. Reload it.', 'problem');
    }
  });

  $('.edit-profile', card).addEventListener('click', (event) => openDialog(profile, event.currentTarget));
  $('.export-profile', card).addEventListener('click', () => {
    const filename = `${profile.id}.preset.json`;
    download(filename, exportPreset([profile]));
    say(footStatus, `Exported ${filename}. It has no password.`, 'ok');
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
  currentProfiles = profiles;
  $('#export-all').disabled = profiles.length === 0;
  if (pendingImport) refreshImport(profiles);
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

// An open preview must describe the profiles as they are now, so every re-render redoes it.
function refreshImport(profiles) {
  try {
    pendingImport.origins = originsFor(mergePreset(profiles, pendingImport.incoming));
    showPreview(pendingImport.incoming, profiles, pendingImport.found);
  } catch (error) {
    resetImport();
    say($('#import-message'), `The preset no longer fits your profiles: ${error.message}. Choose it again after fixing that.`, 'problem');
  }
}

function resetImport() {
  pendingImport = null;
  $('#preset-preview').hidden = true;
  $('#preset-file').value = '';
}

// Lists what the import changes. A caution marks a profile whose stored password would reach new hosts or a new
// user, and a new ID that `found` says may already have a password stored.
function showPreview(incoming, stored, found) {
  $('#preset-summary').replaceChildren(
    ...describeImport(stored, incoming).map(({ profile, isNew, added, dropped, userChanged, previousUser }) => {
      const item = el('li');
      const head = el('div', 'head');
      head.append(el('span', 'what', profile.label), el('code', '', profile.id));
      item.append(head);
      const detail = el('p', 'detail');
      const codes = (list) => list.flatMap((h, i) => (i ? [', ', el('code', '', h)] : [el('code', '', h)]));
      if (isNew) {
        head.append(el('span', 'badge', 'New'));
        detail.append('Username ', el('code', '', profile.username), ', hosts ', ...codes(profile.hosts), '.');
        item.append(detail);
        if (found.has(profile.id) && found.get(profile.id) !== false) {
          const note = found.get(profile.id)
            ? 'A password is already stored under this ID on this computer. The profile starts paused until you choose to use it or set a new one.'
            : "Couldn't check the credential store, so the profile starts paused until you use a stored password or set a new one.";
          item.append(el('p', 'caution', note));
        }
        return item;
      }
      if (!added.length && !dropped.length && !userChanged) {
        head.append(el('span', 'badge', 'No change'));
        return item;
      }
      head.append(el('span', 'badge warn', 'Changes'));
      const parts = [];
      if (added.length) parts.push(['Adds ', ...codes(added), '. ']);
      if (dropped.length) parts.push(['Removes ', ...codes(dropped), '. ']);
      if (userChanged) parts.push(['Username changes from ', el('code', '', previousUser), ' to ', el('code', '', profile.username), '. ']);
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

$('#import-preset').addEventListener('click', () => {
  const input = $('#preset-file');
  input.value = '';
  input.click();
});

$('#preset-file').addEventListener('change', async (event) => {
  const message = $('#import-message');
  const token = {};
  latestFile = token;
  say(message, '');
  pendingImport = null;
  $('#preset-preview').hidden = true;
  const [file] = event.target.files;
  if (!file) return;
  if (file.size > LIMITS.fileBytes) {
    say(message, 'The file is over 256 KiB, too large for a preset.', 'problem');
    return;
  }
  try {
    const incoming = validatePreset(JSON.parse(await file.text()));
    const stored = await state.profiles();
    const merged = mergePreset(stored, incoming);
    const fresh = incoming.map((profile) => profile.id).filter((id) => !stored.some((profile) => profile.id === id));
    const found = await storedCredentials(host, fresh);
    if (latestFile !== token) return;
    pendingImport = { incoming, origins: originsFor(merged), found };
    showPreview(incoming, stored, found);
  } catch (error) {
    if (latestFile !== token) return;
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
      const deps = { state, host, permissions: chrome.permissions, known: currentProfiles };
      const outcome = await importPreset(incoming, origins, deps);
      if (!outcome.imported) {
        return say(message, `Nothing was imported: ${outcome.error.message}${unreleasedNote(outcome.unreleased)}`, 'problem');
      }
      resetImport();
      const count = outcome.paused.length;
      const paused = count === 1 ? ' 1 new profile starts paused; see its card.' : count ? ` ${count} new profiles start paused; see their cards.` : '';
      say(message, `Imported.${paused}${unreleasedNote(outcome.unreleased)}`, outcome.unreleased.length ? 'problem' : 'ok');
      await render();
    })
    .catch((error) => say(message, error.message, 'problem'));
});

$('#preset-cancel').addEventListener('click', () => {
  resetImport();
  say($('#import-message'), '');
});

$('#export-all').addEventListener('click', () => {
  const filename = 'basic-auth-gateway.preset.json';
  download(filename, exportPreset(currentProfiles));
  say($('#import-message'), `Exported ${filename}. It has no passwords.`, 'ok');
});

// The add and edit dialog. Field order matches the form, so the first error gets focus.
const dialog = $('#profile-dialog');
const form = $('#profile-form');
const fields = { label: $('#pf-label'), id: $('#pf-id'), username: $('#pf-username'), hosts: $('#pf-hosts') };
const passwordField = $('#pf-password');
const submit = $('#dialog-submit');
const cancel = $('#dialog-cancel');
let editing = null;
let idFollowsName = true;
let opener = null;
let pending = null; // the save in flight; only it may unlock the dialog

function showFieldError(field, text = '') {
  $(`#pf-${field}-error`).textContent = text;
  if (text) fields[field].setAttribute('aria-invalid', 'true');
  else fields[field].removeAttribute('aria-invalid');
}

function showErrors(errors = {}) {
  for (const field of Object.keys(fields)) showFieldError(field, errors[field]);
  if (!pending) form.querySelector('[aria-invalid="true"]')?.focus();
}

// While a save is pending the dialog can't be edited or dismissed, so a late grant never saves a cancelled form.
function lock(on) {
  $('.dialog-body', form).inert = on;
  cancel.disabled = on;
  submit.disabled = on;
  submit.textContent = on ? 'Saving…' : editing ? 'Save changes' : 'Add profile';
}

function openDialog(profile, from) {
  editing = profile?.id ?? null;
  opener = from;
  pending = null;
  form.reset();
  lock(false);
  showErrors();
  say($('#dialog-message'), '');
  $('#dialog-title').textContent = profile ? 'Edit profile' : 'Add profile';
  fields.id.readOnly = Boolean(profile);
  $('#pf-id-help').textContent = profile
    ? "The ID can't change: the password is stored under it."
    : 'Lowercase letters, digits and hyphens. It follows the name until you edit it.';
  const known = profile ? passwordKnown.get(profile.id) : undefined;
  $('#pf-password-help').textContent = !profile
    ? "Optional. It goes straight to your system's credential store, never into the extension. Leave it empty and, if one is already stored under this ID, the profile starts paused until you choose to use it or set a new one."
    : known === false
      ? 'Optional. No password is set yet.'
      : known
        ? 'Leave blank to keep the current password. It is sent to every host listed above.'
        : 'Leave blank to keep the current password, if one is set.';
  if (profile) {
    fields.label.value = profile.label;
    fields.id.value = profile.id;
    fields.username.value = profile.username;
    fields.hosts.value = rulesOf(profile).join('\n');
  }
  idFollowsName = !profile;
  dialog.showModal();
}

fields.label.addEventListener('input', () => {
  if (!idFollowsName) return;
  fields.id.value = slugify(fields.label.value);
  showFieldError('id');
});
fields.id.addEventListener('input', () => {
  idFollowsName = fields.id.value === '';
});
for (const [field, input] of Object.entries(fields)) input.addEventListener('input', () => showFieldError(field));
cancel.addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', (event) => {
  if (pending) event.preventDefault();
});
dialog.addEventListener('close', () => {
  passwordField.value = '';
  if (pending) pending.abandoned = true;
  if (opener?.isConnected) opener.focus();
  opener = null;
});
$('#add-profile').addEventListener('click', (event) => openDialog(null, event.currentTarget));

// Resolves true once the profile is stored; after that point nothing may report it as unsaved.
async function saveFromDialog(job) {
  const abandoned = () => job.abandoned || pending !== job || !dialog.open;
  const report = (text) => say(abandoned() ? $('#import-message') : $('#dialog-message'), text, 'problem');
  // First statement, so the request runs inside the submit's user gesture.
  const granted = await chrome.permissions.request({ origins: job.origins });
  if (!granted) {
    report('Host access was not granted, so nothing was saved.');
    return false;
  }
  const outcome = await saveProfile(job, { state, host, permissions: chrome.permissions, abandoned });
  if (!outcome.saved) {
    if (outcome.errors) showErrors(outcome.errors);
    else if (outcome.abandoned) report('The dialog was closed before saving, so nothing was saved.');
    else report(`Could not save the profile: ${outcome.error.message}`);
    return false;
  }
  const did = job.isEdit ? `Saved changes to ${outcome.label}` : `Added ${outcome.label}`;
  let text = job.password ? `${did}. Password saved.` : `${did}.`;
  let tone = 'ok';
  if (outcome.problem) {
    text = outcome.problem instanceof HostError
      ? `${did}, but it is paused: the password was not saved. ${problem(outcome.problem)} Set it on the card to finish.`
      : `${did} and its password was saved, but it is still paused: ${clause(outcome.problem.message)}. Save the password on the card again to finish.`;
    tone = 'problem';
  } else if (outcome.paused === PAUSE.confirmStored) {
    text = `${did}. It starts paused: a password may already be stored under its ID, so choose on its card whether to use it.`;
    tone = 'info';
  }
  if (outcome.unreleased.length) {
    text += unreleasedNote(outcome.unreleased);
    tone = 'problem';
  }
  flash = { profileId: job.id, text, tone, focus: '.edit-profile', inFooter: true };
  if (pending === job) {
    pending = null;
    if (dialog.open) dialog.close();
    lock(false);
  }
  try {
    await render();
  } catch {
    say($('#import-message'), `${text} The page could not refresh; reload it.`, tone);
  }
  return true;
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (pending) return;
  const input = {
    id: fields.id.value.trim(),
    label: fields.label.value,
    username: fields.username.value.trim(),
    hosts: splitHosts(fields.hosts.value),
  };
  const editingId = editing;
  const attempt = (profiles, paused) =>
    editingId ? editProfile(profiles, editingId, input, { paused }) : addProfile(profiles, input, { paused });
  let checked;
  try {
    checked = attempt(currentProfiles);
  } catch (error) {
    return say($('#dialog-message'), `${error.message}. Close the dialog and try again.`, 'problem');
  }
  if (!checked.profiles) return showErrors(checked.errors);
  showErrors();
  say($('#dialog-message'), '');
  const id = editingId ?? input.id;
  const job = {
    id,
    attempt,
    isEdit: Boolean(editingId),
    password: passwordField.value,
    origins: originsFor([checked.profiles.find((profile) => profile.id === id)]),
    known: currentProfiles,
    abandoned: false,
  };
  pending = job;
  lock(true);
  saveFromDialog(job)
    .catch((error) => {
      say($('#dialog-message'), `Could not save the profile: ${error.message}`, 'problem');
      return false;
    })
    .then((saved) => {
      if (saved || pending !== job) return;
      pending = null;
      lock(false);
      if (dialog.open) (form.querySelector('[aria-invalid="true"]') ?? submit).focus();
    });
});

render().catch(showHostProblem);
