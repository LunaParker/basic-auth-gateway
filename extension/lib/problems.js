// What the options page says when the native host can't be used.
export const HOST_PAGE = 'https://lunaparker.dev/basic-auth-gateway/';
const GET_HOST = 'Download it and follow the install steps';

export const HOST_PROBLEMS = {
  'host-missing': `This extension needs a small helper program, which isn't installed yet. ${GET_HOST}, then reload this page.`,
  'host-forbidden': "The native host does not allow this extension. Reinstall it with this extension's ID.",
  'host-outdated': `This extension needs a different version of its helper program. ${GET_HOST}, then reload this page.`,
  'host-caller': 'On a Mac, the native host answers only Brave, Chrome and Edge, and it does not recognise this browser.',
  timeout: 'The native host did not answer. Check for a Keychain prompt.',
  'host-error': 'The native host reported an error.',
};

// Splits a message around the words that link to HOST_PAGE, if it has them.
export function linkParts(text) {
  const [before, after] = text.split(GET_HOST);
  return after === undefined ? { before } : { before, link: GET_HOST, after };
}

export function accessText(missing, total) {
  return missing === total
    ? "No access: the browser hasn't allowed this extension on this profile's hosts, so it can't sign you in there."
    : `Partial access: the browser hasn't allowed this extension on ${missing} of this profile's ${total} hosts, so it can't sign you in there.`;
}
