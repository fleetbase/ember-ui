import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';

/** Below these, in px, there is no room for a title and two buttons. */
const ROOMY = { width: 240, height: 170 };

/**
 * `LibraryState` — covers a component's own space while the library it is drawn with
 * downloads (utils/lazy-library), and when that failed: what is missing, "Try again" and
 * "Reload page". Renders nothing once the library is there.
 *
 * Put it inside an element with a position, which keeps its size: it takes no room itself.
 * Where it is too small for both buttons, "Try again" becomes "Reload page" once trying
 * again has failed as well.
 *
 * - `@library` — the LazyLibrary.
 * - `@failureOnly` — shows nothing while it loads, for a part that can be read meanwhile.
 * - `@onReload` — default: reload the page.
 */
export default class LibraryStateComponent extends Component {
    @tracked isTight = false;

    get isFailed() {
        return this.args.library.isFailed;
    }

    get isShown() {
        return this.isFailed || (!this.args.library.isReady && !this.args.failureOnly);
    }

    get title() {
        return `${this.args.library.label} couldn’t load`;
    }

    /** Trying again did not help: the file may be gone, after an update of Fleetbase. */
    get shouldReload() {
        return this.args.library.failures > 1;
    }

    @action measure(element) {
        this.isTight = element.offsetWidth < ROOMY.width || element.offsetHeight < ROOMY.height;
    }

    @action retry(event) {
        event?.stopPropagation?.();
        this.args.library.load();
    }

    @action reload(event) {
        event?.stopPropagation?.();
        /* istanbul ignore else -- a test run cannot reload its page and survive */
        if (typeof this.args.onReload === 'function') {
            this.args.onReload();
        } else {
            window.location.reload();
        }
    }
}
