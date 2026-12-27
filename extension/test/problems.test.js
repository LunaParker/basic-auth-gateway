import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOST_PAGE, HOST_PROBLEMS, linkParts } from '../lib/problems.js';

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
