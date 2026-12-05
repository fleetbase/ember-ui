import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';
import { parseRelease } from '../../utils/release-notes';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const RELEASES_URL = 'https://api.github.com/repos/fleetbase/fleetbase/releases?per_page=1';
export const CHANGELOG_URL = 'https://github.com/fleetbase/fleetbase/releases';

/**
 * `Layout::WhatsNew` — the "What's new" dialog (K7): the latest release's
 * version, date and tagline over a gradient, then its highlights tagged New,
 * Improved or Fixed, a link to the full changelog and "Got it". Esc, ×,
 * "Got it" or a click on the backdrop close it.
 *
 * - `@isOpen` opens it; `@onClose()` is called when it closes.
 * - `@fetch` replaces `window.fetch` (tests).
 */
export default class LayoutWhatsNewComponent extends Component {
    @tracked release = null;
    @tracked isLoading = false;
    @tracked loadError = null;

    titleId = `${guidFor(this)}-title`;
    changelogUrl = CHANGELOG_URL;

    /** Where the dialog renders: the document body. */
    get destination() {
        return document.body;
    }

    /** "WHAT'S NEW · v0.9.3 · 4 DEC" */
    get kicker() {
        const parts = ["What's new"];
        if (this.release?.version) parts.push(this.release.version);
        if (this.release?.date) {
            const date = new Date(this.release.date);
            if (!isNaN(date)) parts.push(`${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`);
        }
        return parts.join(' · ');
    }

    @action load(element) {
        element.focus();
        // A reopen keeps the release already loaded.
        if (this.release) return;

        this.isLoading = true;
        this.loadError = null;
        const fetcher = this.args.fetch ?? window.fetch.bind(window);

        return fetcher(RELEASES_URL)
            .then((response) => {
                if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
                return response.json();
            })
            .then((releases) => {
                this.release = parseRelease(Array.isArray(releases) ? releases[0] : null);
                if (!this.release) this.loadError = 'There are no releases yet.';
            })
            .catch(() => {
                // GitHub allows 60 unauthenticated requests an hour per IP.
                this.loadError = 'The release notes could not be loaded. The full changelog is on GitHub.';
            })
            .finally(() => {
                this.isLoading = false;
            });
    }

    @action onKeydown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.close();
        }
    }

    @action onBackdropClick(event) {
        if (event.target === event.currentTarget) {
            this.close();
        }
    }

    @action close() {
        this.args.onClose?.();
    }
}
