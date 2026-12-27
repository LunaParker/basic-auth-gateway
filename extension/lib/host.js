// Native host client: one sendNativeMessage per call, raced against a timeout. Nothing but hello
// reaches a host until one hello in this context has matched the protocol.
export const HOST_NAME = 'dev.lunaparker.basic_auth_gateway';
export const PROTOCOL = 1;
export const TIMEOUT_MS = 60_000;

export class HostError extends Error {
  constructor(kind, detail = kind) {
    super(detail);
    this.kind = kind;
  }
}

export function classifyError(error) {
  const message = String(error?.message ?? error);
  if (/not found/i.test(message)) return 'host-missing';
  if (/forbidden/i.test(message)) return 'host-forbidden';
  return 'host-error';
}

export function createHostClient({ send, timeoutMs = TIMEOUT_MS, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let verified = null;
  let checking = null;

  function call(message) {
    return new Promise((resolve, reject) => {
      const timer = setTimer(() => reject(new HostError('timeout')), timeoutMs);
      Promise.resolve()
        .then(() => send(HOST_NAME, message))
        .then(
          (reply) => {
            clearTimer(timer);
            resolve(reply);
          },
          (error) => {
            clearTimer(timer);
            reject(new HostError(classifyError(error), String(error?.message ?? error)));
          },
        );
    });
  }

  async function expectOk(message) {
    const reply = await call(message);
    if (reply?.error === 'untrusted_caller') throw new HostError('host-caller');
    if (reply?.ok !== true) throw new HostError('host-error', reply?.error ?? 'host-error');
    return reply;
  }

  async function hello() {
    verified = null;
    const reply = await expectOk({ op: 'hello' });
    if (reply.protocol !== PROTOCOL) throw new HostError('host-outdated');
    verified = reply;
    return reply;
  }

  // Only a matching hello is remembered, so a host installed later is picked up without a reload.
  async function ready() {
    if (verified) return verified;
    checking ??= hello().finally(() => {
      checking = null;
    });
    return checking;
  }

  async function getPassword(profileId) {
    let reply;
    try {
      await ready();
      reply = await call({ op: 'get', profile: profileId });
    } catch (error) {
      return { ok: false, reason: error.kind ?? 'host-error' };
    }
    if (reply?.ok === true && typeof reply.password === 'string') return { ok: true, password: reply.password };
    if (reply?.error === 'not_found') return { ok: false, reason: 'no-password' };
    return { ok: false, reason: 'host-error' };
  }

  return {
    getPassword,
    hello,
    async has(profileId) {
      await ready();
      const reply = await expectOk({ op: 'has', profile: profileId });
      if (typeof reply.set !== 'boolean') throw new HostError('host-error', 'The host gave no answer');
      return reply.set;
    },
    async setPassword(profileId, password) {
      await ready();
      await expectOk({ op: 'set', profile: profileId, password });
    },
    async deletePassword(profileId) {
      await ready();
      await expectOk({ op: 'delete', profile: profileId });
    },
  };
}
