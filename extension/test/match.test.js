import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  findProfile,
  hostFromUrl,
  normalizeHost,
  originPattern,
  parseRule,
  ruleMatches,
  specificity,
} from '../lib/match.js';

const profile = (id, presetHosts, extraHosts = []) => ({ id, label: id, username: 'u', presetHosts, extraHosts });

test('wildcards cover the domain and every subdomain', () => {
  const rule = parseRule('*.example.com');
  for (const host of ['example.com', 'a.example.com', 'a.b.example.com']) assert.ok(ruleMatches(rule, host), host);
  for (const host of ['badexample.com', 'example.com.evil.net', 'example.org']) assert.ok(!ruleMatches(rule, host), host);
});

test('exact rules match one host', () => {
  const rule = parseRule('staging.example.org');
  assert.ok(ruleMatches(rule, 'staging.example.org'));
  assert.ok(!ruleMatches(rule, 'a.staging.example.org'));
  assert.ok(!ruleMatches(rule, 'example.org'));
});

test('hosts and rules are normalised', () => {
  assert.equal(normalizeHost(' A.Example.COM. '), 'a.example.com');
  assert.equal(parseRule('*.Example.com.').rule, '*.example.com');
  assert.ok(ruleMatches(parseRule('*.example.com'), 'A.EXAMPLE.COM.'));
  assert.equal(hostFromUrl('https://A.example.com:8443/path?q'), 'a.example.com');
  assert.equal(hostFromUrl('not a url'), null);
});

test('overly broad and malformed rules are rejected', () => {
  const bad = ['*', '*.ca', '*.*.example.com', 'a.*.example.com', 'example.com:8443', 'exa mple.com', '-bad.example.com', 'bücher.example', '', 42];
  for (const raw of bad) assert.throws(() => parseRule(raw), Error, String(raw));
  assert.equal(parseRule('xn--bcher-kva.example').rule, 'xn--bcher-kva.example');
});

test('exact beats wildcard, and a longer wildcard beats a shorter one', () => {
  assert.ok(specificity(parseRule('a.example.com')) > specificity(parseRule('*.a.example.com')));
  assert.ok(specificity(parseRule('*.dev.example.com')) > specificity(parseRule('*.example.com')));
});

test('origin patterns for host permissions', () => {
  assert.equal(originPattern(parseRule('*.example.com')), 'https://*.example.com/*');
  assert.equal(originPattern(parseRule('staging.example.org')), 'https://staging.example.org/*');
});

test('findProfile picks the most specific rule across profiles', () => {
  const broad = profile('broad', ['*.example.com']);
  const dev = profile('dev', ['*.dev.example.com']);
  const one = profile('one', [], ['site.dev.example.com']);
  const profiles = [broad, dev, one];
  assert.equal(findProfile(profiles, 'www.example.com'), broad);
  assert.equal(findProfile(profiles, 'other.dev.example.com'), dev);
  assert.equal(findProfile(profiles, 'site.dev.example.com'), one);
  assert.equal(findProfile(profiles, 'example.org'), null);
});
