import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { initials } from '../../utils/shell';

/**
 * `Layout::ImpersonationBanner` — impersonation mode on the canvas (J2): an
 * amber frame round the whole window and a banner at the top saying whose
 * console this is, with "End session".
 *
 * `@name` and `@role` name the user being viewed as; `@onEnd` ends the
 * session. The button stays disabled while `@onEnd`'s promise is pending.
 */
export default class LayoutImpersonationBannerComponent extends Component {
    @tracked isEnding = false;

    get destination() {
        return document.body;
    }

    get initials() {
        return initials(this.args.name) || '?';
    }

    @action async end() {
        if (typeof this.args.onEnd !== 'function') {
            return;
        }

        this.isEnding = true;
        try {
            await this.args.onEnd();
        } finally {
            this.isEnding = false;
        }
    }
}
