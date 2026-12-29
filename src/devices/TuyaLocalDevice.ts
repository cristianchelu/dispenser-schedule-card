import {
  Device,
  DeviceCapabilities,
  DeviceConfigError,
  DeviceDisplayInfo,
  EditScheduleEntry,
  EntryFieldDescriptor,
  EntryFieldRole,
  EntryStatus,
  GlobalToggleInfo,
  ScheduleEntry,
} from "../types/common";
import { ALL_WEEKDAYS, Weekday } from "../types/weekday";
import { contentKeys } from "./contentKeys";

export const DEFAULT_MAX_ENTRIES = 10;
export const DEFAULT_MAX_AMOUNT = 10;
const MEAL_BYTES = 5;
const EVERY_DAY = 0b1111111;

export interface TuyaLocalDeviceConfig {
  type: "tuya-local";
  /** The feeder's `text.*_meal_plan` entity. */
  entity: string;
  max_amount?: number;
  max_entries?: number;
}

/** One meal as stored on the feeder. */
interface Meal {
  /** One bit per weekday. None set means the meal does not repeat. */
  days: number;
  hour: number;
  minute: number;
  amount: number;
  enabled: boolean;
}

function decodeBase64(raw: string): number[] | null {
  try {
    return Array.from(atob(raw), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

function chunk(bytes: number[], size: number): number[][] {
  return Array.from({ length: Math.ceil(bytes.length / size) }, (_, i) =>
    bytes.slice(i * size, (i + 1) * size)
  );
}

/** Some feeders have no weekdays and leave that byte out. */
function fitsWithoutWeekdays(bytes: number[]): boolean {
  return chunk(bytes, MEAL_BYTES - 1).every(
    ([hour, minute, , enabled]) => hour <= 23 && minute <= 59 && enabled <= 1
  );
}

/** `null` for anything that is not certain to be a list of 5-byte meals. */
function parsePlan(raw: string): Meal[] | null {
  const bytes = decodeBase64(raw);
  if (!bytes || bytes.length % MEAL_BYTES !== 0) return null;
  if (bytes.length > 0 && fitsWithoutWeekdays(bytes)) return null;
  const meals: Meal[] = [];
  for (const [days, hour, minute, amount, enabled] of chunk(
    bytes,
    MEAL_BYTES
  )) {
    if (days > EVERY_DAY || hour > 23 || minute > 59 || enabled > 1) {
      return null;
    }
    meals.push({ days, hour, minute, amount, enabled: enabled === 1 });
  }
  return meals;
}

function serializePlan(meals: Meal[]): string {
  const bytes = meals.flatMap(({ days, hour, minute, amount, enabled }) => [
    days,
    hour,
    minute,
    amount,
    enabled ? 1 : 0,
  ]);
  return btoa(String.fromCharCode(...bytes));
}

/** Monday is the highest of the seven bits, Sunday the lowest. */
function dayMask(weekday: Weekday): number {
  return 1 << (Weekday.Sunday - weekday);
}

function toDays(weekdays: readonly Weekday[] | undefined): number {
  return (weekdays ?? ALL_WEEKDAYS).reduce(
    (days, weekday) => days | dayMask(weekday),
    0
  );
}

function toWeekdays(days: number): Weekday[] | undefined {
  if (days === EVERY_DAY) return undefined;
  return ALL_WEEKDAYS.filter((weekday) => days & dayMask(weekday));
}

function mealKeys(meals: Meal[]): string[] {
  return contentKeys(meals.map((meal) => Object.values(meal).join("/")));
}

/** Feeders in the Tuya Local integration, which exposes the raw meal plan. */
export default class TuyaLocalDevice extends Device<TuyaLocalDeviceConfig> {
  /** `null` until the feeder's plan has been read, e.g. while `unknown`. */
  private get plan(): Meal[] | null {
    const raw = this.hass.states[this.deviceConfig.entity]?.state;
    return raw === undefined ? null : parsePlan(raw.trim());
  }

  private get maxEntries(): number {
    return this.deviceConfig.max_entries ?? DEFAULT_MAX_ENTRIES;
  }

  get capabilities(): DeviceCapabilities {
    const canWrite = this.isAvailable();
    return {
      hasEntryToggle: canWrite,
      hasGlobalToggle: false,
      canAddEntries: canWrite,
      canRemoveEntries: canWrite,
      canEditEntries: canWrite,
      maxEntries: this.maxEntries,
      weeklySchedule: { allowNever: true },
      hasTodaySkip: false,
      hasEntryLabel: false,
      callSound: false,
    };
  }

  get entryFields(): EntryFieldDescriptor[] {
    const max = this.deviceConfig.max_amount ?? DEFAULT_MAX_AMOUNT;
    return [
      { role: EntryFieldRole.QUANTITY, config: { min: 1, max, step: 1 } },
    ];
  }

  getWatchedEntities(): string[] {
    return [this.deviceConfig.entity];
  }

  /** Tell a plan the card can't read from a feeder that is offline. */
  getConfigErrors(): DeviceConfigError[] {
    const state = this.hass.states[this.deviceConfig.entity]?.state;
    const hasState =
      state !== undefined && state !== "unknown" && state !== "unavailable";
    return hasState && this.plan === null
      ? [{ field: "device.entity", reason: "unsupported" }]
      : [];
  }

  getDisplayInfo(): DeviceDisplayInfo {
    const state = this.hass.states[this.deviceConfig.entity];
    return {
      name: state?.attributes.friendly_name,
      icon: state?.attributes.icon,
    };
  }

  isAvailable(): boolean {
    return this.plan !== null;
  }

  getSchedule(): ScheduleEntry[] {
    const meals = this.plan ?? [];
    const keys = mealKeys(meals);
    return meals
      .map((meal, index) => ({
        key: keys[index],
        hour: meal.hour,
        minute: meal.minute,
        values: [meal.amount],
        weekdays: toWeekdays(meal.days),
        status: meal.enabled ? EntryStatus.NONE : EntryStatus.DISABLED,
      }))
      .sort((a, b) => a.hour - b.hour || a.minute - b.minute);
  }

  getGlobalToggle(): GlobalToggleInfo | null {
    return null;
  }

  getDisplayStatus(entry: ScheduleEntry): EntryStatus {
    return entry.status;
  }

  private toMeal(entry: EditScheduleEntry, enabled: boolean): Meal {
    return {
      days: toDays(entry.weekdays),
      hour: entry.hour,
      minute: entry.minute,
      amount: entry.values[0],
      enabled,
    };
  }

  /** Every write replaces the whole plan, so the current one must be known. */
  private async updatePlan(update: (meals: Meal[]) => Meal[]): Promise<void> {
    const { plan } = this;
    if (!plan) {
      throw new Error("The feeder's current schedule is not known yet");
    }
    await this.hass.callService("text", "set_value", {
      entity_id: this.deviceConfig.entity,
      value: serializePlan(update(plan)),
    });
  }

  /** Replace one meal, or remove it by returning `null`. */
  private async updateMeal(
    key: string,
    update: (meal: Meal) => Meal | null
  ): Promise<void> {
    await this.updatePlan((meals) => {
      const index = mealKeys(meals).indexOf(key);
      if (index === -1) {
        throw new Error("The entry is no longer in the schedule");
      }
      const updated = [...meals];
      const meal = update(meals[index]);
      updated.splice(index, 1, ...(meal ? [meal] : []));
      return updated;
    });
  }

  async addEntry(entry: EditScheduleEntry): Promise<void> {
    await this.updatePlan((meals) => {
      if (meals.length >= this.maxEntries) {
        throw new Error("The feeder's schedule is full");
      }
      return [...meals, this.toMeal(entry, true)];
    });
  }

  async editEntry(entry: EditScheduleEntry): Promise<void> {
    if (entry.key === null) return;
    await this.updateMeal(entry.key, ({ enabled }) =>
      this.toMeal(entry, enabled)
    );
  }

  async removeEntry(entry: ScheduleEntry): Promise<void> {
    await this.updateMeal(entry.key, () => null);
  }

  async toggleEntry(entry: ScheduleEntry): Promise<void> {
    await this.updateMeal(entry.key, (meal) => ({
      ...meal,
      enabled: !meal.enabled,
    }));
  }

  async setGlobalToggle(): Promise<void> {}

  getNewEntryDefaults(): EditScheduleEntry {
    return {
      key: null,
      hour: 0,
      minute: 0,
      values: this.entryFields.map((field) => field.config.min),
    };
  }
}
