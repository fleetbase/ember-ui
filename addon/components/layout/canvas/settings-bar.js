import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { currentRouteController, reportsDrafts, settingsActions, watchSettingsEdits } from '../../../utils/settings-page';
import { hasCommandModifier, modifierKeyLabel, optionalService } from '../../../utils/shell';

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
 * Parts of the page that save themselves (`Settings::Draft`) show in the same
 * bar: it counts their changes with the page's, and Save and Discard run those
 * of every part that has any. Pages made only of such parts (System admin's,
 * `reportsDrafts`) are not watched as a form.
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

    #unwatch = null;

    get contextBar() {
        return optionalService(getOwner(this), 'context-bar');
    }

    get notifications() {
        return optionalService(getOwner(this), 'notifications');
    }

    get routeName() {
        return this.router.currentRouteName;
    }

    /** The changed fields: the page's own, and those of the parts that save themselves. */
    get fields() {
        return [...this.settingsDraft.fields(this.routeName), ...this.settingsDraft.editedSources.flatMap((source) => source.fields)];
    }

    get count() {
        return this.fields.length;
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

    /** Whether Save has something to run: the page's own save, or a part's. */
    get canSave() {
        return Boolean(this.pageActions.save) || this.settingsDraft.editedSources.length > 0;
    }

    get canDiscard() {
        return Boolean(this.pageActions.discard) || this.settingsDraft.editedSources.length > 0;
    }

    /** Names what is changed, on the count. */
    get fieldNames() {
        return this.fields.join(', ');
    }

    get saveHint() {
        return `${modifierKeyLabel()}S to save`;
    }

    get isBusy() {
        return this.isSaving || this.isDiscarding;
    }

    // ── Listening to the form ─────────────────────────────────────────────

    @action attach(element) {
        const content = element.closest('.fb-canvas')?.querySelector('.fb-canvas-content');
        this.#unwatch = content ? watchSettingsEdits(content, this.onEdit) : null;
        document.addEventListener('keydown', this.onKeydown);
    }

    @action detach() {
        this.#unwatch?.();
        this.#unwatch = null;
        document.removeEventListener('keydown', this.onKeydown);
        this.#setChip(0);
    }

    onEdit = (field) => {
        if (!this.isBusy && !reportsDrafts(this.routeName)) {
            this.settingsDraft.mark(this.routeName, field);
        }
    };

    onKeydown = (event) => {
        if (event.key?.toLowerCase() === 's' && hasCommandModifier(event) && this.count > 0 && this.canSave) {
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

    /** The changed parts of the page, each with its `save` and `discard`: the page's own form first. */
    get #edits() {
        const routeName = this.routeName;
        const { save, discard } = this.pageActions;
        const own = this.settingsDraft.has(routeName) ? [{ save, discard, clear: () => this.settingsDraft.clear(routeName) }] : [];
        return [...own, ...this.settingsDraft.editedSources];
    }

    /** Saves each changed part; one that fails keeps its changes. Only reachable with something to save (the button, ⌘S). */
    @action async save() {
        if (this.isBusy) {
            return;
        }

        const edits = this.#edits.filter((edit) => edit.save);
        this.isSaving = true;
        try {
            for (const edit of edits) {
                if (!(await this.#failed(() => edit.save()))) {
                    edit.clear();
                }
            }
        } finally {
            this.isSaving = false;
        }
    }

    /** Only reachable with something to discard with, while nothing is running (the button). */
    @action async discard() {
        const edits = this.#edits.filter((edit) => edit.discard);
        this.isDiscarding = true;
        try {
            for (const edit of edits) {
                await edit.discard();
                edit.clear();
            }
        } finally {
            this.isDiscarding = false;
        }
    }

    /** The count changed, or another settings page opened with changes of its own: the chip follows. */
    @action updateChip() {
        this.#setChip(this.count);
    }
}
