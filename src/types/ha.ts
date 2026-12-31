/** HA material hue names; theme CSS uses `var(--<name>-color)`. */
export const HAColor = [
  "red",
  "pink",
  "purple",
  "indigo",
  "blue",
  "cyan",
  "teal",
  "green",
  "lime",
  "yellow",
  "amber",
  "orange",
  "brown",
  "grey",
] as const;

export type HAColor = (typeof HAColor)[number];

export type HassFirstWeekday =
  | "language"
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

export interface HassEntity {
  entity_id: string;
  device_id?: string | null;
  platform?: string;
}

export interface HassState {
  state: string;
  attributes: Record<string, unknown> & {
    icon?: string;
    friendly_name?: string;
  };
}

/** Whether an entity has a value to show, so not while offline or unread. */
export const hasValue = (entity: HassState | undefined): entity is HassState =>
  !!entity && !["unavailable", "unknown"].includes(entity.state);

/** Home Assistant device registry (subset used by the card). */
export interface HassDeviceEntry {
  model_id?: string | null;
}

export interface HomeAssistant {
  states: Record<string, HassState | undefined>;
  entities: Record<string, HassEntity | undefined>;
  /** When present, maps HA device id to registry entry (Core 0.88+ in Lovelace). */
  devices?: Record<string, HassDeviceEntry | undefined>;
  services: Record<string, Record<string, { fields: Record<string, unknown> }>>;
  callService(
    domain: string,
    service: string,
    data?: Record<string, unknown>
  ): Promise<void>;
  locale: {
    language: string;
    first_weekday?: HassFirstWeekday;
    time_format?: "language" | "system" | "12" | "24";
  };
  localize(key: string, params?: Record<string, string>): string;
  config: { state: string; time_zone?: string };
}

/** Card size in a sections view; a section is 12 columns wide. */
export interface LovelaceGridOptions {
  columns?: number | "full";
  rows?: number | "auto";
  min_columns?: number;
  max_columns?: number;
  min_rows?: number;
  max_rows?: number;
}

/**
 * Placeholder until Lovelace sets `hass` (setConfig often runs first).
 * Devices sync real state on the first `updateHass` / `set hass`.
 */
export const EMPTY_HOME_ASSISTANT: HomeAssistant = {
  states: {},
  entities: {},
  devices: {},
  services: {},
  callService: async () => {},
  locale: { language: "en" },
  localize: () => "",
  config: { state: "RUNNING" },
};
