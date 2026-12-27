import {
  AlternateUnitConfig,
  AmountConfig,
  Device,
  DeviceCapabilities,
  DeviceConfigError,
  DeviceDisplayInfo,
  EditScheduleEntry,
  EntryLabelConstraints,
  EntryFieldDescriptor,
  EntryFieldRole,
  EntryStatus,
  GlobalToggleInfo,
  NativeStatusDisplay,
  ScheduleEntry,
  WeeklySchedulePolicy,
  isEntryStatus,
} from "../types/common";
import { HomeAssistant } from "../types/ha";
import {
  ALL_WEEKDAYS,
  getMinutesOfDay,
  sortWeekdays,
  Weekday,
} from "../types/weekday";

const DOMAIN_PRIORITY: Record<string, number> = {
  switch: 0,
  binary_sensor: 1,
  sensor: 2,
};

const DEFAULT_MAX_ENTRIES = 10;

export interface OpenPetBowlBaseConfig {
  type: string;
  /** Home Assistant device registry id. */
  device_id?: string;
  /** Override schedule entity when discovery is ambiguous. */
  entity?: string;
}

export interface OpenPetBowlDeviceConfig extends OpenPetBowlBaseConfig {
  type: "openpetbowl";
}

export interface OpenPetBowlAmount {
  min: number;
  max: number;
  step: number;
  unit?: string;
  alternate_unit?: AlternateUnitConfig;
}

export interface OpenPetBowlActions {
  set?: string;
  add?: string;
  edit?: string;
  remove?: string;
  skip_today?: string;
  unskip_today?: string;
  enable?: string;
  disable?: string;
}

export interface OpenPetBowlLabels {
  required?: boolean;
  min_length?: number;
  max_length?: number;
  /** Regular expression the whole label must match, as in HTML `pattern`. */
  pattern?: string;
}

export interface OpenPetBowlCapabilities {
  compartments: number;
  amount: OpenPetBowlAmount;
  /** Most rows the feeder can store. */
  max_entries?: number;
  weekly?: boolean | { allow_never?: boolean };
  today_skip?: boolean;
  global_toggle?: boolean;
  /** Each row can be switched on and off by itself. */
  entry_toggle?: boolean;
  /** Each row can play a sound to call the pet. */
  call_sound?: boolean;
  labels?: boolean | OpenPetBowlLabels;
  actions?: OpenPetBowlActions;
}

export interface OpenPetBowlRow {
  key: string;
  hour: number;
  minute: number;
  values: number[];
  weekdays?: number[];
  label?: string;
  status?: string;
  native_status?: string | null;
  enabled?: boolean;
  today?: boolean;
  readonly?: boolean;
  call_sound?: boolean;
}

/** Row as sent back in the `set` action. */
interface OpenPetBowlWriteRow {
  /** Missing on a new row: the provider assigns keys, not the card. */
  key?: string;
  hour: number;
  minute: number;
  values: number[];
  weekdays?: readonly Weekday[];
  label?: string;
  enabled?: boolean;
  call_sound?: boolean;
}

function coerceInt(v: unknown, fallback: number): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const p = parseInt(v, 10);
    if (Number.isFinite(p)) return p;
  }
  return fallback;
}

function isAmountShape(v: unknown): v is OpenPetBowlAmount {
  if (!v || typeof v !== "object") return false;
  const rec = v as Record<string, unknown>;
  return (
    typeof rec.min === "number" &&
    typeof rec.max === "number" &&
    typeof rec.step === "number"
  );
}

function isAlternateUnitShape(v: unknown): v is AlternateUnitConfig {
  if (!v || typeof v !== "object") return false;
  const rec = v as Record<string, unknown>;
  const unit = rec.unit_of_measurement;
  return (
    (typeof unit === "string" || (!!unit && typeof unit === "object")) &&
    typeof rec.conversion_factor === "number" &&
    Number.isFinite(rec.conversion_factor)
  );
}

/** Keep `alternate_unit` only when the device sent a usable one. */
function sanitizeAmount(amount: OpenPetBowlAmount): AmountConfig {
  const { alternate_unit, ...rest } = amount;
  return isAlternateUnitShape(alternate_unit)
    ? { ...rest, alternate_unit }
    : rest;
}

export function isOpenPetBowlCapabilities(
  v: unknown
): v is OpenPetBowlCapabilities {
  if (!v || typeof v !== "object") return false;
  const rec = v as Record<string, unknown>;
  return (
    (rec.compartments === 1 || rec.compartments === 2) &&
    isAmountShape(rec.amount)
  );
}

function labelConstraints(
  labels: OpenPetBowlCapabilities["labels"]
): false | EntryLabelConstraints {
  if (!labels) return false;
  const rules: OpenPetBowlLabels = typeof labels === "object" ? labels : {};
  const required = !!rules.required;
  return {
    required,
    minLength: coerceInt(rules.min_length, required ? 1 : 0),
    maxLength: coerceInt(rules.max_length, 50),
    // A required label must not be only whitespace.
    pattern: rules.pattern || (required ? ".*\\S.*" : ".*"),
  };
}

function weeklyPolicy(
  weekly: OpenPetBowlCapabilities["weekly"]
): WeeklySchedulePolicy {
  if (weekly === false) return false;
  return {
    allowNever: typeof weekly === "object" && !!weekly?.allow_never,
  };
}

/** The provider's own id is sent back exactly as published. */
function parseProviderDeviceId(raw: unknown): string | number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "") return raw;
  return null;
}

export function isOpenPetBowlAttrs(
  attrs: Record<string, unknown> | undefined
): boolean {
  if (!attrs) return false;
  return (
    isOpenPetBowlCapabilities(attrs.capabilities) &&
    // `null` means the provider has not read the schedule yet.
    (Array.isArray(attrs.schedule) || attrs.schedule === null)
  );
}

function domainOf(entityId: string): string {
  return entityId.split(".")[0] ?? "";
}

function parseService(
  qualified: string
): { domain: string; service: string } | null {
  const dot = qualified.indexOf(".");
  if (dot <= 0) return null;
  return { domain: qualified.slice(0, dot), service: qualified.slice(dot + 1) };
}

function findOpenPetBowlEntity(
  hass: HomeAssistant,
  deviceId: string
): string | undefined {
  const entities = hass.entities;
  if (!entities) return undefined;
  const matches: { id: string; rank: number }[] = [];
  for (const entityId in entities) {
    const entity = entities[entityId];
    if (!entity || entity.device_id !== deviceId) continue;
    const state = hass.states[entityId];
    if (!isOpenPetBowlAttrs(state?.attributes)) continue;
    matches.push({
      id: entityId,
      rank: DOMAIN_PRIORITY[domainOf(entityId)] ?? 9,
    });
  }
  matches.sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
  return matches[0]?.id;
}

function rowToSchedule(row: OpenPetBowlRow): ScheduleEntry {
  const status = isEntryStatus(row.status) ? row.status : EntryStatus.PENDING;
  const wds = Array.isArray(row.weekdays)
    ? sortWeekdays(row.weekdays.filter((n) => n >= 1 && n <= 7) as Weekday[])
    : undefined;
  return {
    key: String(row.key),
    hour: coerceInt(row.hour, 0),
    minute: coerceInt(row.minute, 0),
    values: Array.isArray(row.values)
      ? row.values.map((n) => coerceInt(n, 0))
      : [0],
    label: row.label ?? "",
    status,
    weekdays: wds?.length === ALL_WEEKDAYS.length ? undefined : wds,
    readonly: !!row.readonly,
    callSound: row.call_sound,
  };
}

interface ResolvedConfig {
  scheduleEntity: string | null;
  providerDeviceId: string | number | null;
  /** False until the provider has published the feeder's actual rows. */
  scheduleKnown: boolean;
  errors: DeviceConfigError[];
}

function resolveConfig(
  config: OpenPetBowlBaseConfig,
  hass: HomeAssistant
): ResolvedConfig {
  const errors: DeviceConfigError[] = [];
  let scheduleEntity = config.entity;
  if (!scheduleEntity && config.device_id) {
    scheduleEntity = findOpenPetBowlEntity(hass, config.device_id);
  }
  if (!scheduleEntity) {
    errors.push({ field: "device.entity" });
  }
  const st = scheduleEntity ? hass.states[scheduleEntity] : undefined;
  const scheduleKnown =
    isOpenPetBowlAttrs(st?.attributes) &&
    Array.isArray(st?.attributes?.schedule);
  const providerDeviceId = parseProviderDeviceId(st?.attributes?.device_id);
  if (config.device_id && scheduleEntity && providerDeviceId === null) {
    errors.push({ field: "device" });
  }
  return {
    scheduleEntity: scheduleEntity ?? null,
    providerDeviceId,
    scheduleKnown,
    errors,
  };
}

/**
 * Generic OpenPetBowl reader/writer. YAML is `device_id` (HA registry id).
 * Discovers the schedule entity by capabilities + `schedule[]`.
 */
export default class OpenPetBowlDevice<
  TConfig extends OpenPetBowlBaseConfig = OpenPetBowlDeviceConfig,
> extends Device<TConfig> {
  protected resolved: ResolvedConfig;
  protected nativeStatusByKey = new Map<string, string>();
  /** Provider's verdict on whether each row runs today, by key. */
  protected todayByKey = new Map<string, boolean>();
  /** Each row's own on/off state, by key. Missing means on. */
  protected enabledByKey = new Map<string, boolean>();

  constructor(deviceConfig: TConfig, hass: HomeAssistant) {
    super(deviceConfig, hass);
    this.resolved = resolveConfig(deviceConfig, hass);
  }

  updateHass(hass: HomeAssistant): void {
    super.updateHass(hass);
    this.resolved = resolveConfig(this.deviceConfig, hass);
  }

  protected get attrs(): Record<string, unknown> {
    const id = this.resolved.scheduleEntity;
    if (!id) return {};
    return (this.hass.states[id]?.attributes ?? {}) as Record<string, unknown>;
  }

  protected get bowlCapabilities(): OpenPetBowlCapabilities | null {
    const caps = this.attrs.capabilities;
    return isOpenPetBowlCapabilities(caps) ? caps : null;
  }

  get capabilities(): DeviceCapabilities {
    const caps = this.bowlCapabilities;
    // Writing on top of an unread schedule could erase it, see `set`.
    const canWrite =
      !!this.deviceConfig.device_id && this.resolved.scheduleKnown;
    const actions = caps?.actions ?? {};
    return {
      hasEntryToggle:
        canWrite &&
        !!caps?.entry_toggle &&
        ((!!actions.enable && !!actions.disable) || !!actions.set),
      hasGlobalToggle: !!caps?.global_toggle,
      canAddEntries: canWrite && (!!actions.add || !!actions.set),
      canRemoveEntries: canWrite && (!!actions.remove || !!actions.set),
      canEditEntries: canWrite && (!!actions.edit || !!actions.set),
      maxEntries: coerceInt(caps?.max_entries, DEFAULT_MAX_ENTRIES),
      weeklySchedule: weeklyPolicy(caps?.weekly),
      hasTodaySkip: !!caps?.today_skip && this.resolved.scheduleKnown,
      hasEntryLabel: labelConstraints(caps?.labels),
      callSound: caps?.call_sound ? { mode: "on_off" } : false,
    };
  }

  get entryFields(): EntryFieldDescriptor[] {
    const caps = this.bowlCapabilities;
    const amount: AmountConfig = caps?.amount
      ? sanitizeAmount(caps.amount)
      : { min: 1, max: 50, step: 1 };
    const n = caps?.compartments ?? 1;
    if (n >= 2) {
      return [
        {
          role: EntryFieldRole.QUANTITY,
          config: amount,
          compartmentColor: "blue",
        },
        {
          role: EntryFieldRole.QUANTITY,
          config: amount,
          compartmentColor: "orange",
        },
      ];
    }
    return [{ role: EntryFieldRole.QUANTITY, config: amount }];
  }

  getWatchedEntities(): string[] {
    return this.resolved.scheduleEntity ? [this.resolved.scheduleEntity] : [];
  }

  getConfigErrors(): DeviceConfigError[] {
    return this.resolved.errors;
  }

  getDisplayInfo(): DeviceDisplayInfo {
    const id = this.resolved.scheduleEntity;
    if (!id) return {};
    const st = this.hass.states[id];
    return { name: st?.attributes.friendly_name, icon: st?.attributes.icon };
  }

  isAvailable(): boolean {
    const id = this.resolved.scheduleEntity;
    if (!id) return false;
    const st = this.hass.states[id];
    if (!st || st.state === "unavailable") return false;
    return st.attributes.schedule !== null;
  }

  getSchedule(): ScheduleEntry[] {
    this.nativeStatusByKey.clear();
    this.todayByKey.clear();
    this.enabledByKey.clear();
    const raw = this.attrs.schedule;
    if (!Array.isArray(raw)) return [];
    return (raw as OpenPetBowlRow[]).map((row) => {
      const key = String(row.key);
      if (row.native_status) {
        this.nativeStatusByKey.set(key, row.native_status);
      }
      if (typeof row.today === "boolean") {
        this.todayByKey.set(key, row.today);
      }
      if (typeof row.enabled === "boolean") {
        this.enabledByKey.set(key, row.enabled);
      }
      return rowToSchedule(row);
    });
  }

  /**
   * Without a weekly schedule the card has no weekdays to reason about, so it
   * defers to the provider's `today`. A device may still run a row only on
   * some days (a PetKit D1/Mini keeps one plan-level weekday mask that has no
   * per-entry equivalent) and must not be offered a skip on the other days.
   *
   * With a weekly schedule, only a row without any weekdays defers to `today`:
   * it does not repeat, but may still run once today.
   */
  entryAppliesToday(entry: ScheduleEntry): boolean {
    if (!this.capabilities.weeklySchedule) {
      return this.todayByKey.get(entry.key) ?? true;
    }
    if (entry.weekdays?.length === 0) {
      return this.todayByKey.get(entry.key) ?? false;
    }
    return super.entryAppliesToday(entry);
  }

  getGlobalToggle(): GlobalToggleInfo | null {
    if (!this.capabilities.hasGlobalToggle) return null;
    const id = this.resolved.scheduleEntity;
    if (!id) return null;
    const st = this.hass.states[id];
    if (!st) return null;
    const on = st.state === "on" || st.state === "true";
    return { state: on };
  }

  getDisplayStatus(entry: ScheduleEntry): EntryStatus {
    return entry.status;
  }

  /**
   * The card has no label or icon for an arbitrary provider's native statuses,
   * but passing the key on lets `display:` and stylesheets target them.
   */
  getNativeStatusDisplay(
    entry: ScheduleEntry
  ): NativeStatusDisplay | undefined {
    const key = this.nativeStatusByKey.get(entry.key);
    return key ? { key } : undefined;
  }

  isEntryEnabled(entry: ScheduleEntry): boolean {
    return (
      this.enabledByKey.get(entry.key) ?? entry.status !== EntryStatus.DISABLED
    );
  }

  /** A meal can only be skipped or restored before its time has come. */
  private isStillToCome({ hour, minute }: ScheduleEntry): boolean {
    return hour * 60 + minute > getMinutesOfDay(this.hass.config.time_zone);
  }

  canSkipEntryForToday(entry: ScheduleEntry): boolean {
    if (!this.capabilities.hasTodaySkip) return false;
    return (
      entry.status === EntryStatus.PENDING &&
      this.entryAppliesToday(entry) &&
      this.isStillToCome(entry)
    );
  }

  canUnskipEntryForToday(entry: ScheduleEntry): boolean {
    if (!this.capabilities.hasTodaySkip) return false;
    return entry.status === EntryStatus.SKIPPED && this.isStillToCome(entry);
  }

  protected async callAction(
    qualified: string | undefined,
    data: Record<string, unknown>
  ): Promise<boolean> {
    if (!qualified) return false;
    const parsed = parseService(qualified);
    if (!parsed) return false;
    await this.hass.callService(parsed.domain, parsed.service, data);
    return true;
  }

  protected servicePayload(
    extra: Record<string, unknown>
  ): Record<string, unknown> {
    return { device_id: this.resolved.providerDeviceId, ...extra };
  }

  /** Only sent to providers that asked for it; others may reject the field. */
  protected callSoundPayload(
    callSound: boolean | undefined
  ): Pick<OpenPetBowlWriteRow, "call_sound"> {
    return this.bowlCapabilities?.call_sound ? { call_sound: !!callSound } : {};
  }

  async addEntry(entry: EditScheduleEntry): Promise<void> {
    const actions = this.bowlCapabilities?.actions ?? {};
    const payload = this.servicePayload({
      hour: entry.hour,
      minute: entry.minute,
      values: [...entry.values],
      weekdays: entry.weekdays,
      label: entry.label,
      ...this.callSoundPayload(entry.callSound),
    });
    if (await this.callAction(actions.add, payload)) return;
    const rows = this.getSchedule().map((e) => this.toWriteRow(e));
    const { key: _key, ...newRow } = this.toWriteRow(
      this.toScheduleFromEdit(entry)
    );
    if (newRow.enabled !== undefined) newRow.enabled = true;
    await this.writeFullSchedule([...rows, newRow]);
  }

  async editEntry(entry: EditScheduleEntry): Promise<void> {
    if (entry.key === null) return;
    const actions = this.bowlCapabilities?.actions ?? {};
    const payload = this.servicePayload({
      key: entry.key,
      hour: entry.hour,
      minute: entry.minute,
      values: [...entry.values],
      weekdays: entry.weekdays,
      label: entry.label,
      ...this.callSoundPayload(entry.callSound),
    });
    if (await this.callAction(actions.edit, payload)) return;
    const next = this.getSchedule().map((row) =>
      row.key === entry.key
        ? { ...this.toScheduleFromEdit(entry), status: row.status }
        : row
    );
    await this.writeFullSchedule(next.map((e) => this.toWriteRow(e)));
  }

  async removeEntry(entry: ScheduleEntry): Promise<void> {
    const actions = this.bowlCapabilities?.actions ?? {};
    if (
      await this.callAction(
        actions.remove,
        this.servicePayload({ key: entry.key })
      )
    ) {
      return;
    }
    await this.writeFullSchedule(
      this.getSchedule()
        .filter((s) => s.key !== entry.key)
        .map((e) => this.toWriteRow(e))
    );
  }

  async toggleEntry(entry: ScheduleEntry): Promise<void> {
    if (!this.capabilities.hasEntryToggle) return;
    const actions = this.bowlCapabilities?.actions ?? {};
    const enable = !this.isEntryEnabled(entry);
    // Use the pair or neither, so both directions go the same way.
    if (actions.enable && actions.disable) {
      await this.callAction(
        enable ? actions.enable : actions.disable,
        this.servicePayload({ key: entry.key })
      );
      return;
    }
    const entries = this.getSchedule();
    this.enabledByKey.set(entry.key, enable);
    await this.writeFullSchedule(entries.map((e) => this.toWriteRow(e)));
  }

  async setGlobalToggle(enabled: boolean): Promise<void> {
    const id = this.resolved.scheduleEntity;
    if (!id || !this.capabilities.hasGlobalToggle) return;
    await this.hass.callService("switch", enabled ? "turn_on" : "turn_off", {
      entity_id: id,
    });
  }

  async setEntrySkipForToday(
    entry: ScheduleEntry,
    skip: boolean
  ): Promise<void> {
    const actions = this.bowlCapabilities?.actions ?? {};
    const qualified = skip ? actions.skip_today : actions.unskip_today;
    await this.callAction(qualified, this.servicePayload({ key: entry.key }));
  }

  protected toWriteRow(e: ScheduleEntry): OpenPetBowlWriteRow {
    return {
      key: e.key,
      hour: e.hour,
      minute: e.minute,
      values: [...e.values],
      weekdays: e.weekdays,
      label: e.label,
      ...(this.bowlCapabilities?.entry_toggle && {
        enabled: this.isEntryEnabled(e),
      }),
      ...this.callSoundPayload(e.callSound),
    };
  }

  /** Replaces every row on the feeder, so it needs the current ones. */
  protected async writeFullSchedule(
    schedule: OpenPetBowlWriteRow[]
  ): Promise<void> {
    if (!this.resolved.scheduleKnown) {
      throw new Error("The feeder's current schedule is not known yet");
    }
    const actions = this.bowlCapabilities?.actions ?? {};
    await this.callAction(actions.set, this.servicePayload({ schedule }));
  }

  protected toScheduleFromEdit(e: EditScheduleEntry): ScheduleEntry {
    return {
      key: e.key ?? `${e.hour}:${e.minute}`,
      hour: e.hour,
      minute: e.minute,
      values: [...e.values],
      label: e.label?.trim() ? e.label : "",
      status: EntryStatus.PENDING,
      weekdays: e.weekdays,
      callSound: e.callSound,
    };
  }

  getNewEntryDefaults(): EditScheduleEntry {
    const fields = this.entryFields;
    const values =
      fields.length > 1
        ? [fields[0]?.config.min ?? 1, 0]
        : [fields[0]?.config.min ?? 1];
    return {
      key: null,
      hour: 0,
      minute: 0,
      values,
      label: "",
      weekdays: undefined,
      // Quiet default: user opts in to calling sound in the editor.
      callSound: this.bowlCapabilities?.call_sound ? false : undefined,
    };
  }
}
