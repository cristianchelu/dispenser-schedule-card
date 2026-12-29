import { type HAColor, HomeAssistant } from "./ha";
import { appliesOnWeekday } from "./scheduleWeekdays";
import { Weekday, getMinutesOfDay, getTodayWeekday } from "./weekday";

export { Weekday };

/** Schedule entry status */
export const EntryStatus = {
  /** Schedule entry triggered successfully */
  DISPENSED: "dispensed",
  /** Schedule entry failed */
  FAILED: "failed",
  /** Schedule entry is actively dispensing */
  DISPENSING: "dispensing",
  /** Schedule entry not yet triggered */
  PENDING: "pending",
  /** Schedule entry was skipped for today */
  SKIPPED: "skipped",
  /** Schedule entry will be skipped until re-enabled */
  DISABLED: "disabled",
  /** The device or card cannot determine the status */
  UNKNOWN: "unknown",
  /** No status available to report */
  NONE: "none",
} as const;
export type EntryStatus = (typeof EntryStatus)[keyof typeof EntryStatus];
export const isEntryStatus = (status: unknown): status is EntryStatus => {
  return (
    typeof status === "string" &&
    Object.values(EntryStatus).includes(status as EntryStatus)
  );
};

export interface ScheduleEntry {
  /** Opaque key for the device to reference this entry. Card never parses it. */
  key: string;
  /** Entry dispense hour */
  hour: number;
  /** Entry dispense minute */
  minute: number;
  /** Entry dispense amount to dispense or compartment position */
  values: number[];
  /** Entry Label (e.g. Breakfast) */
  label?: string;
  /** Canonical status of the entry */
  status: EntryStatus;
  /** Days of the week on which the entry should be dispensed */
  weekdays?: readonly Weekday[];
  /**
   * Marks an entry the card cannot safely roundtrip (e.g. a one-time feed
   * surfaced for visibility in today's view but not editable). The card
   * hides edit/remove/toggle affordances and excludes it from the edit list.
   */
  readonly?: boolean;
  /**
   * Play lure / "calling" sound when the feed runs. Only when
   * `DeviceCapabilities.callSound` is not `false` (e.g. `mode: "on_off"`).
   */
  callSound?: boolean;
}

export interface EditScheduleEntry {
  key: string | null;
  hour: number;
  minute: number;
  values: number[];
  /** Set when `DeviceCapabilities.hasEntryLabel` is not `false`. */
  label?: string;
  weekdays?: readonly Weekday[];
  /**
   * When `DeviceCapabilities.callSound` is not `false`, per-entry on/off
   * (e.g. PetLibro `sound`).
   */
  callSound?: boolean;
}

/**
 * A secondary unit shown next to the primary amount, e.g. cups next to
 * portions. Same shape whether it comes from YAML or from a device.
 */
export interface AlternateUnitConfig {
  unit_of_measurement: string | Record<Intl.LDMLPluralRule, string | undefined>;
  /** Multiplied with the primary amount. Fractions render as ½, ⅕, 1¼ where Unicode has a glyph. */
  conversion_factor: number;
  /** Prefix the converted value with `~`. */
  approximate?: boolean;
}

/**
 * How the UI constrains amount input fields.
 * Every amount-capable device converges on this shape.
 * Hardcoded devices set it as a constant; CustomDevice reads it from YAML config.
 */
export interface AmountConfig {
  min: number;
  max: number;
  step: number;
  /** Device-native unit, e.g. `"g"` or `"portions"`. YAML may override. */
  unit?: string;
  /** Device-native secondary unit, e.g. the cup fraction one portion is. YAML may override. */
  alternate_unit?: AlternateUnitConfig;
}

export const EntryFieldRole = {
  QUANTITY: "quantity",
  POSITION: "position",
} as const;
export type EntryFieldRole =
  (typeof EntryFieldRole)[keyof typeof EntryFieldRole];

export interface EntryFieldDescriptor {
  role: EntryFieldRole;
  config: AmountConfig;
  /**
   * Which physical compartment this field corresponds to, expressed as an HA theme hue
   * so the card can match the same color coding shown on the device (e.g. feeder bowls).
   */
  compartmentColor?: HAColor;
}

export interface DeviceDisplayInfo {
  name?: string;
  icon?: string;
}

export interface GlobalToggleInfo {
  state: boolean;
}

export interface DisplayConfigEntry {
  icon?: string;
  color?: string;
  label?: string;
}

export interface NativeStatusDisplay extends DisplayConfigEntry {
  /** Device-native sub-status key for `display:` lookup and CSS attributes. */
  key: string;
}

/** Declarative HTML constraint payload for the entry label field (native validation). */
export interface EntryLabelConstraints {
  required?: boolean;
  minLength: number;
  maxLength: number;
  /** Value for the input `pattern` attribute (e.g. no spaces). */
  pattern: string;
}

/**
 * Weekly schedule policy.
 * - `false`: no weekday selection (entries always run).
 * - `{}`: weekday picker, ≥ 1 day required (missing/full-week persist as "every day").
 * - `{ allowNever: true }`: same as `{}` plus an empty selection persists as a
 *   distinct "never repeat" state (e.g. PetLibro `repeat_days: []`).
 */
export type WeeklySchedulePolicy = false | { allowNever?: boolean };

/**
 * Lure / "calling" audio when a scheduled feed runs.
 * - `false`: the card does not offer this for the device.
 * - `{ mode: "on_off" }`: one boolean per entry (e.g. PetLibro `sound`).
 * Future: e.g. `{ mode: "choice"; options: ReadonlyArray<{ id: string; label: string }> }`
 * for per-entry sound selection.
 */
export type CallSoundPolicy = false | { mode: "on_off" };

export interface DeviceCapabilities {
  hasEntryToggle: boolean;
  hasGlobalToggle: boolean;
  canAddEntries: boolean;
  canRemoveEntries: boolean;
  canEditEntries: boolean;
  maxEntries: number;
  weeklySchedule: WeeklySchedulePolicy;
  /** One-off skip / un-skip for today only (e.g. PetLibro `skip_feeding_plan`). */
  hasTodaySkip: boolean;
  /**
   * When not `false`, the add/edit form shows a label text field with these constraints.
   */
  hasEntryLabel: false | EntryLabelConstraints;
  /**
   * When not `false`, the add/edit form can surface per-entry calling/lure sound.
   */
  callSound: CallSoundPolicy;
}

/**
 * Structured, opaque config error reported by a device. The `field` is a
 * YAML path (e.g. "device.entity") and is rendered verbatim, if the message
 * mentions it at all.
 */
export interface DeviceConfigError {
  field: string;
  /** Translation key under `errors`. Default: `unresolved_field`. */
  reason?: "unsupported";
}

export abstract class Device<
  TDeviceConfig extends { type: string } = { type: string },
> {
  constructor(
    protected readonly deviceConfig: TDeviceConfig,
    protected hass: HomeAssistant
  ) {}

  abstract readonly capabilities: DeviceCapabilities;
  abstract readonly entryFields: EntryFieldDescriptor[];

  abstract getWatchedEntities(): string[];

  /**
   * Structured config issues to surface at the top of the card. Default
   * implementation reports none; devices with auto-discovery can return
   * unresolved YAML field paths so the user knows what to set manually.
   */
  getConfigErrors(): DeviceConfigError[] {
    return [];
  }

  abstract getDisplayInfo(): DeviceDisplayInfo;
  abstract isAvailable(): boolean;

  updateHass(hass: HomeAssistant): void {
    this.hass = hass;
  }

  abstract getSchedule(): ScheduleEntry[];
  abstract getGlobalToggle(): GlobalToggleInfo | null;
  abstract getDisplayStatus(entry: ScheduleEntry): EntryStatus;

  /**
   * Entries that apply on “today” in the HA user timezone.
   * When `weeklySchedule` is `false`, returns `entries` unchanged.
   */
  filterScheduleForToday(entries: ScheduleEntry[]): ScheduleEntry[] {
    if (!this.capabilities.weeklySchedule) return entries;
    return entries.filter((entry) => this.entryAppliesToday(entry));
  }

  /** Whether this entry runs on today's weekday (always true without weekly schedule). */
  entryAppliesToday(entry: ScheduleEntry): boolean {
    if (!this.capabilities.weeklySchedule) return true;
    const today = getTodayWeekday(this.hass.config.time_zone);
    return appliesOnWeekday(entry.weekdays, today);
  }

  /** Whether the entry's time today, to the minute, is over in HA's time zone. */
  isPastDue({ hour, minute }: ScheduleEntry): boolean {
    return hour * 60 + minute < getMinutesOfDay(this.hass.config.time_zone);
  }

  /** Whether the entry's time today has not come yet in HA's time zone. */
  isStillToCome({ hour, minute }: ScheduleEntry): boolean {
    return hour * 60 + minute > getMinutesOfDay(this.hass.config.time_zone);
  }

  /** Whether the entry's own on/off control is on (devices with `hasEntryToggle`). */
  isEntryEnabled(entry: ScheduleEntry): boolean {
    return this.getDisplayStatus(entry) !== EntryStatus.DISABLED;
  }

  /** Show “skip for today” in the row menu (devices with `hasTodaySkip` may override). */
  canSkipEntryForToday(_entry: ScheduleEntry): boolean {
    return false;
  }

  /** Show “un-skip for today” in the row menu (devices with `hasTodaySkip` may override). */
  canUnskipEntryForToday(_entry: ScheduleEntry): boolean {
    return false;
  }

  setEntrySkipForToday(_entry: ScheduleEntry, _skip: boolean): Promise<void> {
    return Promise.resolve();
  }

  /** Optional device-native sub-status display layered over `entry.status`. */
  getNativeStatusDisplay(
    _entry: ScheduleEntry
  ): NativeStatusDisplay | undefined {
    return undefined;
  }

  abstract addEntry(entry: EditScheduleEntry): Promise<void>;
  abstract editEntry(entry: EditScheduleEntry): Promise<void>;
  abstract removeEntry(entry: ScheduleEntry): Promise<void>;
  abstract toggleEntry(entry: ScheduleEntry): Promise<void>;
  abstract setGlobalToggle(enabled: boolean): Promise<void>;

  abstract getNewEntryDefaults(): EditScheduleEntry;
}
