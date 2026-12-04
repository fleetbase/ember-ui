import { getEngineParent } from '@ember/engine';

/**
 * The split view's second pane (C2) is a second instance of the application,
 * booted into an element of the first with `Application#buildInstance()`. It
 * has its own router, so its links move its own page, not the browser URL,
 * and it shares the document, the theme, the store's backend and the loaded
 * engines with the main instance.
 *
 * `bootSplitPane()` registers `config:split-pane` on the new instance before
 * it boots. The console reads it (`isSplitPane(owner)`) to render its canvas
 * without chrome and to leave the taskbar workspace alone.
 */

/** The registration a split pane instance carries. */
export const SPLIT_PANE = 'config:split-pane';

/**
 * The application instance an owner belongs to: the owner itself, or for an
 * engine instance, the instance it is mounted in (engines nest).
 *
 * @param {Object} owner
 * @returns {Object|null}
 */
export function rootInstanceOf(owner) {
    let current = owner ?? null;
    for (let parent = current && getEngineParent(current); parent; parent = getEngineParent(parent)) {
        current = parent;
    }
    return current;
}

/**
 * The split pane options of an owner, or null for the main instance. An engine
 * answers for the application instance it is mounted in.
 *
 * @param {Object} owner
 * @returns {Object|null}
 */
export function splitPaneConfig(owner) {
    const root = rootInstanceOf(owner);
    if (!root || typeof root.lookup !== 'function' || root.isDestroyed || root.isDestroying) {
        return null;
    }

    return root.lookup(SPLIT_PANE) ?? null;
}

/**
 * The element an owner's pages render in: a split pane's own element, or the
 * document for the main instance. Query it instead of `document` for anything
 * a page looks up by selector in its own canvas.
 *
 * @param {Object} owner
 * @returns {Element|Document}
 */
export function renderRootOf(owner) {
    return splitPaneConfig(owner)?.element ?? document;
}

/** Whether an owner is a split pane instance. */
export function isSplitPane(owner) {
    return splitPaneConfig(owner) !== null;
}

/**
 * The pane's event dispatcher hands everything to the main instance's. The main
 * dispatcher listens on `body`, which already holds the pane, and finds a classic
 * component's handler from its element whichever instance rendered it, so the
 * pane needs no listeners of its own. Setting up a second one is also what Ember
 * refuses: a root element inside another application's root element. It is a
 * subclass of the main one's class because the instance checks that it is an
 * EventDispatcher.
 */
export function delegatingEventDispatcher(main, Base = main?.constructor) {
    return class SplitPaneEventDispatcher extends Base {
        setup() {
            this.lazyEvents = main?.lazyEvents ?? new Map();
        }

        setupHandlerForBrowserEvent(event) {
            main?.setupHandlerForBrowserEvent?.(event);
        }

        setupHandlerForEmberEvent(event) {
            main?.setupHandlerForEmberEvent?.(event);
        }

        destroy() {
            // Nothing to remove: the listeners are the main dispatcher's.
            this._didSetup = false;
            return super.destroy(...arguments);
        }
    };
}

/**
 * The pane's page titles name the pane; they never change the document title,
 * which belongs to the main instance.
 */
export function paneTitleService(Base) {
    return class SplitPanePageTitleService extends Base {
        _updateTitle() {
            this.titleDidUpdate(this.toString());
        }
    };
}

/**
 * Boot a second instance of `mainInstance`'s application into `element` and
 * visit `url` there.
 *
 * @param {ApplicationInstance} mainInstance
 * @param {HTMLElement} element
 * @param {String} url
 * @param {Object} [options] Kept as `config:split-pane` on the new instance
 * @returns {Promise<ApplicationInstance>}
 */
export async function bootSplitPane(mainInstance, element, url, options = {}) {
    const instance = mainInstance.application.buildInstance();

    instance.register(SPLIT_PANE, { ...options, element, url }, { instantiate: false });
    instance.register('event_dispatcher:main', delegatingEventDispatcher(mainInstance.lookup('event_dispatcher:main')));

    const PageTitle = mainInstance.factoryFor('service:page-title')?.class;
    if (PageTitle) {
        instance.register('service:page-title', paneTitleService(PageTitle));
    }

    await instance.boot({ rootElement: element, location: 'none', isBrowser: true, shouldRender: true, isInteractive: true });
    await instance.visit(url);
    return instance;
}

/**
 * Tear a pane instance down. Errors from the instance's own teardown are
 * reported, not thrown: the main instance carries on either way.
 *
 * @param {ApplicationInstance} instance
 */
export function destroySplitPane(instance) {
    if (!instance || instance.isDestroying || instance.isDestroyed) {
        return;
    }

    try {
        instance.destroy();
    } catch (error) {
        console.error('[split-pane] teardown failed:', error);
    }
}
