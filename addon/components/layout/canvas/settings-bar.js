import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { currentRouteController, settingsActions, settingsFieldOf } from '../../../utils/settings-page';
import { hasCommandModifier, modifierKeyLabel, optionalService } from '../../../utils/shell';

/** Controls whose clicks are edits (custom switches, radios and checkboxes). */
/** Clicks that change a setting: switches and choices, and any button a page marks `data-settings-edit` (a chip's ×). */
const CLICK_CONTROLS = '[role="checkbox"], [role="switch"], [role="radio"], [role="menuitemradio"], [data-settings-edit]';

/**
 * `Layout::Canvas::SettingsBar` — the unsaved-changes bar of a settings page (B1).
 *
 * `Layout::Canvas` renders it on settings routes. It listens to the page's form
 * in the canvas content: every field edited counts once, kept per route in the
 * `settings-draft` service (so the settings rail can tag edited pages). While
 * there are changes it shows "N unsaved changes" with Discard and Save, a
 * context-bar chip, and ⌘S saves.
 *
 * Save and Discard run the page controller's `saveSettings` task and its
 * `discardSettings` (else `getSettings`, which reloads the saved values). A save
 * that reports an error keeps the changes. Without a `saveSettings` task the
 * page keeps its own save button and the bar only counts.
 *
 * `@controller` replaces the current route's controller (tests).
 *
 * @class LayoutCanvasSettingsBarComponent
 */
export default class LayoutCanvasSettingsBarComponent extends Component {
    @service router;
    @service settingsDraft;
    @tracked isSaving = false;
    @tracked isDiscarding = false;

    #content = null;

    get contextBar() {
        return optionalService(getOwner(this), 'context-bar');
    }

    get notifications() {
        return optionalService(getOwner(this), 'notifications');
    }

    get routeName() {
        return this.router.currentRouteName;
    }

    get count() {
        return this.settingsDraft.count(this.routeName);
    }

    get label() {
        return this.count === 1 ? '1 unsaved change' : `${this.count} unsaved changes`;
    }

    get controller() {
        // Read the route name first, so the controller is looked up again on every page.
        return this.routeName ? (this.args.controller ?? currentRouteController(this.router)) : null;
    }

    get pageActions() {
        return settingsActions(this.controller);
    }

    get saveHint() {
        return `${modifierKeyLabel()}S to save`;
    }

    get isBusy() {
        return this.isSaving || this.isDiscarding;
    }

    // ── Listening to the form ─────────────────────────────────────────────

    @action attach(element) {
        this.#content = element.closest('.fb-canvas')?.querySelector('.fb-canvas-content') ?? null;
        this.#content?.addEventListener('input', this.onEdit);
        this.#content?.addEventListener('change', this.onEdit);
        this.#content?.addEventListener('click', this.onClick);
        document.addEventListener('mouseup', this.onDocumentMouseup);
        document.addEventListener('keydown', this.onKeydown);
    }

    @action detach() {
        this.#content?.removeEventListener('input', this.onEdit);
        this.#content?.removeEventListener('change', this.onEdit);
        this.#content?.removeEventListener('click', this.onClick);
        this.#content = null;
        document.removeEventListener('mouseup', this.onDocumentMouseup);
        document.removeEventListener('keydown', this.onKeydown);
        this.#setChip(0);
    }

    #mark(target) {
        if (this.isBusy) {
            return;
        }

        if (this.settingsDraft.mark(this.routeName, settingsFieldOf(target))) {
            this.#setChip(this.count);
        }
    }

    onEdit = (event) => {
        this.#mark(event.target);
    };

    onClick = (event) => {
        const control = event.target.closest?.(CLICK_CONTROLS);
        if (control && !control.matches('[aria-disabled="true"], [data-disabled="true"]')) {
            this.#mark(control);
        }
    };

    /** A power-select option was chosen: the edit belongs to the open select in the page. */
    onDocumentMouseup = (event) => {
        if (!event.target.closest?.('.ember-power-select-option')) {
            return;
        }

        const trigger = this.#content?.querySelector('.ember-power-select-trigger[aria-expanded="true"]');
        if (trigger) {
            this.#mark(trigger);
        }
    };

    onKeydown = (event) => {
        if (event.key?.toLowerCase() === 's' && hasCommandModifier(event) && this.count > 0 && this.pageActions.save) {
            event.preventDefault();
            this.save();
        }
    };

    #setChip(count) {
        const contextBar = this.contextBar;
        if (typeof contextBar?.setChips !== 'function') {
            return;
        }

        const ours = (contextBar.chips || []).some((chip) => chip.settingsDraft);
        if (count > 0) {
            contextBar.setChips([{ label: `● ${count} unsaved`, tone: 'warn', settingsDraft: true }]);
        } else if (ours) {
            contextBar.setChips([]);
        }
    }

    // ── Save and discard ──────────────────────────────────────────────────

    /** Runs `work`, telling whether it failed: it threw, or reported an error through the notifications service. */
    async #failed(work) {
        const notifications = this.notifications;
        const report = notifications?.error;
        if (typeof report !== 'function') {
            return Promise.resolve()
                .then(work)
                .then(
                    () => false,
                    () => true
                );
        }

        const own = Object.prototype.hasOwnProperty.call(notifications, 'error');
        let failed = false;
        notifications.error = (...args) => {
            failed = true;
            return report.apply(notifications, args);
        };

        try {
            await work();
        } catch {
            failed = true;
        } finally {
            if (own) {
                notifications.error = report;
            } else {
                delete notifications.error;
            }
        }

        return failed;
    }

    #done(routeName) {
        this.settingsDraft.clear(routeName);
        this.#setChip(this.count);
    }

    /** Only reachable with a `saveSettings` to run (the button, ⌘S). */
    @action async save() {
        if (this.isBusy) {
            return;
        }

        const routeName = this.routeName;
        this.isSaving = true;
        try {
            if (!(await this.#failed(this.pageActions.save))) {
                this.#done(routeName);
            }
        } finally {
            this.isSaving = false;
        }
    }

    /** Only reachable with something to discard with, while nothing is running (the button). */
    @action async discard() {
        const routeName = this.routeName;
        this.isDiscarding = true;
        try {
            await this.pageActions.discard();
            this.#done(routeName);
        } finally {
            this.isDiscarding = false;
        }
    }

    /** Another settings page: its own changes (kept) show in the chip. */
    @action routeChanged() {
        this.#setChip(this.count);
    }
}
