import { css, html, LitElement, unsafeCSS } from "lit";
import type {
  PropertyValues,
  ReactiveController,
  ReactiveControllerHost,
  TemplateResult,
} from "lit";
import { customElement } from "lit/decorators/custom-element.js";

import EntryFormStyles from "./entry-form.css";
import type { HomeAssistant } from "./types/ha";

const DIALOG_TAG = "dispenser-schedule-entry-dialog";

/** The card, which keeps the form's state and does the saving. */
export interface EntryForm extends ReactiveControllerHost, HTMLElement {
  readonly _hass: HomeAssistant;
  readonly isFormOpen: boolean;
  readonly isFormChanged: boolean;
  readonly formTitle: string;
  renderFormFields(): unknown;
  renderFormButtons(): TemplateResult;
  handleCancel(): void;
}

/** Not loaded by us, nor is it promised to custom cards. */
export const canShowEntryDialog = () =>
  !!customElements.get("ha-adaptive-dialog");

/** HA's dialog manager closes it on "back" and restores the focus. */
export const showEntryDialog = (form: EntryForm) =>
  form.dispatchEvent(
    new CustomEvent("show-dialog", {
      bubbles: true,
      composed: true,
      detail: {
        dialogTag: DIALOG_TAG,
        dialogImport: () => Promise.resolve(),
        dialogParams: form,
      },
    })
  );

/**
 * Shows the card's form in a dialog, or in a bottom sheet on small screens.
 * Follows the contract of HA's own `DialogMixin`.
 */
@customElement(DIALOG_TAG)
class EntryDialog extends LitElement implements ReactiveController {
  readonly dialogNext = true;
  /** Set by the dialog manager before it adds the dialog to the page. */
  params!: EntryForm;

  private _resolveClosed!: (closed: boolean) => void;
  private _closed = new Promise<boolean>((resolve) => {
    this._resolveClosed = resolve;
  });

  static styles = [
    unsafeCSS(EntryFormStyles),
    css`
      /* Wide enough for a time with AM/PM and an amount next to it. */
      ha-adaptive-dialog {
        --ha-dialog-width-sm: 350px;
      }
      .fields {
        display: flex;
        flex-direction: column;
        gap: var(--ha-space-4, 16px);
      }
    `,
  ];

  connectedCallback() {
    // The card's templates expect their handlers to be called on the card.
    this.renderOptions.host = this.params;
    this.params.addController(this);
    super.connectedCallback();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.params.removeController(this);
  }

  /** The card has updated. */
  hostUpdated() {
    if (this.params.isFormOpen) {
      this.requestUpdate();
    } else {
      void this.closeDialog();
    }
  }

  /** Keep what it shows while it animates out. */
  protected shouldUpdate(_changed: PropertyValues) {
    return this.params.isFormOpen;
  }

  closeDialog(): Promise<boolean> {
    const dialog = this.renderRoot.querySelector<
      HTMLElement & { open: boolean }
    >("ha-adaptive-dialog");
    if (dialog) dialog.open = false;
    return this._closed;
  }

  private _onClosed = (ev: Event) => {
    if (ev.target !== ev.currentTarget) return;
    ev.stopPropagation();
    this._resolveClosed(true);
    this.dispatchEvent(
      new CustomEvent("dialog-closed", {
        bubbles: true,
        composed: true,
        detail: { dialog: this.localName },
      })
    );
    this.remove();
    this.params.handleCancel();
  };

  render() {
    const form = this.params;
    return html`
      <ha-adaptive-dialog
        open
        width="small"
        .hass=${form._hass /* Before Home Assistant 2026.6. */}
        .headerTitle=${form.formTitle}
        .preventScrimClose=${form.isFormChanged}
        @closed=${this._onClosed}
      >
        <div class="fields">${form.renderFormFields()}</div>
        ${form.renderFormButtons()}
      </ha-adaptive-dialog>
    `;
  }
}
