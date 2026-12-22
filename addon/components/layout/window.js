import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { later, next, schedule } from '@ember/runloop';
import { shellState } from '../../services/shell';
import { SPLIT_CLOSE_MS, isSplitPane, prefersReducedMotion, rootInstanceOf, warmSplitPane } from '../../utils/split-pane';
import { activeLock, hasMethod, moduleForPage, optionalService } from '../../utils/shell';
import { isSettingsRoute } from '../../utils/settings-page';
import { clearWindowControlsSlot, setWindowControlsSlot } from '../../utils/window-controls';
import { windowSkeletonView } from '../../utils/window-loading';
import { toggleSplitMaximized } from './canvas';
import windowDocsFor from '../../utils/window-docs';
import isPageSizedWindow from '../../utils/window-sizing';

/** How long a closing window takes to shrink and fade away, in ms (C2: windows open and close with motion). */
export const CLOSE_ANIMATION_MS = 150;

/** The longest a closed window stays out of sight waiting for the next page, in ms. */
export const NEXT_PAGE_TIMEOUT_MS = 4000;

/** The zone that fills the content area. The workspace stores it as no zone. */
export const MAXIMIZED = 'max';

/** How close to an edge of the content area a dragged title bar must be to snap there, in pixels. */
export const SNAP_EDGE = 48;

/**
 * The snap menu's zones, in its 4-column grid: halves and thirds, two thirds
 * and filling the area, the top and bottom halves, then the quarters.
 *
 * @type {Array<{zone: String, label: String}>}
 */
export const SNAP_ZONES = [
    { zone: 'left-half', label: 'Left half' },
    { zone: 'right-half', label: 'Right half' },
    { zone: 'left-third', label: 'Left third' },
    { zone: 'right-third', label: 'Right third' },
    { zone: 'left-two-thirds', label: 'Left two thirds' },
    { zone: 'right-two-thirds', label: 'Right two thirds' },
    { zone: 'center-third', label: 'Centre third' },
    { zone: MAXIMIZED, label: 'Fill the screen' },
    { zone: 'top-half', label: 'Top half' },
    { zone: 'bottom-half', label: 'Bottom half' },
    { zone: 'top-left', label: 'Top left quarter' },
    { zone: 'top-right', label: 'Top right quarter' },
    { zone: 'bottom-left', label: 'Bottom left quarter' },
    { zone: 'bottom-right', label: 'Bottom right quarter' },
];

/**
 * The zone a title bar dragged to `(x, y)` would snap to, or null away from
 * the edges. Left and right edges snap to halves, their top and bottom ends to
 * quarters; the top edge fills the area and the bottom edge takes the bottom half.
 *
 * @param {Number} x Pointer x, in the same frame as `rect`
 * @param {Number} y Pointer y
 * @param {{left: Number, top: Number, right: Number, bottom: Number}} rect The content area
 * @param {Number} [edge=SNAP_EDGE]
 * @returns {String|null}
 */
export function zoneAt(x, y, rect, edge = SNAP_EDGE) {
    const nearTop = y < rect.top + edge * 2;
    const nearBottom = y > rect.bottom - edge * 2;

    if (x < rect.left + edge) {
        return nearTop ? 'top-left' : nearBottom ? 'bottom-left' : 'left-half';
    }

    if (x > rect.right - edge) {
        return nearTop ? 'top-right' : nearBottom ? 'bottom-right' : 'right-half';
    }

    if (y > rect.bottom - edge) {
        return 'bottom-half';
    }

    return y < rect.top + edge ? MAXIMIZED : null;
}

/**
 * `Layout::Window` — the canvas page as a window (D) over the shared backdrop.
 *
 * The console wraps its outlet in it. A page whose layout carries
 * `{{window-claim}}` (tables, settings) gets the frame: a title bar with the
 * workspace tab's title and module, Minimize (–), Snap (▢, a menu of zones)
 * and Close (×), and the page in its body. Map pages claim nothing, so the
 * window stays bare and the backdrop takes the pointer.
 *
 * The window is the active workspace tab: its zone and minimized state are
 * `tab.window`. Dragging the title bar to an edge of the content area snaps
 * the window there; double-clicking it fills the area or restores the zone.
 * The page always renders in the same place, so framing it never re-renders it.
 *
 * ⧉ Split opens the command palette to pick a page for a second window beside
 * this one (C2, `tab.split`). While split, the window takes the left share and
 * does not snap; its bar offers ⇄ Swap and maximize instead.
 */
export default class LayoutWindowComponent extends Component {
    @service router;
    @service universe;
    @service docsPanel;

    @tracked isSnapMenuOpen = false;
    /** While the title bar is dragged: the pointer's offset from where the drag started, and the zone under it. */
    @tracked drag = null;

    /** While a new page is on its way: the skeleton the window shows for it, `table` or `form`. */
    @tracked loadingView = null;

    /** The zone a double-click fills from, to go back to. */
    lastZone = null;
    element = null;
    dragOrigin = null;
    #pageTransition = null;

    /** Whether the guide is open (📖 is pressed). */
    get isDocsOpen() {
        return this.docsPanel.isOpen;
    }

    /** 📖: open this page's guide beside the window (its registered docs, else the docs home), or close it. */
    @action toggleDocs() {
        if (this.docsPanel.isOpen) {
            this.docsPanel.close();
            return;
        }
        this.docsPanel.open(windowDocsFor(this.router.currentRouteName, this.router.currentRoute), { title: `${this.title} guide`, source: 'window-bar' });
    }

    constructor() {
        super(...arguments);
        if (!isSplitPane(getOwner(this)) && hasMethod(this.router, 'on')) {
            this.router.on('routeWillChange', this.pageWillChange);
            this.router.on('routeDidChange', this.pageDidChange);
        }
    }

    willDestroy() {
        super.willDestroy(...arguments);
        if (hasMethod(this.router, 'off')) {
            this.router.off('routeWillChange', this.pageWillChange);
            this.router.off('routeDidChange', this.pageDidChange);
        }
    }

    /**
     * The window is leaving for another page (another tab's, or a page opened
     * here): it shows that page's shape at once, framed, until the page arrives.
     * A sheet over the same list, a query change or the home map shows none.
     */
    pageWillChange = (transition) => {
        // Which tab the page leaves from: a page-sized page's zone is not the next page's (pageDidChange).
        this.#leavingTabId = this.workspace?.activeTab?.id ?? null;
        if (!shellState.isCanvas) {
            return;
        }
        const view = windowSkeletonView(transition, (name) => hasMethod(this.workspace, 'isHomeRoute') && this.workspace.isHomeRoute(name));
        if (!view) {
            return;
        }
        // An aborted or redirected transition draws nothing: settle with the last one started.
        this.#pageTransition = transition;
        this.loadingView = view;
        transition.finally?.(() => {
            if (this.#pageTransition === transition && !this.isDestroying && !this.isDestroyed) {
                this.#pageTransition = null;
                this.loadingView = null;
            }
        });
    };

    pageDidChange = (transition) => {
        this.#pageTransition = null;
        if (this.loadingView !== null && !this.isDestroying && !this.isDestroyed) {
            this.loadingView = null;
        }
        this.#releasePageSize(transition);
    };

    #leavingTabId = null;

    /**
     * A page that sizes its own window (the Orchestrator's step columns) leaves
     * its zone on the tab; the next page opened in that tab (Vehicles, say) is a
     * window of the usual size, filling the area, not the Orchestrator's column.
     */
    #releasePageSize(transition) {
        const tabId = this.#leavingTabId;
        this.#leavingTabId = null;
        const tab = this.workspace?.activeTab;
        const from = transition?.from?.name;
        const to = transition?.to?.name ?? this.router?.currentRouteName;
        if (!tab || tab.id !== tabId || tab.split || !tab.window?.zone || !hasMethod(this.workspace, 'snapTab')) {
            return;
        }
        if (isPageSizedWindow(from) && !isPageSizedWindow(to)) {
            this.workspace.snapTab(tab.id, null);
        }
    }

    /** A new page is on its way: its skeleton covers the body. */
    get isPageLoading() {
        return this.loadingView !== null;
    }

    /** The workspace service; none while the console is locked, which has no tabs to snap, split or close. */
    get workspace() {
        const owner = getOwner(this);
        return activeLock(owner) ? null : optionalService(owner, 'workspace');
    }

    get tab() {
        return this.workspace?.activeTab ?? null;
    }

    /** A page claims the frame (`window-claim`); a page on its way has it already, for its skeleton. */
    get isFramed() {
        return shellState.isCanvas && (shellState.hasWindow || this.isPageLoading) && !isSplitPane(getOwner(this));
    }

    get hasControls() {
        return this.tab !== null;
    }

    /** A second window beside this one (C2). */
    get isSplit() {
        return Boolean(this.tab?.split);
    }

    get isSplitMaximized() {
        return this.isSplit && shellState.splitMaximizedTabId === this.tab.id;
    }

    get commandPalette() {
        return optionalService(getOwner(this), 'command-palette');
    }

    get canSplit() {
        return !this.isSplit && !this.isRecord && hasMethod(this.workspace, 'openSplit') && hasMethod(this.commandPalette, 'openInSplit');
    }

    get zone() {
        return this.tab?.window?.zone ?? null;
    }

    /** A record popped out into a window of its own: it shows the record alone and can dock back. */
    get isRecord() {
        return this.isFramed && this.tab?.window?.record === true;
    }

    get canDock() {
        return this.isRecord && hasMethod(this.workspace, 'dockRecordWindow');
    }

    get isMinimized() {
        return this.isFramed && this.tab?.window?.minimized === true;
    }

    /**
     * The tab the window names: the focused one, at once. Its page may take a
     * moment to arrive; the bar shows it is loading (`isLoading`) and, for a
     * page of its own, the body its skeleton.
     */
    get shownTab() {
        return this.tab ?? this.workspace?.shownTab ?? null;
    }

    /** A tab's page, or a page opened here, is on its way. */
    get isLoading() {
        return this.workspace?.isSwitching === true || this.isPageLoading;
    }

    /** The home tab's window stays: it has no ×, unless × closes a split's first window. */
    get canClose() {
        return !this.tab?.isHome || this.isSplit;
    }

    get title() {
        if (this.shownTab?.title) {
            return this.shownTab.title;
        }

        // A locked console has no tabs: the page names itself through its crumbs.
        const owner = getOwner(this);
        return (activeLock(owner) && optionalService(owner, 'context-bar')?.crumbs?.at?.(-1)?.label) || '';
    }

    /**
     * The module the window's page belongs to. A tab keeps its module on a page no
     * module owns (see the workspace), but a settings page that no module owns
     * (Organization settings, Account) belongs to none: a tab that came from
     * System admin to Settings › Billing must not still say "System admin".
     */
    get module() {
        const tab = this.shownTab;
        if (!tab?.module) {
            return null;
        }
        if (isSettingsRoute(tab.route) && !moduleForPage(this.universe, this.router, { route: tab.route })) {
            return null;
        }
        return tab.module;
    }

    get color() {
        return this.shownTab?.color ?? null;
    }

    /** The page sizes this window itself (see utils/window-sizing): no snapping it by hand. */
    get isPageSized() {
        return !this.isSplit && isPageSizedWindow(this.router?.currentRouteName);
    }

    get snapZones() {
        const current = this.zone ?? MAXIMIZED;
        return SNAP_ZONES.map((entry) => ({ ...entry, isCurrent: entry.zone === current }));
    }

    get dragStyle() {
        return this.drag ? `translate(${this.drag.dx}px, ${this.drag.dy}px)` : null;
    }

    get dragZone() {
        return this.drag?.zone ?? null;
    }

    /** What the drop preview says, e.g. "Drop to fill the right half". */
    get dropLabel() {
        if (this.dragZone === MAXIMIZED) {
            return 'Drop to fill the screen';
        }
        const label =
            SNAP_ZONES.find((entry) => entry.zone === this.dragZone)?.label ??
            /* istanbul ignore next -- every zone zoneAt gives is in SNAP_ZONES, and the preview draws only with a zone */ '';
        return `Drop to fill the ${label.toLowerCase()}`;
    }

    /** Fading out on its way to closing. */
    @tracked isClosing = false;
    /**
     * Back on screen at once, neither fading nor rising: the split pane that
     * stood in for it has just gone. Until it next closes or minimizes, so its
     * open animation does not play again when this comes off.
     */
    @tracked isHandedOver = false;

    @action registerElement(element) {
        this.element = element;
    }

    /** The bar's slot for the page's own controls; set after this render, which may have read it. */
    @action registerControlsSlot(element) {
        next(() => {
            /* istanbul ignore else -- a window torn down before the next turn */
            if (!this.isDestroying && !this.isDestroyed && element.isConnected) {
                setWindowControlsSlot(getOwner(this), element);
            }
        });
    }

    @action unregisterControlsSlot(element) {
        // Read by this render too: let go of it after it.
        const owner = getOwner(this);
        next(() => clearWindowControlsSlot(owner, element));
    }

    @action minimize() {
        this.isSnapMenuOpen = false;
        this.isHandedOver = false;
        if (this.tab && hasMethod(this.workspace, 'minimizeTab')) {
            this.workspace.minimizeTab(this.tab.id);
        }
    }

    /**
     * Close the window, which closes its tab. With no tab left to show, go to
     * the module's own page, the map. In a split, × on the first window closes
     * that window alone: the second one's page takes the tab.
     *
     * The window leaves as one piece, frame and page together, shrinking as it
     * fades (window.css). It stays out of sight until the next page has arrived,
     * then that page's window opens with its own motion; a map page shows the
     * map that was behind it all along.
     */
    @action close() {
        const tab = this.tab;
        if (!tab || !hasMethod(this.workspace, 'closeTab') || this.isClosing) {
            return;
        }
        this.isHandedOver = false;

        if (this.isSplit) {
            return this.#closeSplitMain(tab);
        }

        const finish = () => this.#closeTab(tab);

        if (this.isFramed && !prefersReducedMotion()) {
            this.isClosing = true;
            later(this, () => this.#untilNextPage(finish), CLOSE_ANIMATION_MS);
            return;
        }

        return finish();
    }

    /**
     * Run `fn`, and bring the window back once the page it leads to has arrived:
     * when its transition completes, or after this render when it moves nowhere.
     */
    #untilNextPage(fn) {
        let moved = false;
        let revealed = false;
        const onWillChange = () => (moved = true);
        const reveal = () => {
            if (revealed) {
                return;
            }
            revealed = true;
            // Ember refuses to remove a listener that was never added.
            if (moved) {
                this.router.off?.('routeDidChange', reveal);
            }
            if (!this.isDestroying && !this.isDestroyed) {
                this.isClosing = false;
            }
        };

        const listens = hasMethod(this.router, 'on');
        if (listens) {
            this.router.on('routeWillChange', onWillChange);
        }

        let result;
        try {
            result = fn();
        } finally {
            if (listens) {
                this.router.off('routeWillChange', onWillChange);
            }
        }

        if (moved) {
            this.router.on('routeDidChange', reveal);
            later(this, reveal, NEXT_PAGE_TIMEOUT_MS);
        } else {
            schedule('afterRender', this, reveal);
        }
        return result;
    }

    /**
     * The first window of a split closes: the second window's page becomes the
     * tab's own. This window fades out while the split pane grows into the whole
     * area (canvas.css `is-split-closing-main`); then this window goes to the
     * pane's page out of sight, and once it has arrived the pane gives way to it
     * at once, so a window is on screen throughout.
     */
    #closeSplitMain(tab) {
        if (shellState.splitClosing) {
            return;
        }

        const split = tab.split;
        const animate = this.isFramed && !prefersReducedMotion();
        let settled = false;
        let listening = false;
        const settle = () => {
            if (settled) {
                return;
            }
            settled = true;
            if (listening) {
                this.router.off?.('routeDidChange', settle);
            }
            if (shellState.splitClosing === 'main') {
                shellState.splitClosing = null;
            }
            if (this.workspace.activeTab?.id === tab.id && this.workspace.activeTab.split) {
                this.workspace.closeSplit();
            }
            if (this.isDestroying || this.isDestroyed || !this.isClosing) {
                return;
            }
            this.isHandedOver = true;
            this.isClosing = false;
        };
        const handOver = () => {
            if (this.workspace.activeTab?.id !== tab.id || !this.workspace.activeTab.split) {
                return settle();
            }
            if (split.title && hasMethod(this.workspace, 'updateTab')) {
                this.workspace.updateTab(tab.id, { title: split.title });
            }
            if (!split.url || split.url === this.router.currentURL) {
                return settle();
            }
            if (hasMethod(this.router, 'on')) {
                this.router.on('routeDidChange', settle);
                listening = true;
            }
            later(this, settle, NEXT_PAGE_TIMEOUT_MS);
            try {
                this.router.transitionTo(split.url)?.catch?.(settle);
            } catch (_) {
                settle();
            }
        };

        if (animate) {
            this.isClosing = true;
            shellState.splitClosing = 'main';
            later(this, handOver, SPLIT_CLOSE_MS);
            return;
        }

        handOver();
    }

    #closeTab(tab) {
        const root = this.moduleRoute;
        this.workspace.closeTab(tab.id);
        if (!this.workspace.activeTab && root) {
            return this.router.transitionTo(root);
        }
    }

    /** The current module's route, e.g. `console.fleet-ops`: the longest menu route the page is under. */
    get moduleRoute() {
        const current = String(this.router.currentRouteName || '');
        let best = null;
        for (const item of this.universe?.headerMenuItems ?? []) {
            const route = item?.route;
            if (route && !item._isShortcut && (current === route || current.startsWith(`${route}.`)) && (!best || route.length > best.length)) {
                best = route;
            }
        }
        return best;
    }

    @action snap(zone) {
        this.isSnapMenuOpen = false;
        if (!this.tab || !hasMethod(this.workspace, 'snapTab')) {
            return;
        }

        const current = this.zone;
        if (current) {
            this.lastZone = current;
        }
        this.workspace.snapTab(this.tab.id, zone === MAXIMIZED ? null : zone);
    }

    /** Pick a page to open in a second window beside this one. */
    @action openSplit() {
        this.isSnapMenuOpen = false;
        // The pane boots while the page is picked, so it shows at once.
        warmSplitPane(rootInstanceOf(getOwner(this)));
        return this.commandPalette.openInSplit();
    }

    /** ↙ The record goes back over its list. */
    @action dockBack() {
        return this.workspace.dockRecordWindow(this.tab.id);
    }

    @action swapSplit() {
        return this.workspace.swapSplit();
    }

    @action toggleSplitMaximized() {
        toggleSplitMaximized(this.workspace);
    }

    /** Fill the area, or go back to the zone the window had before it was filled. Not while split. */
    @action toggleMaximized(event) {
        if (this.isSplit || this.isPageSized || event?.target?.closest?.('button')) {
            return;
        }

        this.snap(this.zone ? MAXIMIZED : (this.lastZone ?? MAXIMIZED));
    }

    @action toggleSnapMenu() {
        this.isSnapMenuOpen = !this.isSnapMenuOpen;
    }

    @action closeSnapMenu() {
        this.isSnapMenuOpen = false;
    }

    @action onSnapMenuKeydown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            this.isSnapMenuOpen = false;
            this.element?.querySelector('[data-test-window-snap]')?.focus();
        }
    }

    /** Closes the snap menu when the focus or a click leaves it. */
    @action onSnapMenuFocusOut(event) {
        const menu = event.currentTarget.closest('.fb-window-snap');
        if (!this.isSnapMenuOpen || menu.contains(event.relatedTarget)) {
            return;
        }

        // A focused item that a render removes fires focusout during that
        // render, where the menu's state cannot change: close it once it is over.
        next(() => {
            if (!this.isDestroying && !this.isDestroyed) {
                this.isSnapMenuOpen = false;
            }
        });
    }

    // ── Dragging the title bar ─────────────────────────────────────────

    @action startDrag(event) {
        // Not from a button, nor from a page's controls (they may be text, a field, a segment).
        if (event.button !== 0 || !this.tab || this.isSplit || this.isPageSized || event.target.closest('button, .fb-window-controls')) {
            return;
        }

        const area = this.element?.parentElement?.getBoundingClientRect();
        if (!area) {
            return;
        }

        this.isSnapMenuOpen = false;
        this.dragOrigin = { x: event.clientX, y: event.clientY, area };
        try {
            event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
            // A synthetic pointer (tests) has no capture to take; the drag works without it.
        }
    }

    @action moveDrag(event) {
        const origin = this.dragOrigin;
        if (!origin) {
            return;
        }

        const dx = event.clientX - origin.x;
        const dy = event.clientY - origin.y;
        if (!this.drag && Math.hypot(dx, dy) < 4) {
            return;
        }

        this.drag = { dx, dy, zone: zoneAt(event.clientX, event.clientY, origin.area) };
    }

    /** Drops the window: it snaps to the zone under the pointer, else springs back. */
    @action endDrag(event) {
        const zone = this.drag?.zone ?? null;
        this.cancelDrag(event);

        if (zone) {
            this.snap(zone);
        }
    }

    @action cancelDrag(event) {
        this.dragOrigin = null;
        this.drag = null;
        if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }
    }
}
