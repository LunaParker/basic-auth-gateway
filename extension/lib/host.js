// Native host client: one sendNativeMessage per call, raced against a timeout.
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
    if (reply?.ok !== true) throw new HostError('host-error', reply?.error ?? 'host-error');
    return reply;
  }

  async function getPassword(profileId) {
    let reply;
    try {
      reply = await call({ op: 'get', profile: profileId });
    } catch (error) {
      return { ok: false, reason: error.kind ?? 'host-error' };
    }
    if (reply?.ok === true && typeof reply.password === 'string') return { ok: true, password: reply.password };
    if (reply?.error === 'not_found') return { ok: false, reason: 'no-password' };
    return { ok: false, reason: 'host-error' };
  }

  async function hello() {
    const reply = await expectOk({ op: 'hello' });
    if (reply.protocol !== PROTOCOL) throw new HostError('host-outdated');
    return reply;
  }

  return {
    getPassword,
    hello,
    has: async (profileId) => (await expectOk({ op: 'has', profile: profileId })).set === true,
    setPassword: async (profileId, password) => {
      await expectOk({ op: 'set', profile: profileId, password });
    },
    deletePassword: async (profileId) => {
      await expectOk({ op: 'delete', profile: profileId });
    },
  };
}
