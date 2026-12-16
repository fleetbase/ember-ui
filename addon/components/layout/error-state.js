import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { getOwner } from '@ember/application';
import { optionalService } from '../../utils/shell';

/** The HTTP status an error carries, from an ember-data adapter error, a fetch error or a plain object. */
export function errorStatus(error) {
    const status = error?.status ?? error?.errors?.[0]?.status ?? error?.response?.status;
    const parsed = Number(status);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;

    return /not found/i.test(error?.message ?? '') ? 404 : null;
}

/** A short id to quote when reporting the error. */
export function errorId(random = Math.random) {
    return `err_${random().toString(36).slice(2, 6)}`;
}

/**
 * `Layout::ErrorState` — what a route shows when it fails to load (J5). The
 * shell stays, so the rest of the app keeps working.
 *
 * - 404: "We couldn't find that {@resource}", with "Close tab" (in a tab)
 *   and "Go back".
 * - 503: maintenance, "Fleetbase is being upgraded", with "Try again".
 * - Anything else: "{@module} couldn't load", an error id and time to quote,
 *   "Copy details" and "Try again".
 *
 * Arguments: `@error` (the route's error), `@module` (e.g. "Ledger"),
 * `@resource` (e.g. "order"), `@onRetry` (default: reload the page).
 */
export default class LayoutErrorStateComponent extends Component {
    @tracked copied = false;

    id = errorId();
    time = new Date().toTimeString().slice(0, 8);

    get status() {
        return errorStatus(this.args.error);
    }

    get kind() {
        if (this.status === 404) return 'not-found';
        if (this.status === 503) return 'maintenance';
        return 'failed';
    }

    get isNotFound() {
        return this.kind === 'not-found';
    }

    get isMaintenance() {
        return this.kind === 'maintenance';
    }

    get title() {
        if (this.isNotFound) return `We couldn’t find that ${this.args.resource ?? 'page'}`;
        if (this.isMaintenance) return 'Fleetbase is being upgraded';
        return `${this.args.module ?? 'This page'} couldn’t load`;
    }

    get description() {
        if (this.isNotFound) return 'It was deleted, moved or never existed. Your other tabs are still open.';
        if (this.isMaintenance) return 'We’ll be back in a few minutes. Drivers can keep working in the app; their updates sync when we’re back.';
        return 'Something went wrong on our side. The other modules are still working.';
    }

    get workspace() {
        return optionalService(getOwner(this), 'workspace');
    }

    /** The open tab, when the error shows inside one. */
    get activeTab() {
        return this.workspace?.activeTab ?? null;
    }

    get details() {
        const message = this.args.error?.message ?? String(this.args.error ?? 'Unknown error');
        return `Error ID ${this.id} · ${this.time} · ${this.status ?? 'no status'} · ${window.location.pathname}\n${message}`;
    }

    @action closeTab() {
        this.workspace.closeTab(this.activeTab.id);
    }

    @action goBack() {
        window.history.back();
    }

    @action retry() {
        /* istanbul ignore else -- without @onRetry it reloads the page, which a test run cannot
           do and survive (window.location.reload cannot be stubbed) */
        if (typeof this.args.onRetry === 'function') {
            return this.args.onRetry();
        }

        /* istanbul ignore next */
        window.location.reload();
    }

    @action async copyDetails() {
        try {
            await navigator.clipboard.writeText(this.details);
            this.copied = true;
        } catch {
            this.copied = false;
        }
    }
}
