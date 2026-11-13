import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createState } from '../lib/state.js';

function fakeArea() {
  const data = {};
  return {
    data,
    async get(key) {
      return key in data ? { [key]: structuredClone(data[key]) } : {};
    },
    async set(items) {
      Object.assign(data, structuredClone(items));
    },
  };
}

test('profiles default to empty and round-trip', async () => {
  const state = createState(fakeArea());
  assert.deepEqual(await state.profiles(), []);
  await state.saveProfiles([{ id: 'a' }]);
  assert.deepEqual(await state.profiles(), [{ id: 'a' }]);
});

test('the last refusal is kept per profile', async () => {
  const state = createState(fakeArea());
  await state.recordRefusal('a', 'x.example.com', 5);
  await state.recordRefusal('b', 'y.example.com', 6);
  await state.recordRefusal('a', 'z.example.com', 7);
  assert.deepEqual(await state.refusals(), { a: { host: 'z.example.com', at: 7 }, b: { host: 'y.example.com', at: 6 } });
  await state.forgetRefusal('a');
  assert.deepEqual(Object.keys(await state.refusals()), ['b']);
});
