import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOST_PAGE, HOST_PROBLEMS, accessText, linkParts } from '../lib/problems.js';

test('a missing or mismatched host points to the download page, and other problems do not', () => {
  assert.equal(HOST_PAGE, 'https://lunaparker.dev/basic-auth-gateway/');
  const linked = Object.keys(HOST_PROBLEMS).filter((kind) => linkParts(HOST_PROBLEMS[kind]).link);
  assert.deepEqual(linked, ['host-missing', 'host-outdated']);
});

test('the link sits inside a sentence that still reads whole as plain text', () => {
  assert.equal(
    HOST_PROBLEMS['host-missing'],
    "This extension needs a small helper program, which isn't installed yet. Download it and follow the install steps, then reload this page.",
  );
  assert.deepEqual(linkParts(HOST_PROBLEMS['host-missing']), {
    before: "This extension needs a small helper program, which isn't installed yet. ",
    link: 'Download it and follow the install steps',
    after: ', then reload this page.',
  });
  assert.deepEqual(linkParts('Something else.'), { before: 'Something else.' });
});

test('missing site access says how much is missing and what it stops', () => {
  assert.equal(
    accessText(6, 6),
    "No access: the browser hasn't allowed this extension on this profile's hosts, so it can't sign you in there.",
  );
  assert.equal(
    accessText(2, 6),
    "Partial access: the browser hasn't allowed this extension on 2 of this profile's 6 hosts, so it can't sign you in there.",
  );
});
