import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { getOwner } from '@ember/application';
import { later, cancel } from '@ember/runloop';

/** How long "Back online" stays up. */
export const BACK_ONLINE_MS = 4000;
/** How often the server is tried again while offline, and how long one try may take. */
export const RETRY_MS = 5000;
export const PROBE_TIMEOUT_MS = 8000;

/** Whether the API's host answers at all, within `timeout` ms; any answer counts, errors included. */
export async function canReach(url, timeout = PROBE_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
        await fetch(url, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: controller.signal });
        return true;
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * `Layout::ConnectionBanner` — the offline notice (J5), a chip in the top bar:
 * "Offline" while the server can't be reached, then "Back online" for a few
 * seconds.
 *
 * The browser's online flag only prompts a check: it can stay "offline" for
 * hours after a sleep or a network change, so the server is tried before the
 * notice shows and every few seconds while it does.
 *
 * - `@online` overrides `navigator.onLine` for the first render (tests).
 * - `@probe`: async, true when the server answers (tests).
 * - `@retryEvery`: ms between tries (tests).
 */
export default class LayoutConnectionBannerComponent extends Component {
    @tracked state = 'online';

    constructor() {
        super(...arguments);
        window.addEventListener('online', this.wentOnline);
        window.addEventListener('offline', this.check);
        if (!(this.args.online ?? navigator.onLine)) {
            this.check();
        }
    }

    willDestroy() {
        super.willDestroy(...arguments);
        window.removeEventListener('online', this.wentOnline);
        window.removeEventListener('offline', this.check);
        clearTimeout(this.retry);
        cancel(this.timer);
    }

    get isOffline() {
        return this.state === 'offline';
    }

    get isBack() {
        return this.state === 'back';
    }

    probe() {
        if (this.args.probe) {
            return this.args.probe();
        }
        return canReach(getOwner(this).resolveRegistration('config:environment')?.API?.host || window.location.origin);
    }

    @action async check() {
        clearTimeout(this.retry);
        // Only the latest check counts; an "online" event also overrides one under way.
        const check = (this.latestCheck = {});
        const reached = await this.probe();
        if (this.isDestroying || this.latestCheck !== check) return;

        if (reached) {
            this.wentOnline();
            return;
        }

        cancel(this.timer);
        this.state = 'offline';
        // Not a run-loop timer: those would keep every test's settled() waiting while offline.
        this.retry = setTimeout(this.check, this.args.retryEvery ?? RETRY_MS);
    }

    @action wentOnline() {
        clearTimeout(this.retry);
        this.latestCheck = null;
        if (this.state !== 'offline') return;

        this.state = 'back';
        this.timer = later(this, this.settle, BACK_ONLINE_MS);
    }

    settle() {
        this.state = 'online';
    }
}
