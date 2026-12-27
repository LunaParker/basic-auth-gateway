// Stands in for the extension APIs so the real options page renders for the store screenshots.
// The hash picks the state: none, #add, #import or #refused.
const team = { id: 'team-dev', label: 'Team DEV and staging sites', username: 'reviewer', presetHosts: ['*.dev.example.com', '*.stage.example.com'], extraHosts: ['staging.example.org'] };
const qa = { id: 'qa-sites', label: 'QA sites', username: 'qa-team', presetHosts: ['*.qa.example.net'], extraHosts: [] };
const refused = location.hash === '#refused';

window.chrome = {
  storage: { local: {
    _d: {
      profiles: refused ? [qa, team] : [team, qa],
      refusals: refused ? { 'qa-sites': { host: 'app.qa.example.net', at: Date.parse('2026-11-20T14:12:00Z') } } : {},
    },
    async get(k) { return k in this._d ? { [k]: structuredClone(this._d[k]) } : {}; },
    async set(o) { Object.assign(this._d, structuredClone(o)); },
  } },
  runtime: { async sendNativeMessage(_name, m) {
    if (m.op === 'hello') return { ok: true, version: '0.1.0', protocol: 1, store: 'macos-keychain' };
    if (m.op === 'has') return { ok: true, set: m.profile !== 'docs-preview' };
    return { ok: true };
  } },
  permissions: {
    async request() { return true; },
    async remove() { return true; },
    async getAll() { return { origins: [] }; },
    async contains() { return true; },
  },
};

const typeInto = (id, value) => {
  const input = document.getElementById(id);
  input.value = value;
  input.dispatchEvent(new Event('input'));
};

if (location.hash === '#add') {
  setTimeout(() => {
    document.getElementById('add-profile').click();
    typeInto('pf-label', 'Docs previews');
    typeInto('pf-username', 'reviewer');
    typeInto('pf-hosts', '*.preview.docs.example.com\ndocs-staging.example.org');
    document.getElementById('pf-password').value = 'not a real password';
    document.activeElement?.blur();
  }, 300);
}

if (location.hash === '#import') {
  setTimeout(() => {
    const preset = { format: 'basic-auth-gateway/preset@1', profiles: [
      { id: 'team-dev', label: 'Team DEV and staging sites', username: 'reviewer', hosts: ['*.dev.example.com', '*.stage.example.com', '*.uat.example.com'] },
      { id: 'docs-preview', label: 'Docs previews', username: 'reviewer', hosts: ['*.preview.docs.example.com'] },
    ] };
    const files = new DataTransfer();
    files.items.add(new File([JSON.stringify(preset)], 'team.preset.json', { type: 'application/json' }));
    const input = document.getElementById('preset-file');
    input.files = files.files;
    input.dispatchEvent(new Event('change'));
  }, 300);
}
