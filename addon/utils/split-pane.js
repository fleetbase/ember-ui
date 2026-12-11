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

/** A kept pane's root while it moves to its new page: laid out, not shown. */
export const PENDING_CLASS = 'is-pending';

/** Where a warmed pane waits before it has a page to show: a light console page. */
export const WARM_URL = '/notifications';

/**
 * One booted pane instance kept per main instance, out of the document, for
 * the next split: `Promise<{ instance, root }>`. Booting a pane is the slow
 * part of a split (the console signs in, loads the user and the engines
 * again), so a closed split's pane is parked here rather than destroyed, and
 * ⧉ Split warms one while the user picks a page.
 */
const PARKED = new WeakMap();

function paneRoot() {
    const root = document.createElement('div');
    root.className = 'fb-split-pane-root';
    return root;
}

function isAlive(instance) {
    return Boolean(instance) && !instance.isDestroying && !instance.isDestroyed;
}

async function bootInto(mainInstance, root, url, options = {}) {
    const instance = mainInstance.application.buildInstance();

    instance.register(SPLIT_PANE, { ...options, element: root, url }, { instantiate: false });
    instance.register('event_dispatcher:main', delegatingEventDispatcher(mainInstance.lookup('event_dispatcher:main')));

    const PageTitle = mainInstance.factoryFor('service:page-title')?.class;
    if (PageTitle) {
        instance.register('service:page-title', paneTitleService(PageTitle));
    }

    await instance.boot({ rootElement: root, location: 'none', isBrowser: true, shouldRender: true, isInteractive: true });
    await instance.visit(url);
    return instance;
}

/**
 * Whether panes may be booted ahead of a split: in the app, not in its tests,
 * whose owners would boot a whole second test application.
 *
 * @param {ApplicationInstance} mainInstance
 * @returns {Boolean}
 */
export function canWarmSplitPane(mainInstance) {
    const config = mainInstance?.resolveRegistration?.('config:environment');
    return typeof mainInstance?.application?.buildInstance === 'function' && config?.environment !== 'test';
}

/**
 * Boot a pane out of sight, at `WARM_URL`, for the next split to use. Does
 * nothing while one is parked or booting.
 *
 * @param {ApplicationInstance} mainInstance
 * @returns {Promise<Object>|null} The parked pane, once booted
 */
export function warmSplitPane(mainInstance) {
    if (!canWarmSplitPane(mainInstance) || PARKED.has(mainInstance)) {
        return PARKED.get(mainInstance) ?? null;
    }

    const root = paneRoot();
    const pending = bootInto(mainInstance, root, WARM_URL).then((instance) => ({ instance, root }));
    PARKED.set(mainInstance, pending);
    pending.catch(() => PARKED.delete(mainInstance));
    return pending;
}

/**
 * Keep a closed split's pane for the next one, out of the document. A pane is
 * already parked: this one is destroyed.
 *
 * @param {ApplicationInstance} mainInstance
 * @param {ApplicationInstance} instance
 * @returns {Boolean} Whether it was parked
 */
export function parkSplitPane(mainInstance, instance) {
    const root = isAlive(instance) ? instance.lookup(SPLIT_PANE)?.element : null;
    if (!root || !mainInstance || PARKED.has(mainInstance)) {
        destroySplitPane(instance);
        return false;
    }

    root.remove();
    PARKED.set(mainInstance, Promise.resolve({ instance, root }));
    return true;
}

/** Destroy the parked pane of a main instance, if any (the main instance is going away). */
export function discardParkedSplitPane(mainInstance) {
    const parked = PARKED.get(mainInstance);
    PARKED.delete(mainInstance);
    parked?.then(({ instance }) => destroySplitPane(instance)).catch(() => {});
}

/**
 * Show `url` in `element` in a pane instance of `mainInstance`'s application:
 * the parked one when there is one (it only has to move), else a new one.
 *
 * @param {ApplicationInstance} mainInstance
 * @param {HTMLElement} element
 * @param {String} url
 * @param {Object} [options] Kept as `config:split-pane` on the new instance
 * @returns {Promise<ApplicationInstance>}
 */
export async function bootSplitPane(mainInstance, element, url, options = {}) {
    const parked = PARKED.get(mainInstance);
    if (parked) {
        PARKED.delete(mainInstance);
        try {
            const { instance, root } = await parked;
            if (isAlive(instance)) {
                Object.assign(instance.lookup(SPLIT_PANE), options, { element: root, url });
                // It still shows the page it had: keep that out of sight until the new one has drawn.
                root.classList.add(PENDING_CLASS);
                element.appendChild(root);
                try {
                    await instance.visit(url);
                } finally {
                    root.classList.remove(PENDING_CLASS);
                }
                return instance;
            }
        } catch {
            // The warm boot failed: boot afresh below.
        }
    }

    const root = paneRoot();
    element.appendChild(root);
    return bootInto(mainInstance, root, url, options);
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

/** How long the window left behind takes to grow into a closing split window's place, in ms (canvas.css). */
export const SPLIT_CLOSE_MS = 220;

/** Whether the user asked for less motion: windows then change at once. */
export function prefersReducedMotion() {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
