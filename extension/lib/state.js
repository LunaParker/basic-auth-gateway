// Profiles and last refusals live in chrome.storage.local, never sync.
export function createState(area) {
  async function refusals() {
    const { refusals: stored = {} } = await area.get('refusals');
    return stored;
  }

  return {
    async profiles() {
      const { profiles = [] } = await area.get('profiles');
      return profiles;
    },
    saveProfiles: (profiles) => area.set({ profiles }),
    refusals,
    async recordRefusal(profileId, host, at) {
      await area.set({ refusals: { ...(await refusals()), [profileId]: { host, at } } });
    },
    async forgetRefusal(profileId) {
      const { [profileId]: _dropped, ...rest } = await refusals();
      await area.set({ refusals: rest });
    },
  };
}

// The worker's answered-request records. Session storage keeps them across worker restarts, not browser restarts.
export function createAnsweredStore(area) {
  return {
    async load() {
      const { answered = {} } = await area.get('answered');
      return answered;
    },
    save: (answered) => area.set({ answered }),
  };
}
