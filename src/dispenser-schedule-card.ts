import { html, LitElement, nothing, unsafeCSS } from "lit";
import { live } from "lit/directives/live.js";
import { ref } from "lit/directives/ref.js";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import { STATE_NOT_RUNNING } from "home-assistant-js-websocket";
import { formatFraction } from "./fraction";
import { formatTime } from "./formatTime";

import { customElement } from "lit/decorators/custom-element.js";

import {
  Device,
  EntryFieldDescriptor,
  EntryFieldRole,
  EntryStatus,
  ScheduleEntry,
  EditScheduleEntry,
} from "./types/common";
import type { PropertyValues, TemplateResult } from "lit";
import {
  Weekday,
  formatWeekday,
  formatWeekdays,
  getFirstWeekdayOfLocale,
  weekdaysInLocaleOrder,
} from "./types/weekday";
import {
  canonicalizeWeekdays,
  getEditableWeekdays,
  hasSelectedWeekdays,
  isEveryDayWeekdays,
  isNeverRepeatWeekdays,
  toggleEditableWeekday,
  weekdaysEqual,
  type WeekdayPolicy,
} from "./types/scheduleWeekdays";

import {
  DefaultDisplayConfig,
  DispenserScheduleCardConfig,
  type ConfigEditableOption,
} from "./types/config";

import {
  type HomeAssistant,
  type LovelaceGridOptions,
  EMPTY_HOME_ASSISTANT,
} from "./types/ha";
import localize from "./localization";
import { memoize } from "./memoize";
import { createDevice } from "./devices";
import { renderEntityRow } from "./rows/entityRow";

import {
  canShowEntryDialog,
  showEntryDialog,
  type EntryForm,
} from "./entry-dialog";

import DispenserScheduleCardStyles from "./dispenser-schedule-card.css";
import EntryFormStyles from "./entry-form.css";

import "./editor/dispenser-schedule-card-editor";
import { detectDevice } from "./editor/devices";
import { loadHaForm } from "./editor/ha-form";

/** How long the feeder gets to follow its switch, as in HA's own toggles. */
const TOGGLE_TIMEOUT_MS = 2000;

/** Not promised to custom cards, so there has to be a way without it. */
const canShowButtonGroup = () => !!customElements.get("wa-button-group");

const pluralRules = memoize((language) => new Intl.PluralRules(language));

const createEntityNotFoundWarning = (hass: HomeAssistant, entityId?: string) =>
  hass.config.state !== STATE_NOT_RUNNING
    ? hass.localize("ui.panel.lovelace.warning.entity_not_found", {
        entity: entityId || "[empty]",
      })
    : hass.localize("ui.panel.lovelace.warning.starting");

/** `ha-input` and similar expose the same validation API as native inputs. */
type ConstraintValidatableElement = Element & {
  checkValidity: () => boolean;
  reportValidity: () => boolean;
};

function asConstraintValidatable(
  el: Element | undefined
): ConstraintValidatableElement | null {
  if (
    el &&
    "checkValidity" in el &&
    typeof (el as ConstraintValidatableElement).checkValidity === "function" &&
    "reportValidity" in el &&
    typeof (el as ConstraintValidatableElement).reportValidity === "function"
  ) {
    return el as ConstraintValidatableElement;
  }
  return null;
}

@customElement("dispenser-schedule-card")
class DispenserScheduleCard extends LitElement implements EntryForm {
  declare _config: DispenserScheduleCardConfig;
  declare _hass: HomeAssistant;
  declare _isEditing: boolean;
  declare _isReady: boolean;
  declare _schedules: Array<ScheduleEntry>;
  declare _editSchedule: EditScheduleEntry | null;
  declare _isSaving: boolean;
  /** What the global switch was just set to, until the feeder follows. */
  declare _requestedToggle: boolean | undefined;
  declare _device: Device;

  /** `editable` from YAML. Applied only once the device can actually write. */
  private _requestedEditable: ConfigEditableOption = "toggle";

  /** The entry as the form opened with it. */
  private _originalEntry: EditScheduleEntry | null = null;
  private _isFormInDialog = false;

  /** Height of the feed rows the edit form replaced, in px. */
  private _listHeight = 0;
  private _listScrollTop = 0;

  /** Holds the feed rows, or the form's fields. */
  private _scroller: HTMLElement | null = null;
  private _scrollerHeight = 0;
  /** The row last scrolled to; see `_currentRowIndex`. */
  private _currentRowKey: string | undefined;

  private _entryLabelInputEl: ConstraintValidatableElement | null = null;

  private _onEntryLabelInputRef = (el: Element | undefined) => {
    const input = asConstraintValidatable(el);
    if (input !== this._entryLabelInputEl) {
      this._entryLabelInputEl = input;
      this.requestUpdate();
    }
  };

  private _weekdayPolicy(): WeekdayPolicy | undefined {
    const w = this._device.capabilities.weeklySchedule;
    return typeof w === "object" ? w : undefined;
  }

  constructor() {
    super();
    this._isReady = false;
    this._schedules = [];
    this._editSchedule = null;
    this._isSaving = false;
  }

  static get properties() {
    return {
      _config: { state: true },
      _isEditing: { state: true },
      _isReady: { state: true },
      _schedules: { state: true },
      _editSchedule: { state: true },
      _isSaving: { state: true },
      _requestedToggle: { state: true },
    };
  }

  static get styles() {
    return [unsafeCSS(DispenserScheduleCardStyles), unsafeCSS(EntryFormStyles)];
  }

  set hass(hass: HomeAssistant) {
    this._hass = hass;
    if (!this._device) return;
    this._device.updateHass(hass);
    this._schedules = this._device.getSchedule();
    // setConfig often runs before hass, when discovery cannot see the
    // schedule entity yet. Re-check once state is available.
    this.applyEditable(false);
  }

  private hasEditActions(): boolean {
    const caps = this._device?.capabilities;
    if (!caps) return false;
    return (
      caps.canAddEntries ||
      caps.canEditEntries ||
      caps.canRemoveEntries ||
      caps.hasEntryToggle ||
      caps.hasTodaySkip
    );
  }

  /**
   * Hide edit controls when the device exposes no write actions.
   * `resetEditing` is for a fresh config; routine hass updates must not
   * kick the user out of an open editor.
   */
  private applyEditable(resetEditing: boolean) {
    if (!this._config || !this._device) return;
    const editable = this.hasEditActions() ? this._requestedEditable : "never";
    const changed = this._config.editable !== editable;
    if (changed) {
      this._config = { ...this._config, editable };
    }
    if (resetEditing || changed) {
      this._isEditing = editable === "always";
    }
  }

  handleEditToggle() {
    this._isEditing = !this._isEditing;
  }

  get isFormOpen(): boolean {
    return !!this._editSchedule;
  }

  get isFormChanged(): boolean {
    return this._editSchedule !== this._originalEntry;
  }

  get formTitle(): string {
    const action = this._editSchedule?.key === null ? "add" : "edit";
    return localize(`editor.field.${action}`) ?? "";
  }

  private get _isFormInCard(): boolean {
    return this.isFormOpen && !this._isFormInDialog;
  }

  private _openForm(entry: EditScheduleEntry) {
    this._isFormInDialog =
      this._config.edit_form === "dialog" && canShowEntryDialog();
    this._editSchedule = this._originalEntry = entry;
    if (this._isFormInDialog) {
      showEntryDialog(this);
    } else {
      this._rememberList();
    }
  }

  /** The form in the card replaces the feed rows. */
  private _rememberList() {
    this._listHeight =
      this.renderRoot.querySelector<HTMLElement>(".card-content")
        ?.offsetHeight ?? 0;
    this._listScrollTop = this._scroller?.scrollTop ?? 0;
  }

  /** The row being dispensed, or else the last one before those to come. */
  private _currentRowIndex(rows: ScheduleEntry[]): number {
    const withStatus = (status: EntryStatus) =>
      rows.findIndex((row) => this._device.getDisplayStatus(row) === status);
    const dispensing = withStatus(EntryStatus.DISPENSING);
    if (dispensing !== -1) return dispensing;
    let next = withStatus(EntryStatus.PENDING);
    if (next === -1) {
      // Not every device reports what has run, so go by the clock.
      next = rows.findIndex((row) => !this._device.isPastDue(row));
    }
    return next === -1 ? rows.length - 1 : Math.max(next - 1, 0);
  }

  /**
   * Put the split between the current row and the next in the middle, if the
   * current row changed or `force` is set.
   */
  private _scrollToCurrentRow(force = false) {
    const rows = this.getDisplayedScheduleRows();
    const index = this._currentRowIndex(rows);
    const key = rows[index]?.key;
    if (!force && key === this._currentRowKey) return;
    const scroller = this._scroller;
    // Hidden cards have no height. The resize observer comes back to them.
    if (!scroller?.clientHeight) return;
    this._currentRowKey = key;
    const rowElements = scroller.querySelectorAll<HTMLElement>(
      ".dispenser-entity-row"
    );
    const [first, second] = rowElements;
    if (!second) return;
    const visibleRows =
      (scroller.clientHeight - first.offsetTop) /
      (second.offsetTop - first.offsetTop);
    // Start at a whole row. An odd one out goes to what already happened.
    const rowsBefore = Math.max(Math.round(visibleRows / 2), 1);
    const top = index + 1 - rowsBefore;
    scroller.scrollTop =
      rowElements[Math.max(top, 0)].offsetTop - first.offsetTop;
  }

  /** While editing, the list only starts at the current row. */
  private get _followsCurrentRow(): boolean {
    return !this._isEditing || this._currentRowKey === undefined;
  }

  private _resizeObserver = new ResizeObserver(() => {
    // A change of width alone, e.g. rotating a phone, hides no other rows.
    const height = this._scroller?.clientHeight ?? 0;
    if (height === this._scrollerHeight) return;
    this._scrollerHeight = height;
    if (!this._isFormInCard && this._followsCurrentRow) {
      this._scrollToCurrentRow(true);
    }
  });

  private _onScrollerRef = (el: Element | undefined) => {
    this._resizeObserver.disconnect();
    this._scroller = (el as HTMLElement | undefined) ?? null;
    this._scrollerHeight = 0;
    if (this._scroller) this._resizeObserver.observe(this._scroller);
  };

  protected updated(changed: PropertyValues) {
    if (!this._scroller) return;
    const formWasOpen = !!changed.get("_editSchedule") && !this._isFormInDialog;
    if (this._isFormInCard) {
      if (changed.has("_editSchedule") && !formWasOpen) {
        this._scroller.scrollTop = 0;
      }
    } else if (formWasOpen) {
      this._scroller.scrollTop = this._listScrollTop;
    } else if (this._followsCurrentRow) {
      this._scrollToCurrentRow(changed.has("_isEditing"));
    }
  }

  handleEditEntry(entry: ScheduleEntry) {
    this._openForm({
      key: entry.key,
      hour: entry.hour,
      minute: entry.minute,
      values: [...entry.values],
      label: entry.label ?? "",
      weekdays: entry.weekdays ? [...entry.weekdays] : undefined,
      callSound: entry.callSound,
    });
  }

  handleAddEntry() {
    this._openForm(this._device.getNewEntryDefaults());
  }

  handleRemoveEntry(entry: ScheduleEntry) {
    void this._device.inTurn(() => this._device.removeEntry(entry));
  }

  handleToggleEntry(entry: ScheduleEntry) {
    void this._device.inTurn(() => this._device.toggleEntry(entry));
  }

  handleSkipToday(entry: ScheduleEntry, skip: boolean) {
    void this._device.inTurn(() =>
      this._device.setEntrySkipForToday(entry, skip)
    );
  }

  _handleRowMenuAction(entry: ScheduleEntry, ev: CustomEvent) {
    if (entry.readonly) return;
    switch (ev.detail?.item?.value) {
      case "edit":
        this.handleEditEntry(entry);
        break;
      case "remove":
        this.handleRemoveEntry(entry);
        break;
      case "toggle":
        this.handleToggleEntry(entry);
        break;
      case "skip_today":
        this.handleSkipToday(entry, true);
        break;
      case "unskip_today":
        this.handleSkipToday(entry, false);
        break;
    }
  }

  handleCancel() {
    this._editSchedule = null;
  }

  async handleSaveEntry() {
    const entry = this._editSchedule;
    const form = this._originalEntry;
    if (!entry) return;
    const caps = this._device.capabilities;
    if (caps.hasEntryLabel !== false) {
      const labelEl = this._entryLabelInputEl;
      if (!labelEl || !labelEl.reportValidity()) return;
    }
    const policy = this._weekdayPolicy();
    if (caps.weeklySchedule && !hasSelectedWeekdays(entry.weekdays, policy))
      return;

    const normalizedEntry: EditScheduleEntry = caps.weeklySchedule
      ? { ...entry, weekdays: canonicalizeWeekdays(entry.weekdays, policy) }
      : { ...entry, weekdays: undefined };

    this._isSaving = true;
    try {
      await this._device.inTurn(() =>
        entry.key === null
          ? this._device.addEntry(normalizedEntry)
          : this._device.editEntry(normalizedEntry)
      );
      // The dialog can be closed, and another one opened, before this is saved.
      if (this._originalEntry === form) this._editSchedule = null;
    } finally {
      this._isSaving = false;
    }
  }

  /**
   * Hack to force lazy-load ha-time-input, which isn't available until a
   * HA entity row that uses it is created.
   */
  async loadComponents() {
    const helpers = await window.loadCardHelpers();
    helpers.createRowElement({ type: "time-entity" });
    this._isReady = true;
    await this._loadButtonGroup();
  }

  /** The same for HA's button group, which its button_toggle selector uses. */
  private async _loadButtonGroup() {
    if (canShowButtonGroup()) return;
    // Dashboards don't always have `ha-selector`; it comes with the form.
    await loadHaForm();
    const selector = Object.assign(
      document.createElement("ha-selector") as LitElement,
      { hass: this._hass, selector: { button_toggle: { options: [] } } }
    );
    selector.style.display = "none";
    this.renderRoot.append(selector);
    await selector.updateComplete;
    selector.remove();
  }

  getDisplayedScheduleRows(): ScheduleEntry[] {
    const caps = this._device.capabilities;
    if (this._isEditing) {
      return this._schedules.filter((entry) => !entry.readonly);
    }
    if (!caps.weeklySchedule) {
      return this._schedules;
    }
    return this._device.filterScheduleForToday(this._schedules);
  }

  renderTimeString(entry: ScheduleEntry): string {
    return formatTime(entry.hour, entry.minute, this._hass.locale);
  }

  /** Non-edit primary line: "HH:MM" or "HH:MM ⸱ Label". */
  private formatTimeWithOptionalEntryLabel(entry: ScheduleEntry): string {
    const time = this.renderTimeString(entry);
    const label = entry.label?.trim();
    if (!label) return time;
    return `${time} \u2e31 ${label}`;
  }

  /** Accessible label for the row (time + optional label + value summary). */
  scheduleEntryNameTitle(entry: ScheduleEntry): string {
    const timePart = this.formatTimeWithOptionalEntryLabel(entry);
    const summary = this.renderEntryValues(entry.values);
    return summary ? `${timePart} · ${summary}` : timePart;
  }

  getEntryFieldValue(
    entry: Pick<EditScheduleEntry | ScheduleEntry, "values">,
    fieldIndex: number
  ): number {
    const field = this._device.entryFields[fieldIndex];
    return entry.values[fieldIndex] ?? field?.config.min ?? 0;
  }

  private _amountUnitLabel(
    pluralCategory: Intl.LDMLPluralRule = "other"
  ): string {
    const unitConfig = this._config.unit_of_measurement;
    if (typeof unitConfig === "object" && unitConfig !== null) {
      return unitConfig[pluralCategory] ?? unitConfig.other ?? "portions";
    }
    if (typeof unitConfig === "string") {
      return unitConfig;
    }
    const deviceUnit = this._device.entryFields[0]?.config.unit;
    if (deviceUnit === "portions") {
      return localize(`ui.portions_${pluralCategory}`) ?? "portions";
    }
    if (deviceUnit) {
      return deviceUnit;
    }
    return localize(`ui.portions_${pluralCategory}`) ?? "portions";
  }

  resolveFieldLabel(field: EntryFieldDescriptor, fieldIndex: number): string {
    if (field.role === EntryFieldRole.POSITION) {
      return localize("entry_field.position") ?? localize("ui.amount") ?? "";
    }

    if (this._device.entryFields.length === 1) {
      return this._amountUnitLabel();
    }

    return (
      localize("entry_field.quantity_n", "{n}", String(fieldIndex + 1)) ??
      `${localize("ui.amount") ?? "Amount"} ${fieldIndex + 1}`
    );
  }

  /** Subtitle for edit-mode list rows when the device has a weekly schedule. */
  weekdaysSubtitle(entry: ScheduleEntry): string {
    if (!this._device.capabilities.weeklySchedule) return "";
    return this._formatWeekdaysSummary(entry.weekdays);
  }

  editWeekdaysSummary(entry: EditScheduleEntry): string {
    return this._formatWeekdaysSummary(entry.weekdays);
  }

  private _formatWeekdaysSummary(
    weekdays: readonly Weekday[] | undefined
  ): string {
    const policy = this._weekdayPolicy();
    if (policy?.allowNever && isNeverRepeatWeekdays(weekdays)) {
      return localize("ui.never_repeat") ?? "";
    }
    if (isEveryDayWeekdays(weekdays, policy)) {
      return localize("ui.every_day") ?? "";
    }
    return formatWeekdays(weekdays, this._hass.locale.language);
  }

  handleWeekdaySelect(ev: CustomEvent) {
    ev.preventDefault();
    const item = ev.detail?.item;
    if (!item) return;
    this.handleWeekdayClick(
      Number(item.value) as Weekday,
      item.action === "add"
    );
  }

  handleWeekdayDropdownShow(ev: Event) {
    const dropdown = ev.currentTarget as HTMLElement | null;
    if (!dropdown) return;
    dropdown.style.setProperty(
      "--weekday-dropdown-width",
      `${dropdown.getBoundingClientRect().width}px`
    );
  }

  handleWeekdayClick(wd: Weekday, checked: boolean) {
    const editSchedule = this._editSchedule;
    if (!editSchedule) return;
    this._editSchedule = {
      ...editSchedule,
      weekdays: toggleEditableWeekday(editSchedule.weekdays, wd, checked),
    };
  }

  renderWeekdayField(entry: EditScheduleEntry) {
    if (!this._device.capabilities.weeklySchedule) return nothing;
    const withButtons = canShowButtonGroup();
    const repeatLabel = localize("ui.repeat") ?? "Repeat";
    const summary = this.editWeekdaysSummary(entry);
    let label = repeatLabel;
    // The dropdown shows the summary itself.
    if (withButtons && summary) {
      // "Repeat · Never repeat" would say it twice.
      label = isNeverRepeatWeekdays(entry.weekdays)
        ? summary
        : `${repeatLabel} · ${summary}`;
    }
    return html`<div class="edit-field">
      <label class="edit-field-label">${label}</label>
      ${withButtons
        ? this.renderWeekdayButtons(entry, label)
        : this.renderWeekdaySelect(entry)}
    </div>`;
  }

  /** Like HA's `ha-button-toggle-group`, which only allows one choice. */
  renderWeekdayButtons(entry: EditScheduleEntry, label: string) {
    const lang = this._hass.locale.language;
    const first = getFirstWeekdayOfLocale(this._hass.locale.first_weekday);
    const selected = new Set(getEditableWeekdays(entry.weekdays));
    return html`<wa-button-group
      class="weekday-buttons"
      childSelector="ha-button"
      .label=${label}
    >
      ${weekdaysInLocaleOrder(first).map((wd) => {
        const checked = selected.has(wd);
        const name = formatWeekday(wd, lang, "long");
        return html`<ha-button
          .title=${name}
          .appearance=${checked ? "accent" : "filled"}
          .ariaPressed=${String(checked)}
          @click=${() => this.handleWeekdayClick(wd, !checked)}
        >
          <span aria-hidden="true">${formatWeekday(wd, lang, "narrow")}</span>
          <span class="visually-hidden">${name}</span>
        </ha-button>`;
      })}
    </wa-button-group>`;
  }

  renderWeekdaySelect(entry: EditScheduleEntry) {
    const lang = this._hass.locale.language;
    const first = getFirstWeekdayOfLocale(this._hass.locale.first_weekday);
    const ordered = weekdaysInLocaleOrder(first);
    const selected = new Set(getEditableWeekdays(entry.weekdays));
    const repeatLabel = localize("ui.repeat") ?? "Repeat";
    const summary = this.editWeekdaysSummary(entry);

    return html`<ha-dropdown
      class="weekday-select"
      placement="bottom"
      @wa-show=${this.handleWeekdayDropdownShow}
      @wa-select=${this.handleWeekdaySelect}
    >
      <ha-picker-field
        slot="trigger"
        .value=${summary}
        .placeholder=${repeatLabel}
        aria-label=${repeatLabel}
        hide-clear-icon
      ></ha-picker-field>
      ${ordered.map((wd) => {
        const checked = selected.has(wd);
        return html`<ha-dropdown-item
          .value=${String(wd)}
          .action=${checked ? "remove" : "add"}
          type="checkbox"
          .checked=${checked}
        >
          ${formatWeekday(wd, lang, "long")}
        </ha-dropdown-item>`;
      })}
    </ha-dropdown>`;
  }

  private _pluralCategory(value: number): Intl.LDMLPluralRule {
    try {
      return pluralRules(this._hass.locale.language).select(value);
    } catch (_error) {
      return "other";
    }
  }

  renderQuantityValue(value: number): string {
    // YAML wins; otherwise the device may supply one (e.g. the cup fraction
    // a PetKit portion is).
    const alternate_unit =
      this._config.alternate_unit ??
      this._device.entryFields[0]?.config.alternate_unit;

    const main_unit = this._amountUnitLabel(this._pluralCategory(value));
    const mainStr = `${value} ${main_unit}`;

    let alternateStr;
    // Partial configs (e.g. mid-edit in the visual editor) have no factor yet.
    if (alternate_unit && Number.isFinite(alternate_unit.conversion_factor)) {
      const {
        approximate,
        conversion_factor,
        unit_of_measurement: alt_unit,
      } = alternate_unit;
      const convertedAmount = value * conversion_factor;
      const altPlural = this._pluralCategory(convertedAmount);

      let alt_unit_display: string;
      if (typeof alt_unit === "object" && alt_unit !== null) {
        alt_unit_display = alt_unit[altPlural] ?? alt_unit.other ?? "";
      } else {
        alt_unit_display = alt_unit ?? "";
      }

      alternateStr = `${approximate ? "~" : ""}${formatFraction(convertedAmount)} ${alt_unit_display}`;
    }

    return [mainStr, alternateStr].filter(Boolean).join(" ⸱ ");
  }

  renderEntryValues(values: number[]): string {
    const fields = this._device.entryFields;
    if (fields.length === 0) return "";

    if (fields.length === 1) {
      const field = fields[0];
      const value = values[0] ?? field.config.min;
      return field.role === EntryFieldRole.POSITION
        ? `${this.resolveFieldLabel(field, 0)} ${value}`
        : this.renderQuantityValue(value);
    }

    return fields
      .map((field, fieldIndex) => {
        const value = values[fieldIndex] ?? field.config.min;
        const label = this.resolveFieldLabel(field, fieldIndex);
        return field.role === EntryFieldRole.POSITION
          ? `${label} ${value}`
          : `${label}: ${this.renderQuantityValue(value)}`;
      })
      .join(" ⸱ ");
  }

  renderCompactQuantityChips(
    values: number[],
    options: { showUnit?: boolean } = {}
  ): TemplateResult {
    const { showUnit = true } = options;
    const fields = this._device.entryFields;
    const unit = this._amountUnitLabel("other");
    return html`
      <span class="entry-values-compact">
        ${fields.map((field, fieldIndex) => {
          const value = values[fieldIndex] ?? field.config.min;
          const compartmentColor = field.compartmentColor;
          return html`<span class="entry-value-chip">
            <ha-icon
              class="entry-value-chip-icon"
              style=${styleMap({
                color: compartmentColor
                  ? `var(--${compartmentColor}-color)`
                  : undefined,
              })}
              icon=${`mdi:numeric-${fieldIndex + 1}-box`}
            ></ha-icon>
            <span class="entry-value-chip-text">${value}</span>
          </span>`;
        })}
        ${showUnit
          ? html`<span class="entry-values-compact-unit">${unit}</span>`
          : nothing}
      </span>
    `;
  }

  renderCompactEntryValues(values: number[]) {
    const fields = this._device.entryFields;
    const allQuantity =
      fields.length > 1 &&
      fields.every((field) => field.role === EntryFieldRole.QUANTITY);

    if (!allQuantity) {
      return html`<span>${this.renderEntryValues(values)}</span>`;
    }

    return this.renderCompactQuantityChips(values, { showUnit: true });
  }

  renderEditRowNameContent(entry: ScheduleEntry): TemplateResult {
    const timeStr = this.renderTimeString(entry);
    const fields = this._device.entryFields;
    const values = entry.values;
    const allMultiQuantity =
      fields.length > 1 &&
      fields.every((f) => f.role === EntryFieldRole.QUANTITY);

    if (allMultiQuantity) {
      return html`<span class="entry-edit-primary">
        <span class="entry-edit-primary-time">${timeStr}</span>
        ${this.renderCompactQuantityChips(values, { showUnit: false })}
      </span>`;
    }

    const summary = this.renderEntryValues(values);
    return html`<span class="entry-edit-primary"
      >${timeStr} · ${summary}</span
    >`;
  }

  getPrimaryEntityId(): string | undefined {
    return this._device.getWatchedEntities()[0];
  }

  getRowStyle(color?: string) {
    return {
      "--state-icon-color": color,
    };
  }

  renderScheduleRow(entry: ScheduleEntry) {
    const displayStatus = this._device.getDisplayStatus(entry);
    const native = this._device.getNativeStatusDisplay(entry);

    const keyCfg = native ? this._config.display?.[native.key] : undefined;
    const statusCfg = this._config.display?.[displayStatus];
    const fallback = DefaultDisplayConfig[displayStatus];

    const icon =
      keyCfg?.icon ??
      statusCfg?.icon ??
      native?.icon ??
      fallback?.icon ??
      "mdi:clock-outline";
    const color =
      keyCfg?.color ||
      statusCfg?.color ||
      native?.color ||
      fallback?.color ||
      undefined;
    const overrideLabel = keyCfg?.label ?? statusCfg?.label;

    const nameTitle = this.scheduleEntryNameTitle(entry);
    const style = this.getRowStyle(color);
    const caps = this._device.capabilities;
    const entryEnabled = this._device.isEntryEnabled(entry);
    const showSkipToday =
      caps.hasTodaySkip && this._device.canSkipEntryForToday(entry);
    const showUnskipToday =
      caps.hasTodaySkip && this._device.canUnskipEntryForToday(entry);
    const hasOverflowActions =
      !entry.readonly &&
      (caps.canEditEntries ||
        caps.canRemoveEntries ||
        caps.hasEntryToggle ||
        showSkipToday ||
        showUnskipToday);
    const rowClass = [
      "timeline",
      displayStatus,
      this._isEditing ? "dispenser-entity-row--edit-list" : "",
    ]
      .filter(Boolean)
      .join(" ");

    if (!this._isEditing) {
      const rowSecondary =
        overrideLabel ??
        native?.label ??
        (displayStatus !== EntryStatus.NONE
          ? (localize(`status.${displayStatus}`) ?? displayStatus)
          : undefined);

      return renderEntityRow({
        className: rowClass,
        icon,
        iconColor: color,
        nameContent: this.formatTimeWithOptionalEntryLabel(entry),
        nameTitle,
        secondaryContent: rowSecondary,
        style,
        nativeStatus: native?.key,
        valueContent: this.renderCompactEntryValues(entry.values),
      });
    }

    const rowSecondary = caps.weeklySchedule
      ? this.weekdaysSubtitle(entry)
      : undefined;

    return renderEntityRow({
      className: rowClass,
      icon,
      iconColor: color,
      nameContent: this.renderEditRowNameContent(entry),
      nameTitle,
      secondaryContent: rowSecondary || undefined,
      style,
      nativeStatus: native?.key,
      valueContent: hasOverflowActions
        ? html`<ha-dropdown
            class="edit-menu"
            @wa-select=${(ev: CustomEvent) =>
              this._handleRowMenuAction(entry, ev)}
          >
            <ha-icon-button slot="trigger">
              <ha-icon icon="mdi:dots-vertical"></ha-icon>
            </ha-icon-button>
            ${caps.canEditEntries
              ? html`<ha-dropdown-item value="edit" class="edit-entry">
                  ${localize("ui.edit")}
                  <ha-icon slot="icon" icon="mdi:pencil"></ha-icon>
                </ha-dropdown-item>`
              : nothing}
            ${caps.canRemoveEntries
              ? html`<ha-dropdown-item value="remove" class="remove-entry">
                  ${localize("ui.delete")}
                  <ha-icon slot="icon" icon="mdi:delete"></ha-icon>
                </ha-dropdown-item>`
              : nothing}
            ${caps.hasEntryToggle
              ? html`<ha-dropdown-item value="toggle" class="toggle-entry">
                  ${entryEnabled
                    ? localize("ui.disable")
                    : localize("ui.enable")}
                  <ha-icon
                    slot="icon"
                    icon="${entryEnabled
                      ? "mdi:toggle-switch-off"
                      : "mdi:toggle-switch"}"
                    style=${styleMap({
                      color: entryEnabled
                        ? "var(--state-inactive-color)"
                        : "var(--primary-color)",
                    })}
                  ></ha-icon>
                </ha-dropdown-item>`
              : nothing}
            ${showSkipToday
              ? html`<ha-dropdown-item
                  value="skip_today"
                  class="skip-today-entry"
                >
                  ${localize("ui.skip_today")}
                  <ha-icon slot="icon" icon="mdi:calendar-remove"></ha-icon>
                </ha-dropdown-item>`
              : nothing}
            ${showUnskipToday
              ? html`<ha-dropdown-item
                  value="unskip_today"
                  class="unskip-today-entry"
                >
                  ${localize("ui.unskip_today")}
                  <ha-icon
                    slot="icon"
                    icon="mdi:calendar-refresh"
                    style=${styleMap({
                      color: "var(--primary-color)",
                    })}
                  ></ha-icon>
                </ha-dropdown-item>`
              : nothing}
          </ha-dropdown>`
        : undefined,
    });
  }

  /** Show the requested state at first, then whatever the feeder reports. */
  async handleGlobalToggle(ev: Event) {
    const enabled = (ev.target as HTMLInputElement).checked;
    this._requestedToggle = enabled;
    try {
      await this._device.inTurn(() => this._device.setGlobalToggle(enabled));
      await new Promise((resolve) => setTimeout(resolve, TOGGLE_TIMEOUT_MS));
    } finally {
      this._requestedToggle = undefined;
    }
  }

  handleTimeChanged(ev: CustomEvent) {
    const entry = this._editSchedule;
    if (!entry) return;
    const [hour, minute] = ev.detail.value.split(":").map(Number);
    this._editSchedule = { ...entry, hour, minute };
  }

  handleValueChanged(fieldIndex: number, value: number) {
    const entry = this._editSchedule;
    if (!entry) return;
    const values = [...entry.values];
    values[fieldIndex] = value;
    this._editSchedule = { ...entry, values };
  }

  handleAmountLive(ev: Event, fieldIndex: number) {
    const amountInput = ev.currentTarget as unknown as { value?: string };
    const raw = amountInput.value ?? "";
    const value = raw === "" ? NaN : parseInt(raw, 10);
    this.handleValueChanged(fieldIndex, value);
  }

  handleEntryLabelInput(ev: Event) {
    const edit = this._editSchedule;
    if (!edit) return;
    const host = ev.currentTarget as Element & { value?: string };
    const value = host.value ?? "";
    this._editSchedule = { ...edit, label: value };
  }

  handlePositionChanged(ev: CustomEvent, fieldIndex: number) {
    const value = parseInt(ev.detail?.item?.value ?? "", 10);
    if (Number.isNaN(value)) return;
    this.handleValueChanged(fieldIndex, value);
  }

  handleCallSoundChanged(ev: Event) {
    const entry = this._editSchedule;
    if (!entry) return;
    this._editSchedule = {
      ...entry,
      callSound: (ev.target as HTMLInputElement).checked,
    };
  }

  private get _showHeader(): boolean {
    return this._config.show_header !== false;
  }

  renderHeader() {
    const primaryEntityId = this.getPrimaryEntityId();
    const displayInfo = this._device.getDisplayInfo();
    const globalToggle = this._device.getGlobalToggle();
    const rowTitle = localize("ui.name") ?? displayInfo.name ?? "";
    const iconColor = globalToggle?.state
      ? "var(--state-switch-on-color, var(--state-switch-active-color, var(--state-active-color)))"
      : undefined;

    if (!primaryEntityId || !this._hass.states[primaryEntityId]) {
      return html`<ha-alert alert-type="warning">
        ${createEntityNotFoundWarning(this._hass, primaryEntityId)}
      </ha-alert>`;
    }

    const caps = this._device.capabilities;
    const isAddDisabled = this._schedules.length >= caps.maxEntries;

    const switchElement = globalToggle
      ? html`<ha-switch
          .accessibleLabel=${rowTitle}
          aria-label=${rowTitle}
          .checked=${live(this._requestedToggle ?? globalToggle.state)}
          @change=${this.handleGlobalToggle}
        ></ha-switch>`
      : nothing;

    return renderEntityRow({
      className: "header-row timeline",
      icon: displayInfo.icon ?? "mdi:calendar-badge",
      iconColor,
      nameContent: rowTitle,
      nameTitle: rowTitle,
      style: this.getRowStyle(iconColor),
      valueContent: html`
        <div class="dispenser-entity-row__header-controls">
          ${this._config.editable === "toggle"
            ? html`<ha-button
                @click=${this.handleEditToggle}
                class="edit-button"
                appearance="plain"
              >
                ${this._isEditing ? localize("ui.done") : localize("ui.edit")}
              </ha-button>`
            : nothing}
          ${this._isEditing
            ? html`<ha-icon-button
                ?disabled=${isAddDisabled || !caps.canAddEntries}
                @click=${this.handleAddEntry}
                class="add-entry"
              >
                <ha-icon icon="mdi:clock-plus"></ha-icon>
              </ha-icon-button>`
            : switchElement}
        </div>
      `,
    });
  }

  isSaveDisabled(entry: EditScheduleEntry) {
    const fields = this._device.entryFields;
    const caps = this._device.capabilities;
    const canSave =
      entry.key === null ? caps.canAddEntries : caps.canEditEntries;
    if (!canSave) return true;
    const valuesInvalid = fields.some((field, fieldIndex) => {
      const value = entry.values[fieldIndex];
      return (
        value === undefined ||
        Number.isNaN(value) ||
        value < field.config.min ||
        value > field.config.max
      );
    });
    if (valuesInvalid) return true;

    if (caps.hasEntryLabel !== false) {
      // The input reports itself as valid until it has rendered.
      if (caps.hasEntryLabel.required && !entry.label) return true;
      const labelEl = this._entryLabelInputEl;
      if (!labelEl) return true;
      if (!labelEl.checkValidity()) return true;
    }

    const policy = this._weekdayPolicy();

    if (entry.key === null) {
      const weekdaysInvalid =
        !!caps.weeklySchedule && !hasSelectedWeekdays(entry.weekdays, policy);
      return (
        entry.hour < 0 ||
        entry.hour > 23 ||
        entry.minute < 0 ||
        entry.minute > 59 ||
        weekdaysInvalid
      );
    }

    const schedule = this._schedules.find((e) => e.key === entry.key);
    if (!schedule) return true;
    const sameTime =
      schedule.hour === entry.hour &&
      schedule.minute === entry.minute &&
      schedule.values.length === entry.values.length &&
      schedule.values.every(
        (value, fieldIndex) => value === entry.values[fieldIndex]
      );
    const sameWeekdays =
      !caps.weeklySchedule ||
      weekdaysEqual(entry.weekdays, schedule.weekdays, policy);
    const sameLabel = (schedule.label ?? "") === (entry.label ?? "");
    const callSoundPolicy = caps.callSound;
    const sameCallSound =
      callSoundPolicy === false ||
      callSoundPolicy.mode !== "on_off" ||
      (schedule.callSound ?? false) === (entry.callSound ?? false);
    return sameTime && sameWeekdays && sameLabel && sameCallSound;
  }

  renderConfigErrors() {
    const errors = this._device.getConfigErrors();
    if (errors.length === 0) return nothing;
    return html`${errors.map((err) => {
      const message =
        localize(
          `errors.${err.reason ?? "unresolved_field"}`,
          "{field}",
          err.field
        ) ?? `Could not auto-resolve ${err.field}. Specify it manually.`;
      return html`<ha-alert alert-type="error">${message}</ha-alert>`;
    })}`;
  }

  renderFormButtons() {
    const entry = this._editSchedule;
    const inDialog = this._isFormInDialog;
    const buttons = html`
      <ha-button
        slot=${inDialog ? "secondaryAction" : nothing}
        appearance=${inDialog ? "plain" : nothing}
        @click=${this.handleCancel}
        class="cancel-button"
        ?disabled=${this._isSaving}
      >
        ${localize("ui.cancel")}
      </ha-button>
      <ha-button
        slot=${inDialog ? "primaryAction" : nothing}
        @click=${this.handleSaveEntry}
        class="save-button"
        ?disabled=${this._isSaving || !entry || this.isSaveDisabled(entry)}
      >
        ${this._isSaving
          ? html`<ha-spinner size="tiny"></ha-spinner>`
          : localize("ui.save")}
      </ha-button>
    `;
    return inDialog
      ? html`<ha-dialog-footer slot="footer">${buttons}</ha-dialog-footer>`
      : html`<ha-control-button-group>${buttons}</ha-control-button-group>`;
  }

  renderFormFields() {
    const entry = this._editSchedule;
    if (!entry) return nothing;
    const fields = this._device.entryFields;
    const caps = this._device.capabilities;
    const timeFieldLabel = localize("ui.time") ?? "Time";
    const entryLabelFieldLabel = localize("entry_field.label") ?? "Label";
    const callSoundFieldLabel = localize("ui.call_sound") ?? "Mealtime sound";
    const showCallSoundRow =
      caps.callSound !== false && caps.callSound.mode === "on_off";
    const labelConstraints =
      caps.hasEntryLabel !== false ? caps.hasEntryLabel : null;

    return html`
      <div class="edit-row">
        <div class="edit-field">
          <label class="edit-field-label">${timeFieldLabel}</label>
          <ha-time-input
            aria-label=${timeFieldLabel}
            .value=${`${entry.hour}:${entry.minute.toString().padStart(2, "0")}`}
            .locale=${this._hass.locale}
            @value-changed=${this.handleTimeChanged}
          ></ha-time-input>
        </div>
        <div class="edit-amounts" style="--fields: ${fields.length}">
          ${fields.map((field, fieldIndex) => {
            const label = this.resolveFieldLabel(field, fieldIndex);
            const value = this.getEntryFieldValue(entry, fieldIndex);

            if (field.role === EntryFieldRole.POSITION) {
              const options = Array.from(
                {
                  length: field.config.max - field.config.min + 1,
                },
                (_v, optionIndex) => field.config.min + optionIndex
              );
              return html`<div class="edit-field">
                <label class="edit-field-label">${label}</label>
                <ha-dropdown
                  placement="bottom"
                  @wa-select=${(ev: CustomEvent) =>
                    this.handlePositionChanged(ev, fieldIndex)}
                >
                  <ha-picker-field
                    slot="trigger"
                    .value=${String(value)}
                    .placeholder=${label}
                    aria-label=${label}
                    hide-clear-icon
                  ></ha-picker-field>
                  ${options.map(
                    (option) =>
                      html`<ha-dropdown-item .value=${String(option)}>
                        ${option}
                      </ha-dropdown-item>`
                  )}
                </ha-dropdown>
              </div>`;
            }

            return html`<div class="edit-field">
              <label class="edit-field-label">${label}</label>
              <ha-input
                .accessibleLabel=${label}
                .value=${String(value)}
                type="number"
                without-spin-buttons
                max=${String(field.config.max)}
                min=${String(field.config.min)}
                step=${String(field.config.step)}
                @keyup=${(ev: Event) => this.handleAmountLive(ev, fieldIndex)}
                @input=${(ev: Event) => this.handleAmountLive(ev, fieldIndex)}
              ></ha-input>
            </div>`;
          })}
        </div>
      </div>
      ${labelConstraints
        ? html`<div class="edit-field">
            <label class="edit-field-label">${entryLabelFieldLabel}</label>
            <ha-input
              .accessibleLabel=${entryLabelFieldLabel}
              .value=${entry.label ?? ""}
              .required=${labelConstraints.required ?? false}
              .minlength=${labelConstraints.minLength}
              .maxlength=${labelConstraints.maxLength}
              .pattern=${labelConstraints.pattern}
              @input=${this.handleEntryLabelInput}
              ${ref(this._onEntryLabelInputRef)}
            ></ha-input>
          </div>`
        : nothing}
      ${this.renderWeekdayField(entry)}
      ${showCallSoundRow
        ? html`<div class="edit-field edit-field--entity-row">
            <span class="edit-field-inline-label">${callSoundFieldLabel}</span>
            <ha-switch
              .accessibleLabel=${callSoundFieldLabel}
              aria-label=${callSoundFieldLabel}
              .checked=${entry.callSound ?? false}
              @change=${this.handleCallSoundChanged}
            ></ha-switch>
          </div>`
        : nothing}
    `;
  }

  renderContent() {
    const primaryEntityId = this.getPrimaryEntityId();

    if (!this._device.isAvailable()) {
      const scheduleEntity = primaryEntityId
        ? this._hass.states[primaryEntityId]
        : undefined;
      if (!scheduleEntity) {
        return html`<ha-alert alert-type="warning">
          ${createEntityNotFoundWarning(this._hass, primaryEntityId)}
        </ha-alert>`;
      }
    }

    if (this._isFormInCard) return this.renderFormFields();

    const listRows = this.getDisplayedScheduleRows();
    if (listRows.length === 0) {
      const available = this._device.isAvailable();
      const caps = this._device.capabilities;
      const todayFilteredOut =
        !!caps.weeklySchedule && !this._isEditing && this._schedules.length > 0;
      let label: string;
      if (!available) {
        label = this._hass.localize("state.default.unavailable");
      } else if (todayFilteredOut) {
        label = localize("ui.empty_today") ?? localize("ui.empty") ?? "";
      } else {
        label = localize("ui.empty") ?? "";
      }

      return renderEntityRow({
        className: "empty-row",
        icon: "mdi:calendar-blank-outline",
        nameContent: label,
        nameTitle: label,
      });
    }
    // Keyed, so an open menu stays with its entry when the list changes.
    return repeat(
      listRows,
      (entry, index) => entry.key ?? index,
      (entry) => this.renderScheduleRow(entry)
    );
  }

  render() {
    if (!this._isReady) {
      void this.loadComponents();
      return nothing;
    }

    if (!this._hass) {
      return nothing;
    }
    return html`
      <ha-card>
        <div
          class="card-content"
          style=${styleMap({
            "min-height": this._isFormInCard
              ? `${this._listHeight}px`
              : undefined,
          })}
        >
          ${this.renderConfigErrors()}
          ${this._isFormInCard
            ? this.renderFormButtons()
            : this._showHeader
              ? this.renderHeader()
              : nothing}
          <div class="scroller" ${ref(this._onScrollerRef)}>
            ${this.renderContent()}
          </div>
        </div>
      </ha-card>
    `;
  }

  getCardSize(): number {
    const rows = this._isFormInCard
      ? this._schedules.length
      : this.getDisplayedScheduleRows().length;
    return (this._showHeader ? 1 : 0) + rows;
  }

  /** Size limits for the Layout tab in sections views. */
  getGridOptions(): LovelaceGridOptions {
    return {
      columns: 12,
      rows: "auto",
      min_columns: 9,
      // Two feed rows, to fit what ran last and what comes next.
      min_rows: this._showHeader ? 3 : 2,
    };
  }

  static getConfigElement(): HTMLElement {
    return document.createElement("dispenser-schedule-card-editor");
  }

  static getStubConfig(hass?: HomeAssistant) {
    return { device: detectDevice(hass) };
  }

  setConfig(config: DispenserScheduleCardConfig) {
    if (!config.device?.type) {
      throw new Error("Missing required 'device.type' in card configuration");
    }

    const editable = config.editable ?? "toggle";
    if (
      editable !== "always" &&
      editable !== "never" &&
      editable !== "toggle"
    ) {
      throw new Error(`Invalid editable option: ${editable}`);
    }
    const { edit_form = "card" } = config;
    if (edit_form !== "card" && edit_form !== "dialog") {
      throw new Error(`Invalid edit_form option: ${edit_form}`);
    }

    // Discovery (PetKit, PetLibro) needs hass, and Lovelace calls setConfig
    // first. Write actions are re-checked in `set hass`.
    this._requestedEditable = editable;
    this._device = createDevice(
      config.device,
      this._hass ?? EMPTY_HOME_ASSISTANT
    );
    this._config = { ...config, editable };

    if (this._hass) {
      this._device.updateHass(this._hass);
      this._schedules = this._device.getSchedule();
    }
    this.applyEditable(true);
  }
}

window.customCards = window.customCards ?? [];
window.customCards.push({
  type: "dispenser-schedule-card",
  name: "Dispenser Schedule Card",
  description: "View and edit pet feeder and dispenser schedules.",
  preview: true,
  documentationURL: "https://github.com/cristianchelu/dispenser-schedule-card",
});
