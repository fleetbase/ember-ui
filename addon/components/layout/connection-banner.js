import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { later, cancel } from '@ember/runloop';

/** How long "Back online" stays up. */
export const BACK_ONLINE_MS = 4000;

/**
 * `Layout::ConnectionBanner` — the offline banner (J5): while the browser is
 * offline, a banner over the shell says live updates are paused; when it is
 * back, "Back online" shows for a few seconds. The top bar renders it.
 *
 * `@online` overrides `navigator.onLine` for the first render (tests).
 */
export default class LayoutConnectionBannerComponent extends Component {
    @tracked state = (this.args.online ?? navigator.onLine) ? 'online' : 'offline';

    constructor() {
        super(...arguments);
        window.addEventListener('online', this.wentOnline);
        window.addEventListener('offline', this.wentOffline);
    }

    willDestroy() {
        super.willDestroy(...arguments);
        window.removeEventListener('online', this.wentOnline);
        window.removeEventListener('offline', this.wentOffline);
        cancel(this.timer);
    }

    get destination() {
        return document.body;
    }

    get isOffline() {
        return this.state === 'offline';
    }

    get isBack() {
        return this.state === 'back';
    }

    @action wentOffline() {
        cancel(this.timer);
        this.state = 'offline';
    }

    @action wentOnline() {
        if (this.state !== 'offline') return;

        this.state = 'back';
        this.timer = later(this, this.settle, BACK_ONLINE_MS);
    }

    settle() {
        this.state = 'online';
    }
}
