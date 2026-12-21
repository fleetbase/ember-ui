import Service, { inject as service } from '@ember/service';
import Evented from '@ember/object/evented';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';
import { getOwner } from '@ember/application';
import { shellState } from './shell';
import { canPopOut, popOut } from '../utils/pop-out';
import { activeLock } from '../utils/shell';
import isModel from '@fleetbase/ember-core/utils/is-model';

/**
 * How many sheets a canvas stack holds (B3). Opening one more drops the
 * oldest overlay.
 * @type {Number}
 */
export const MAX_SHEETS = 4;

/**
 * Service for managing the state and interactions of resource context panels.
 * This service provides a robust, composable, and reusable overlay panel system
 * that renders contextual panels for any Fleetbase model/resource across the app.
 *
 * @class ResourceContextPanelService
 * @memberof @fleetbase/ember-ui
 * @extends Service
 */
export default class ResourceContextPanelService extends Service.extend(Evented) {
    @service router;
    @service notifications;

    /**
     * Stack of open overlay definitions.
     * @type {Array<OverlayDefinition>}
     * @tracked
     */
    @tracked overlays = [];

    /**
     * The currently active tab for each overlay.
     * Maps overlay ID to active tab key.
     * @type {Object}
     * @tracked
     */
    @tracked activeTabs = {};

    /**
     * Overlays parked out of the stack, oldest first. Nothing renders them yet:
     * the canvas taskbar (shell phase 4) lists them and calls `unpark()`.
     * @type {Array<OverlayDefinition>}
     * @tracked
     */
    @tracked parked = [];

    /**
     * Whether panels offer a park button. Off until something can show parked
     * panels again (the taskbar calls `enableParking()`); an overlay can also
     * opt in on its own with `parkable: true` or an `onPark` hook.
     * @type {Boolean}
     * @tracked
     */
    @tracked parkingEnabled = false;

    /**
     * The record sheet that is a page of its own (a details route in the canvas
     * layout). It sits at the bottom of the sheet stack, under the overlays,
     * until its spine brings it forward. `Layout::Resource::Panel` registers it:
     * `{ id, title, close(), park()?, openAsTab()? }`.
     * @type {Object|null}
     * @tracked
     */
    @tracked base = null;

    /**
     * Whether the base sheet was brought in front of the overlays.
     * @type {Boolean}
     * @tracked
     */
    @tracked baseOnTop = false;

    #urlResolvers = [];

    /**
     * @private
     * Tracks registered route change listeners for overlays that should close on transition.
     * @type {Map<string, Function>}
     */
    #routeListeners = new Map();

    /**
     * Opens a new overlay panel with the given definition.
     *
     * @method open
     * @param {OverlayDefinition} definition - The overlay definition
     * @returns {String|null} The overlay ID, or null while the console is locked
     */
    @action open(definition) {
        if (activeLock(getOwner(this))) {
            return null;
        }

        // Validate first: the checks below dereference `definition`, so a missing one used to die
        // with a TypeError before ever reaching `#validateDefinition`'s own error.
        this.#validateDefinition(definition);

        // Generate ID if not provided
        if (!definition.id) {
            definition.id = this.#generateId();
        }

        // Default size to medium
        if (!definition.size) {
            definition.size = 'sm';
        }

        // If should close on transition away
        if (definition.closeOnTransition === true) {
            this.#registerCloseOnTransition(definition);
        }

        // Set initial active tab if tabs are provided
        if (definition.tabs && definition.tabs.length > 0) {
            const initialTab = definition.initialTab || definition.tabs[0].key;
            this.activeTabs = {
                ...this.activeTabs,
                [definition.id]: initialTab,
            };
        }

        // A canvas stack holds MAX_SHEETS: the oldest overlays make room.
        if (shellState.isCanvas) {
            const room = MAX_SHEETS - 1 - (this.base ? 1 : 0);
            this.overlays.slice(0, Math.max(0, this.overlays.length - room)).forEach((overlay) => this.close(overlay.id));
        }

        // Add to overlay stack
        this.overlays = [...this.overlays, definition];
        this.baseOnTop = false;

        // Sync with route if enabled
        if (definition.routeSync) {
            this.#syncToRoute(definition);
        }

        // Call onOpen hook
        if (definition.onOpen) {
            definition.onOpen({ resource: definition.resource ?? definition.model, model: definition.resource ?? definition.model, close: () => this.close(definition.id) });
        }

        return definition.id;
    }

    /**
     * Updates an existing overlay with new properties.
     *
     * @method update
     * @param {String} id - The overlay ID
     * @param {Partial<OverlayDefinition>} partial - Partial overlay definition to merge
     */
    @action update(id, partial) {
        const overlayIndex = this.overlays.findIndex((overlay) => overlay.id === id);
        if (overlayIndex === -1) {
            throw new Error(`Overlay with ID ${id} not found`);
        }

        const updatedOverlay = { ...this.overlays[overlayIndex], ...partial };
        this.#validateDefinition(updatedOverlay);

        this.overlays = [...this.overlays.slice(0, overlayIndex), updatedOverlay, ...this.overlays.slice(overlayIndex + 1)];

        // Sync with route if enabled
        if (updatedOverlay.routeSync) {
            this.#syncToRoute(updatedOverlay);
        }
    }

    /**
     * Closes an overlay panel.
     *
     * @method close
     * @param {String} [id] - The overlay ID. If not provided, closes the active overlay.
     * @returns {Promise<void>}
     */
    /* eslint-disable no-unused-vars */
    @action async close(id) {
        let overlayToClose;
        let overlayIndex;

        if (id) {
            overlayIndex = this.overlays.findIndex((overlay) => overlay.id === id);
            if (overlayIndex === -1) {
                return; // Overlay not found, nothing to close
            }
            overlayToClose = this.overlays[overlayIndex];
        } else {
            // Close the active (top-most) overlay
            if (this.overlays.length === 0) {
                return; // No overlays to close
            }
            overlayIndex = this.overlays.length - 1;
            overlayToClose = this.overlays[overlayIndex];
        }

        // Call onClose hook and wait for it if it returns a promise
        if (overlayToClose.onClose) {
            const result = overlayToClose.onClose({
                model: overlayToClose.model,
                close: () => this.close(overlayToClose.id),
            });
            if (result && typeof result.then === 'function') {
                await result;
            }
        }

        // Remove from overlay stack
        this.overlays = [...this.overlays.slice(0, overlayIndex), ...this.overlays.slice(overlayIndex + 1)];

        // Clean up active tab tracking
        const { [overlayToClose.id]: removedTab, ...remainingTabs } = this.activeTabs;
        this.activeTabs = remainingTabs;

        // Detach route listener if it was registered
        this.#unregisterCloseOnTransition(overlayToClose.id);

        // Clear route sync if enabled
        if (overlayToClose.routeSync) {
            this.#clearFromRoute(overlayToClose);
        }
    }

    /**
     * Turns the park button on (or off) for every panel.
     *
     * @method enableParking
     * @param {Boolean} [enabled=true]
     */
    @action enableParking(enabled = true) {
        this.parkingEnabled = Boolean(enabled);
    }

    /**
     * Whether an overlay can be parked.
     *
     * @method canPark
     * @param {OverlayDefinition} overlay
     * @returns {Boolean}
     */
    canPark(overlay) {
        return Boolean(overlay) && (this.parkingEnabled || overlay.parkable === true || typeof overlay.onPark === 'function');
    }

    /**
     * Moves an overlay out of the stack into `parked`, keeping its definition
     * (and active tab) so `unpark()` can bring it back. Triggers
     * `overlay.parked` with the overlay and calls its `onPark` hook.
     *
     * @method park
     * @param {String} [id] - The overlay ID; the active overlay when omitted
     * @returns {OverlayDefinition|null} The parked overlay
     */
    @action park(id) {
        const overlay = id ? this.getById(id) : this.getActive();
        if (!overlay) {
            return null;
        }

        this.overlays = this.overlays.filter((open) => open !== overlay);
        this.parked = [...this.parked, overlay];

        if (typeof overlay.onPark === 'function') {
            overlay.onPark({ resource: overlay.resource ?? overlay.model, model: overlay.resource ?? overlay.model, unpark: () => this.unpark(overlay.id) });
        }
        this.trigger('overlay.parked', overlay);

        return overlay;
    }

    /**
     * Puts a parked overlay back on top of the stack. Triggers `overlay.unparked`.
     *
     * @method unpark
     * @param {String} id - The overlay ID
     * @returns {OverlayDefinition|null} The restored overlay
     */
    @action unpark(id) {
        const overlay = this.parked.find((parked) => parked.id === id);
        if (!overlay) {
            return null;
        }

        this.parked = this.parked.filter((parked) => parked !== overlay);
        this.overlays = [...this.overlays, overlay];
        this.trigger('overlay.unparked', overlay);

        return overlay;
    }

    /**
     * Whether an overlay is parked.
     *
     * @method isParked
     * @param {String} id - The overlay ID
     * @returns {Boolean}
     */
    isParked(id) {
        return this.parked.some((parked) => parked.id === id);
    }

    /**
     * Closes all open overlay panels.
     *
     * @method closeAll
     * @returns {Promise<void>}
     */
    @action async closeAll() {
        // Close overlays in reverse order (top to bottom)
        const overlaysToClose = [...this.overlays].reverse();

        for (const overlay of overlaysToClose) {
            await this.close(overlay.id);
        }
    }

    /**
     * Sets the active tab for a tabbed overlay.
     *
     * @method setActiveTab
     * @param {String} id - The overlay ID
     * @param {String} tabKey - The tab key to activate
     */
    @action setActiveTab(id, tabKey) {
        const overlay = this.getById(id);
        if (!overlay) {
            throw new Error(`Overlay with ID ${id} not found`);
        }

        if (!overlay.tabs) {
            throw new Error(`Overlay with ID ${id} does not have tabs`);
        }

        const tab = overlay.tabs.find((t) => t.key === tabKey || t.id === tabKey);
        if (!tab) {
            throw new Error(`Tab with key ${tabKey} not found in overlay ${id}`);
        }

        // Check beforeLeave guard on current tab
        const currentTabKey = this.activeTabs[id];
        if (currentTabKey && currentTabKey !== tabKey) {
            const currentTab = overlay.tabs.find((t) => t.key === currentTabKey);
            if (currentTab && currentTab.beforeLeave) {
                const canLeave = currentTab.beforeLeave({
                    model: overlay.model,
                    close: () => this.close(id),
                });

                // Handle async beforeLeave
                if (canLeave && typeof canLeave.then === 'function') {
                    canLeave.then((result) => {
                        if (result) {
                            this.#setActiveTabInternal(id, tabKey, overlay);
                        }
                    });
                    return;
                } else if (!canLeave) {
                    return; // Guard prevented tab change
                }
            }
        }

        this.#setActiveTabInternal(id, tabKey, overlay);
    }

    /**
     * Internal method to set active tab without guards.
     *
     * @private
     * @method #setActiveTabInternal
     * @param {String} id - The overlay ID
     * @param {String} tabKey - The tab key to activate
     * @param {OverlayDefinition} overlay - The overlay definition
     */
    #setActiveTabInternal(id, tabKey, overlay) {
        this.activeTabs = {
            ...this.activeTabs,
            [id]: tabKey,
        };

        // Sync with route if enabled
        if (overlay.routeSync) {
            this.#syncTabToRoute(overlay, tabKey);
        }
    }

    /**
     * Registers a router listener to automatically close an overlay when a route transition occurs.
     * This allows overlays to close cleanly when the user navigates away.
     *
     * @private
     * @method _registerCloseOnTransition
     * @param {OverlayDefinition} definition - The overlay definition object containing overlay metadata.
     * @example
     * if (definition.closeOnTransition) {
     *   this._registerCloseOnTransition(definition);
     * }
     */
    #registerCloseOnTransition(definition) {
        // Ensure any previous listener for this overlay is removed
        this.#unregisterCloseOnTransition(definition.id);

        /**
         * Handler for closing the overlay on route change.
         * Uses `routeWillChange` so the overlay closes immediately before navigation.
         */
        const handler = () => {
            this.close(definition.id);
            this.#unregisterCloseOnTransition(definition.id); // cleanup after first fire
        };

        // Attach listener
        this.router.on('routeWillChange', handler);

        // Track the listener for future cleanup
        this.#routeListeners.set(definition.id, handler);
    }

    /**
     * Unregisters a previously registered close-on-transition listener for the specified overlay.
     *
     * @private
     * @method _unregisterCloseOnTransition
     * @param {String} id - The overlay ID whose listener should be removed.
     */
    #unregisterCloseOnTransition(id) {
        const handler = this.#routeListeners.get(id);
        if (handler) {
            this.router.off('routeWillChange', handler);
            this.#routeListeners.delete(id);
        }
    }

    /**
     * Unregisters all active close-on-transition listeners.
     * Useful for cleaning up when the service is destroyed.
     *
     * @private
     * @method _unbindAllCloseOnTransition
     */
    #unbindAllCloseOnTransition() {
        for (const handler of this.#routeListeners.values()) {
            this.router.off('routeWillChange', handler);
        }
        this.#routeListeners.clear();
    }

    /**
     * Releases every `routeWillChange` listener still held when the service goes away.
     * Without this, overlays that were open at teardown leave their handlers attached to
     * the router forever.
     *
     * @method willDestroy
     */
    willDestroy() {
        super.willDestroy(...arguments);
        this.#unbindAllCloseOnTransition();
    }

    /**
     * Gets the currently active overlay (top-most in the stack).
     *
     * @method getActive
     * @returns {OverlayDefinition|null}
     */
    getActive() {
        return this.overlays.length > 0 ? this.overlays[this.overlays.length - 1] : null;
    }

    /**
     * Gets an overlay by its ID.
     *
     * @method getById
     * @param {String} id - The overlay ID
     * @returns {OverlayDefinition|null}
     */
    getById(id) {
        return this.overlays.find((overlay) => overlay.id === id) || null;
    }

    /**
     * Checks if an overlay is open.
     *
     * @method isOpen
     * @param {String} [id] - The overlay ID. If not provided, checks if any overlay is open.
     * @returns {Boolean}
     */
    isOpen(id) {
        if (id) {
            return this.overlays.some((overlay) => overlay.id === id);
        }
        return this.overlays.length > 0;
    }

    /**
     * Gets the current overlay stack.
     *
     * @method stack
     * @returns {Array<OverlayDefinition>}
     */
    stack() {
        return [...this.overlays];
    }

    /**
     * Brings an overlay to the front of the stack.
     *
     * @method bringToFront
     * @param {String} id - The overlay ID
     */
    @action bringToFront(id) {
        if (this.base && id === this.base.id) {
            this.baseOnTop = true;
            return;
        }

        const overlayIndex = this.overlays.findIndex((overlay) => overlay.id === id);
        if (overlayIndex === -1) {
            throw new Error(`Overlay with ID ${id} not found`);
        }

        this.baseOnTop = false;

        if (overlayIndex === this.overlays.length - 1) {
            return; // Already at the front
        }

        const overlay = this.overlays[overlayIndex];
        this.overlays = [...this.overlays.slice(0, overlayIndex), ...this.overlays.slice(overlayIndex + 1), overlay];
    }

    // ── The canvas sheet stack (B3) ─────────────────────────────────────

    /**
     * Register the page's own record sheet as the base of the stack.
     *
     * @method setBase
     * @param {Object} entry `{ id, title, close(), park()?, openAsTab()? }`
     */
    @action setBase(entry) {
        this.base = entry;
        this.baseOnTop = false;
    }

    /**
     * Unregister the base sheet, if it is still `entry`.
     *
     * @method clearBase
     * @param {Object} entry
     */
    @action clearBase(entry) {
        if (this.base === entry) {
            this.base = null;
            this.baseOnTop = false;
        }
    }

    /**
     * Every sheet in the stack, bottom first: `{ id, title, isBase }`.
     * @type {Array<Object>}
     */
    get sheets() {
        const overlays = this.overlays.map((overlay) => ({ id: overlay.id, title: overlayTitle(overlay), isBase: false }));
        if (!this.base) {
            return overlays;
        }

        const base = { id: this.base.id, title: this.base.title ?? null, isBase: true };
        return this.baseOnTop ? [...overlays, base] : [base, ...overlays];
    }

    /**
     * A sheet's position in the stack (0 = bottom), or -1.
     *
     * @method sheetIndex
     * @param {String} id
     * @returns {Number}
     */
    sheetIndex(id) {
        return this.sheets.findIndex((sheet) => sheet.id === id);
    }

    /**
     * Back: close the top sheet, showing the one under it.
     *
     * @method closeTopSheet
     */
    @action closeTopSheet() {
        const top = this.sheets[this.sheets.length - 1];
        if (top) {
            this.closeSheet(top.id);
        }
    }

    /**
     * Close one sheet of the stack, the base included.
     *
     * @method closeSheet
     * @param {String} id
     */
    @action closeSheet(id) {
        if (this.base && id === this.base.id) {
            return this.base.close?.();
        }
        return this.close(id);
    }

    /**
     * Close the whole stack.
     *
     * @method closeSheets
     */
    @action closeSheets() {
        [...this.overlays].reverse().forEach((overlay) => this.close(overlay.id));
        this.base?.close?.();
    }

    get workspace() {
        return getOwner(this)?.lookup('service:workspace') ?? null;
    }

    /**
     * Whether a sheet of the stack can be parked.
     *
     * @method canParkSheet
     * @param {String} id
     * @returns {Boolean}
     */
    canParkSheet(id) {
        if (this.base && id === this.base.id) {
            return typeof this.base.park === 'function';
        }
        return this.canPark(this.getById(id));
    }

    /**
     * Park one sheet: an overlay goes on the workspace tab (or, without
     * workspaces, to `parked`); the base parks as its page.
     *
     * @method parkSheet
     * @param {String} id
     * @param {Object} [options]
     * @param {String} [options.title] The title the sheet shows, for an overlay registered without one
     */
    @action parkSheet(id, { title = null } = {}) {
        if (!this.canParkSheet(id)) {
            return null;
        }
        if (this.base && id === this.base.id) {
            return this.base.park();
        }

        const workspace = this.workspace;
        if (typeof workspace?.parkPanel === 'function') {
            // Named for its chip, and with its page's URL when there is one, so
            // the chip still opens the record after a reload.
            const overlay = this.getById(id);
            const url = this.urlFor(overlay);
            const descriptor = workspace.parkPanel({ ...overlay, title: overlay.title ?? title ?? overlayTitle(overlay), resource: overlayResource(overlay), ...(url ? { url } : {}) });
            if (descriptor) {
                return descriptor;
            }
        }
        return this.park(id);
    }

    /**
     * Park ▁ on the stack bar: every sheet that can be parked, top first.
     *
     * @method parkSheets
     */
    @action parkSheets() {
        [...this.sheets].reverse().forEach((sheet) => this.parkSheet(sheet.id));
    }

    /**
     * Engines say where an overlay's record lives as a page, so ↗ can open it
     * in a tab: `resolver(overlay, resource)` returns a URL, or null for
     * records it does not know. Returns a function that removes it.
     *
     * @method addUrlResolver
     * @param {Function} resolver
     * @returns {Function}
     */
    addUrlResolver(resolver) {
        if (typeof resolver !== 'function') {
            return () => {};
        }
        this.#urlResolvers = [...this.#urlResolvers, resolver];
        return () => {
            this.#urlResolvers = this.#urlResolvers.filter((registered) => registered !== resolver);
        };
    }

    /**
     * The URL of an overlay's record page: its `url` (a string, or a function
     * of the resource), else the first answer of the registered resolvers.
     *
     * @method urlFor
     * @param {OverlayDefinition} overlay
     * @returns {String|null}
     */
    urlFor(overlay) {
        if (!overlay) {
            return null;
        }

        const resource = overlayResource(overlay);
        const candidates = [typeof overlay.url === 'function' ? () => overlay.url(resource) : () => overlay.url, ...this.#urlResolvers.map((resolver) => () => resolver(overlay, resource))];
        for (const candidate of candidates) {
            let url = null;
            try {
                url = candidate();
            } catch (_) {
                url = null;
            }
            if (typeof url === 'string' && url.startsWith('/')) {
                return url;
            }
        }
        return null;
    }

    /**
     * Whether ↗ can open a sheet in a tab of its own.
     *
     * @method canOpenSheetAsTab
     * @param {String} id
     * @returns {Boolean}
     */
    canOpenSheetAsTab(id) {
        if (this.base && id === this.base.id) {
            return typeof this.base.openAsTab === 'function';
        }
        return typeof this.workspace?.openTab === 'function' && Boolean(this.urlFor(this.getById(id)));
    }

    /**
     * ↗: move a sheet into a workspace tab of its own, or in a window, pop it
     * out into a window beside it (D).
     *
     * @method openSheetAsTab
     * @param {String} id
     */
    @action openSheetAsTab(id) {
        if (!this.canOpenSheetAsTab(id)) {
            return null;
        }
        if (this.base && id === this.base.id) {
            return this.base.openAsTab();
        }

        // Closed first: the tab being left would otherwise keep it, to bring back.
        const overlay = this.getById(id);
        const url = this.urlFor(overlay);
        const title = overlayTitle(overlay);

        // In a window (D): the record pops out into a window beside it.
        const owner = getOwner(this);
        if (canPopOut(owner)) {
            this.close(id);
            return popOut(owner, url, { title });
        }

        this.overlays = this.overlays.filter((open) => open !== overlay);

        const tab = this.workspace.openTab(url, title ? { title } : {});
        this.overlays = [...this.overlays, overlay];
        if (!tab) {
            return null;
        }
        // Back only to close it properly: its onClose hook and route listener.
        this.close(id);
        return tab;
    }

    /**
     * Gets the active tab key for an overlay.
     *
     * @method getActiveTab
     * @param {String} id - The overlay ID
     * @returns {String|null}
     */
    getActiveTab(id) {
        return this.activeTabs[id] || null;
    }

    /**
     * Generates a unique ID for an overlay.
     *
     * @private
     * @method #generateId
     * @returns {String}
     */
    #generateId() {
        return `overlay-${guidFor({})}`;
    }

    /**
     * Validates an overlay definition.
     *
     * @private
     * @method #validateDefinition
     * @param {OverlayDefinition} definition
     * @throws {Error} If the definition is invalid
     */
    #validateDefinition(definition) {
        if (!definition) {
            throw new Error('Overlay definition is required');
        }

        if (definition.tabs && definition.content) {
            throw new Error('Overlay definition cannot have both tabs and content');
        }

        if (!definition.tabs && !definition.content) {
            throw new Error('Overlay definition must have either tabs or content');
        }

        if (definition.tabs) {
            if (!Array.isArray(definition.tabs) || definition.tabs.length === 0) {
                throw new Error('Tabs must be a non-empty array');
            }

            for (const tab of definition.tabs) {
                if (!(tab.title || tab.label) || !(tab.component || tab.render)) {
                    throw new Error('Each tab must have (label or title), and (component or render) properties');
                }
            }
        }
    }

    /**
     * Syncs overlay state to route query parameters.
     *
     * @private
     * @method #syncToRoute
     * @param {OverlayDefinition} overlay
     */
    #syncToRoute(overlay) {
        if (!this.router) {
            return;
        }

        const queryParams = {
            panel_id: overlay.id,
        };

        if (overlay.tabs && this.activeTabs[overlay.id]) {
            queryParams.panel_tab = this.activeTabs[overlay.id];
        }

        this.router.transitionTo({ queryParams });
    }

    /**
     * Syncs active tab to route query parameters.
     *
     * @private
     * @method #syncTabToRoute
     * @param {OverlayDefinition} overlay
     * @param {String} tabKey
     */
    #syncTabToRoute(overlay, tabKey) {
        if (!this.router) {
            return;
        }

        this.router.transitionTo({
            queryParams: {
                panel_id: overlay.id,
                panel_tab: tabKey,
            },
        });
    }

    /**
     * Clears overlay state from route query parameters.
     *
     * @private
     * @method #clearFromRoute
     * @param {OverlayDefinition} overlay
     */
    #clearFromRoute(overlay) {
        if (!this.router) {
            return;
        }

        this.router.transitionTo({
            queryParams: {
                panel_id: null,
                panel_tab: null,
            },
        });
    }
}

/**
 * The title an overlay shows: its own, else its record's name.
 *
 * @param {OverlayDefinition} overlay
 * @returns {String|null}
 */
export function overlayTitle(overlay) {
    const resource = overlayResource(overlay);
    return overlay?.title ?? resource?.name ?? resource?.displayName ?? resource?.tracking ?? resource?.public_id ?? null;
}

/**
 * An overlay's record: its `resource` or `model`, else the first record among
 * its other keys (`panel.view` definitions keep it under e.g. `driver`).
 *
 * @param {OverlayDefinition} overlay
 * @returns {Object|null}
 */
export function overlayResource(overlay) {
    if (!overlay || typeof overlay !== 'object') {
        return null;
    }
    if (isModel(overlay.resource)) return overlay.resource;
    if (isModel(overlay.model)) return overlay.model;

    const found = Object.values(overlay).find((value) => isModel(value));
    return found ?? overlay.resource ?? overlay.model ?? null;
}
