// Toolbar badge text and tooltip for each failure the background worker reports.
export const TITLE = 'Basic Auth Gateway';
export const CLEAR = { text: '', title: TITLE };

const MESSAGES = {
  refused: (event) => `Password refused by ${event.host}`,
  'no-password': (event, label) => `No password set for ${label ?? event.profileId}`,
  paused: (event, label) => `${label ?? event.profileId} is paused: open the options to finish`,
  'host-missing': () => 'Native host not installed',
  'host-forbidden': () => 'Native host does not allow this extension',
  'host-outdated': () => 'Native host needs updating',
  'host-caller': () => 'Native host does not recognise this browser',
  timeout: () => 'Native host timed out (waiting on a Keychain prompt?)',
  'host-error': () => 'Native host error',
};

export function badgeFor(event, label) {
  const message = (MESSAGES[event.type] ?? MESSAGES['host-error'])(event, label);
  return { text: '!', title: `${TITLE}: ${message}` };
}
