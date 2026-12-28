/** A minimal `hass` that records service calls in `calls`. */
export function fakeHass(states, overrides = {}) {
  const calls = [];
  return {
    calls,
    states: Object.fromEntries(
      Object.entries(states).map(([id, state]) => [
        id,
        typeof state === "string" ? { state, attributes: {} } : state,
      ])
    ),
    entities: {},
    services: {},
    locale: { language: "en" },
    config: { state: "RUNNING", time_zone: "Europe/Bucharest" },
    localize: (key) => key,
    callService: async (domain, service, data) => {
      calls.push({ action: `${domain}.${service}`, data });
    },
    ...overrides,
  };
}
