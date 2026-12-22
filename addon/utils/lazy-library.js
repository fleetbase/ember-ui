import { tracked } from '@glimmer/tracking';
import { cancel, join, later } from '@ember/runloop';
import { isDestroyed, isDestroying } from '@ember/destroyable';
import { debug } from '@ember/debug';

/** How long, in ms, a download may take before the part that waits for it offers to try again. */
export const LIBRARY_TIMEOUT = 30000;

/**
 * Loads an npm package that is imported on use, and lets a failed download be tried again.
 *
 * ember-auto-import keeps the promise of `import('x')` in loader.js, a failed one included,
 * so a second `import('x')` would fail at once without asking the server. Forgetting the
 * module makes it ask.
 *
 * @param {Object<String, Function>} modules package name → `() => import('<the same name>')`
 * @return {Promise<Array>} the packages, in order
 */
export function importModules(modules) {
    return Promise.all(
        Object.entries(modules).map(([name, load]) =>
            load().catch((error) => {
                const id = `_eai_dyn_${name}`;
                if (window.requirejs?.entries?.[id]) {
                    window.requirejs.unsee(id);
                }
                throw error;
            })
        )
    );
}

/**
 * A heavy library that is downloaded when the first component that needs it appears, instead
 * of with the console. One instance is shared by every component that uses the library:
 *
 *     export const chartLibrary = new LazyLibrary('The chart', () => importModules({ … }));
 *
 * A component calls `request()` in its constructor and draws the real part once `isReady`, or
 * hands `whenReady` what to do then. `<LibraryState @library={{…}} />` shows that it loads, or
 * that it could not and the way to try again. Once loaded both are immediate, so nothing
 * flickers the next time.
 */
export default class LazyLibrary {
    /** `idle`, `loading`, `ready` or `failed`. */
    @tracked state = 'idle';

    /** How often the download has failed. */
    @tracked failures = 0;

    library = null;
    waiting = [];
    loading = null;

    /**
     * @param {String} label what the person waits for, as the start of a sentence: "The chart"
     * @param {Function} load resolves to the library
     * @param {Object} [options]
     * @param {Number} [options.timeout]
     */
    constructor(label, load, { timeout = LIBRARY_TIMEOUT } = {}) {
        this.label = label;
        this.importLibrary = load;
        this.timeout = timeout;
    }

    get isReady() {
        return this.state === 'ready';
    }

    get isFailed() {
        return this.state === 'failed';
    }

    /**
     * Runs `callback` with the library: at once when it is there, else once it has loaded, after
     * a retry too. Not when `owner` has been destroyed by then.
     *
     * @param {Object} owner a component
     * @param {Function} callback
     */
    whenReady(owner, callback) {
        if (this.library) {
            callback(this.library);
            return;
        }

        this.waiting.push({ owner, callback });
        this.request();
    }

    /** Starts the download unless it is there or under way, once this render is done: what it draws reads `state`. */
    request() {
        if (!this.library) {
            later(this, this.load, 0);
        }
    }

    /**
     * Downloads the library, or joins the download under way. Never rejects: a failure is in
     * `state`.
     *
     * @return {Promise<Object|null>} the library, null when it could not be loaded
     */
    load() {
        if (this.library) {
            return Promise.resolve(this.library);
        }

        if (!this.loading) {
            this.state = 'loading';
            this.loading = new Promise((resolve) => {
                // A run loop timer, so a test's settled() waits for the download.
                const timer = later(this, () => this.fail(new Error(`no answer within ${this.timeout} ms`), resolve), this.timeout);
                this.importLibrary().then(
                    (library) => {
                        cancel(timer);
                        // Also when it arrives after the time was up.
                        join(this, this.finish, library, resolve);
                    },
                    (error) => {
                        cancel(timer);
                        join(this, this.fail, error, resolve);
                    }
                );
            });
        }

        return this.loading;
    }

    finish(library, resolve) {
        resolve(library);
        if (this.library) {
            return;
        }

        this.library = library;
        this.loading = null;
        this.state = 'ready';

        const waiting = this.waiting;
        this.waiting = [];
        for (const { owner, callback } of waiting) {
            if (!isDestroying(owner) && !isDestroyed(owner)) {
                callback(library);
            }
        }
    }

    fail(error, resolve) {
        resolve(null);
        // Already loaded by a later try, or already counted as failed when the time was up.
        if (this.library || this.state === 'failed') {
            return;
        }

        debug(`[lazy-library] ${this.label} could not be loaded: ${error?.message ?? error}`);
        this.loading = null;
        this.failures += 1;
        this.state = 'failed';
    }
}
