// Host rules: "*.example.com" covers example.com and every subdomain; anything else is one exact host.
const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

export function normalizeHost(host) {
  return String(host).trim().toLowerCase().replace(/\.$/, '');
}

export function hostFromUrl(url) {
  try {
    return normalizeHost(new URL(url).hostname);
  } catch {
    return null;
  }
}

export function parseRule(raw) {
  if (typeof raw !== 'string') throw new Error('a host rule must be a string');
  const rule = normalizeHost(raw);
  if (rule === '*') throw new Error(`"${raw}" is too broad: name a domain, such as *.example.com`);
  const wildcard = rule.startsWith('*.');
  const domain = wildcard ? rule.slice(2) : rule;
  if (domain.includes('*')) throw new Error(`"${raw}": "*" is only allowed as a leading "*."`);
  if (/[^\x00-\x7f]/.test(domain)) throw new Error(`"${raw}": use the punycode (xn--) form`);
  const labels = domain.split('.');
  if (!labels.every((label) => LABEL.test(label))) {
    throw new Error(`"${raw}" is not a valid hostname: use letters, digits and hyphens between dots`);
  }
  if (wildcard && labels.length < 2) throw new Error(`"${raw}" is too broad: use a domain under it, such as *.example.${domain}`);
  return { kind: wildcard ? 'wildcard' : 'exact', domain, rule: wildcard ? `*.${domain}` : domain };
}

export function ruleMatches(parsed, host) {
  const h = normalizeHost(host);
  return h === parsed.domain || (parsed.kind === 'wildcard' && h.endsWith(`.${parsed.domain}`));
}

// Any exact rule outranks any wildcard; among wildcards, more labels win.
export function specificity(parsed) {
  return parsed.kind === 'exact' ? 1000 : parsed.domain.split('.').length;
}

export function originPattern(parsed) {
  return parsed.kind === 'exact' ? `https://${parsed.domain}/*` : `https://*.${parsed.domain}/*`;
}

export function rulesOf(profile) {
  return [...profile.presetHosts, ...profile.extraHosts];
}

export function findProfile(profiles, host) {
  let best = null;
  for (const profile of profiles) {
    for (const rule of rulesOf(profile)) {
      let parsed;
      try {
        parsed = parseRule(rule);
      } catch {
        continue;
      }
      const score = specificity(parsed);
      if (ruleMatches(parsed, host) && (!best || score > best.score)) best = { profile, score };
    }
  }
  return best ? best.profile : null;
}
