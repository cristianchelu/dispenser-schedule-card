import {
  Device,
  DeviceCapabilities,
  DeviceDisplayInfo,
  EditScheduleEntry,
  EntryFieldDescriptor,
  EntryFieldRole,
  EntryStatus,
  GlobalToggleInfo,
  ScheduleEntry,
} from "../types/common";

const MAX_ENTRIES = 10;
const ENTRY_REGEX =
  /^(?<hour>\d{2})(?<minute>\d{2})(?<amount>\d{2})(?<status>\d{2})$/;
/** `[switch,entry,entry,...]`, e.g. `[1,08300501,18001000]`. */
const STATE_REGEX = /^\[(?<globalToggle>[01])(?<entries>(,\d{8})*)\]$/;

export interface XiaomiSmartPetFeeder2DeviceConfig {
  type: "xiaomi-smart-feeder-2";
  entity: string;
}

function pad2(n: number): string {
  return n.toString().padStart(2, "0");
}

function parseEntryToken(token: string): Omit<ScheduleEntry, "key"> | null {
  const m = token.match(ENTRY_REGEX);
  if (!m || !m.groups) return null;
  const hour = parseInt(m.groups.hour, 10);
  const minute = parseInt(m.groups.minute, 10);
  const value = parseInt(m.groups.amount, 10);
  // At midnight the feeder sets every entry back to `01`, so `00` is a skip.
  const status =
    m.groups.status === "00" ? EntryStatus.SKIPPED : EntryStatus.PENDING;
  return { hour, minute, values: [value], status };
}

function encodeEntryToken(
  hour: number,
  minute: number,
  value: number,
  skipped: boolean
): string {
  return `${pad2(hour)}${pad2(minute)}${pad2(value)}${skipped ? "00" : "01"}`;
}

interface FeederState {
  globalToggle: string;
  entryTokens: string[];
}

/** `null` until the feeder's schedule has been read, e.g. while `unknown`. */
function parseRawValue(raw: string | undefined): FeederState | null {
  const match = raw?.trim().match(STATE_REGEX);
  if (!match?.groups) return null;
  const { globalToggle, entries } = match.groups;
  return { globalToggle, entryTokens: entries.split(",").slice(1) };
}

/**
 * The feeder has no ids, and positions shift when its list changes, so an entry
 * is known by its content. Identical ones are numbered.
 */
function entryKeys(entryTokens: string[]): string[] {
  return entryTokens.map((token, index) => {
    const before = entryTokens.slice(0, index).filter((t) => t === token);
    return `${token}#${before.length}`;
  });
}

function serialize(globalToggle: string, entryTokens: string[]): string {
  return `[${[globalToggle, ...entryTokens].join(",")}]`;
}

export default class XiaomiSmartPetFeeder2 extends Device<XiaomiSmartPetFeeder2DeviceConfig> {
  private get feederState(): FeederState | null {
    return parseRawValue(this.hass.states[this.deviceConfig.entity]?.state);
  }

  /** For writing: every write replaces the schedule, so it must be known. */
  private requireFeederState(): FeederState {
    const state = this.feederState;
    if (!state) {
      throw new Error("The feeder's current schedule is not known yet");
    }
    return state;
  }

  get capabilities(): DeviceCapabilities {
    const canWrite = this.feederState !== null;
    return {
      hasEntryToggle: false,
      hasGlobalToggle: true,
      canAddEntries: canWrite,
      canRemoveEntries: canWrite,
      canEditEntries: canWrite,
      maxEntries: MAX_ENTRIES,
      weeklySchedule: false,
      hasTodaySkip: canWrite,
      hasEntryLabel: false,
      callSound: false,
    };
  }

  get entryFields(): EntryFieldDescriptor[] {
    return [
      {
        role: EntryFieldRole.QUANTITY,
        config: { min: 1, max: 15, step: 1 },
      },
    ];
  }

  getWatchedEntities(): string[] {
    return [this.deviceConfig.entity];
  }

  getDisplayInfo(): DeviceDisplayInfo {
    const state = this.hass.states[this.deviceConfig.entity];
    return {
      name: state?.attributes.friendly_name,
      icon: state?.attributes.icon,
    };
  }

  isAvailable(): boolean {
    return this.feederState !== null;
  }

  getSchedule(): ScheduleEntry[] {
    const entryTokens = this.feederState?.entryTokens ?? [];
    const keys = entryKeys(entryTokens);
    const schedules: ScheduleEntry[] = [];
    for (let i = 0; i < entryTokens.length && i < MAX_ENTRIES; i++) {
      const parsed = parseEntryToken(entryTokens[i]);
      if (!parsed) continue;
      schedules.push({ key: keys[i], ...parsed });
    }
    return schedules.sort((a, b) => a.hour - b.hour || a.minute - b.minute);
  }

  getGlobalToggle(): GlobalToggleInfo | null {
    const state = this.feederState;
    return state && { state: state.globalToggle === "1" };
  }

  getDisplayStatus(entry: ScheduleEntry): EntryStatus {
    const { status } = entry;

    if (status === EntryStatus.PENDING) {
      const globalToggle = this.getGlobalToggle();
      if (globalToggle?.state === false) {
        return EntryStatus.DISABLED;
      }
      return EntryStatus.NONE;
    }

    return status;
  }

  private async writeState(globalToggle: string, entryTokens: string[]) {
    await this.hass.callService("text", "set_value", {
      entity_id: this.deviceConfig.entity,
      value: serialize(globalToggle, entryTokens),
    });
  }

  async addEntry(entry: EditScheduleEntry): Promise<void> {
    const { globalToggle, entryTokens } = this.requireFeederState();
    if (entryTokens.length >= MAX_ENTRIES) return;
    entryTokens.push(
      encodeEntryToken(entry.hour, entry.minute, entry.values[0], false)
    );
    await this.writeState(globalToggle, entryTokens);
  }

  /** Replace one entry's token, or remove it by returning `null`. */
  private async updateEntry(
    key: string,
    update: (entry: Omit<ScheduleEntry, "key">) => string | null
  ): Promise<void> {
    const { globalToggle, entryTokens } = this.requireFeederState();
    const index = entryKeys(entryTokens).indexOf(key);
    const entry = parseEntryToken(entryTokens[index] ?? "");
    if (!entry) throw new Error("The entry is no longer in the schedule");
    const token = update(entry);
    entryTokens.splice(index, 1, ...(token === null ? [] : [token]));
    await this.writeState(globalToggle, entryTokens);
  }

  async editEntry(entry: EditScheduleEntry): Promise<void> {
    if (entry.key === null) return;
    const { hour, minute, values } = entry;
    await this.updateEntry(entry.key, ({ status }) =>
      encodeEntryToken(hour, minute, values[0], status === EntryStatus.SKIPPED)
    );
  }

  async removeEntry(entry: ScheduleEntry): Promise<void> {
    await this.updateEntry(entry.key, () => null);
  }

  /** The feeder can't keep an entry off, only skip it for today. */
  async toggleEntry(): Promise<void> {}

  /**
   * Not offered while the main switch is off: the feeder then keeps its skips
   * past midnight.
   */
  canSkipEntryForToday(entry: ScheduleEntry): boolean {
    return (
      entry.status === EntryStatus.PENDING &&
      this.getGlobalToggle()?.state === true &&
      this.isStillToCome(entry)
    );
  }

  canUnskipEntryForToday(entry: ScheduleEntry): boolean {
    return entry.status === EntryStatus.SKIPPED && this.isStillToCome(entry);
  }

  async setEntrySkipForToday(
    entry: ScheduleEntry,
    skip: boolean
  ): Promise<void> {
    await this.updateEntry(entry.key, ({ hour, minute, values }) =>
      encodeEntryToken(hour, minute, values[0], skip)
    );
  }

  async setGlobalToggle(enabled: boolean): Promise<void> {
    const { entryTokens } = this.requireFeederState();
    await this.writeState(enabled ? "1" : "0", entryTokens);
  }

  getNewEntryDefaults(): EditScheduleEntry {
    return {
      key: null,
      hour: 0,
      minute: 0,
      values: this.entryFields.map((field) => field.config.min),
    };
  }
}
