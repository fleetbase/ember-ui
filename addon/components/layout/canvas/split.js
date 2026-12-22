import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { later, schedule } from '@ember/runloop';
import { SPLIT_CLOSE_MS, bootSplitPane, destroySplitPane, parkSplitPane, prefersReducedMotion, rootInstanceOf } from '../../../utils/split-pane';
import { shellState } from '../../../services/shell';
import { isRecordOf } from '../../../utils/pop-out';
import { setWindowControlsSlot } from '../../../utils/window-controls';
import { setPaneCenterSlot } from '../../../utils/pane-center-slot';
import { registeredWindowSkeleton } from '../../../utils/window-loading';

/** How far one arrow key press moves the divider. */
export const SPLIT_KEY_STEP = 0.05;

/** Narrowest and widest share of the width the main pane may take (ember-core clamps to the same). */
export const SPLIT_LIMITS = { min: 0.25, max: 0.75 };

/** The divider's width: the gap between the panes. */
export const SPLIT_GAP = 10;

function clamp(ratio) {
    return Math.min(SPLIT_LIMITS.max, Math.max(SPLIT_LIMITS.min, ratio));
}

/**
 * `Layout::Canvas::Split` — the divider and the right window of a split view (C2).
 *
 * `Layout::Canvas` renders it while the active tab has a split
 * (`workspace.activeTab.split`); the canvas's own page's window takes the left
 * share, the map behind both. The right window's page has no map of its own.
 * The right pane is a second instance of the application, booted into the
 * pane's body (`utils/split-pane`): its links move its own router, and as it
 * moves, the split's `url` and `title` follow it, so the taskbar and a reload
 * find it where it was.
 *
 * A record popped out of the main window (↗ Pop out, D) is a page under the
 * main window's own: it fills the right window, and ↙ Dock back returns it to
 * the main window as a sheet over its list.
 *
 * The divider is a keyboard-operable separator: arrows move it by 5%, Home and
 * End go to the limits, and it can be dragged.
 *
 * `@boot` replaces `bootSplitPane(owner, element, url)` (tests).
 *
 * @class LayoutCanvasSplitComponent
 */
export default class LayoutCanvasSplitComponent extends Component {
    @service router;

    @tracked instance = null;
    @tracked isBooting = false;
    @tracked isNavigating = false;
    @tracked bootError = null;

    #router = null;
    #pending = null;
    #drag = null;
    #controlsSlot = null;
    #switchSlot = null;

    get split() {
        return this.args.split;
    }

    get workspace() {
        return this.args.workspace;
    }

    get isFocused() {
        return this.split?.focus === 'split';
    }

    /** The pane's own context bar: its crumbs name the pane. */
    get paneContextBar() {
        return this.instance && !this.instance.isDestroyed ? this.instance.lookup('service:context-bar') : null;
    }

    get title() {
        const crumbs = this.paneContextBar?.crumbs;
        const last = Array.isArray(crumbs) && crumbs.length ? crumbs[crumbs.length - 1] : null;
        return last?.tabTitle || last?.label || this.split?.title || this.split?.url || '';
    }

    /** The pane's page is on its way: booting, or moving to another page. */
    get isLoading() {
        return this.isBooting || this.isNavigating;
    }

    /** The shape the pane's skeleton takes: the one its page registered, a record's details, or a list. */
    get skeletonView() {
        const url = this.split?.url ?? '';
        const registered = registeredWindowSkeleton(this.#routeNameOf(url));
        if (registered) {
            return registered;
        }
        return /\/[a-z]+_[A-Za-z0-9]{6,}(?:[/?#]|$)/.test(url) ? 'panel' : 'table';
    }

    #routeNameOf(url) {
        if (!url || typeof this.router?.recognize !== 'function') {
            return null;
        }
        try {
            return this.router.recognize(url)?.name ?? null;
        } catch (_) {
            return null;
        }
    }

    get subtitle() {
        if (this.isLoading) return 'loading…';
        return this.isFocused ? 'focused' : null;
    }

    /** The right window holds a record of the main window's list: popped out, it can dock back. */
    get isRecord() {
        return isRecordOf(this.split?.url, this.workspace?.activeTab?.url);
    }

    get ratioPercent() {
        return Math.round((this.split?.ratio ?? 0.5) * 100);
    }

    get separatorLabel() {
        return `Resize panes, ${this.ratioPercent} / ${100 - this.ratioPercent}`;
    }

    willDestroy() {
        super.willDestroy(...arguments);
        this.#teardown();
    }

    // ── The pane instance ─────────────────────────────────────────────────

    @action async bootPane(element) {
        this.isBooting = true;
        this.bootError = null;

        try {
            // Boot once this render has finished, not inside it: the pane's instance builds its own
            // services as it boots (ember-intl sets its locale in its constructor), and a tracked
            // value set within the render that called `did-insert` is an assertion in development.
            await Promise.resolve();
            /* istanbul ignore if -- a pane torn down in the same tick it rendered */
            if (this.isDestroying || this.isDestroyed) {
                return;
            }
            const boot = this.args.boot ?? bootSplitPane;
            // A split saved before its page said what it opens as here (a map page as its table, say).
            const url = this.workspace?.splitUrlFor?.(this.split.url) ?? this.split.url;
            if (url !== this.split.url) {
                this.workspace?.updateSplit?.({ url });
            }
            const instance = await boot(rootInstanceOf(getOwner(this)), element, url);
            if (this.isDestroying || this.isDestroyed) {
                destroySplitPane(instance);
                return;
            }

            this.instance = instance;
            setWindowControlsSlot(instance, this.#controlsSlot);
            setPaneCenterSlot(instance, this.#switchSlot);
            this.#router = instance.lookup('service:router');
            this.#router.on('routeWillChange', this, this.paneRouteWillChange);
            this.#router.on('routeDidChange', this, this.paneRouteDidChange);
            this.paneRouteDidChange();
        } catch (error) {
            /* istanbul ignore else -- a pane torn down mid-boot */
            if (!this.isDestroying && !this.isDestroyed) {
                this.bootError = error?.message ?? String(error);
            }
        } finally {
            if (!this.isDestroying && !this.isDestroyed) {
                this.isBooting = false;
            }
        }
    }

    /** The pane is leaving for another page: its skeleton shows until the page arrives. */
    paneRouteWillChange(transition) {
        if (!transition?.to || transition.to.name === transition.from?.name) {
            return;
        }
        this.isNavigating = true;
        // An aborted or redirected transition draws nothing: settle with the last one started.
        this.#pending = transition;
        transition.finally?.(() => {
            if (this.#pending === transition && !this.isDestroying && !this.isDestroyed) {
                this.#pending = null;
                this.isNavigating = false;
            }
        });
    }

    /** The pane moved: the split keeps its URL now, and its title once the page has drawn its crumbs. */
    paneRouteDidChange() {
        this.#pending = null;
        this.isNavigating = false;
        const url = this.#router?.currentURL;
        if (typeof url === 'string' && url.startsWith('/')) {
            this.workspace?.updateSplit({ url });
        }

        schedule('afterRender', this, this.#saveTitle);
    }

    /** The split was pointed somewhere else (a swap, another split opened): take the pane there. */
    @action followUrl() {
        const url = this.split?.url;
        if (!this.#router || !url || this.#router.currentURL === url) {
            return;
        }

        this.#router.transitionTo(url);
    }

    #saveTitle() {
        if (this.isDestroying || this.isDestroyed || !this.split) {
            return;
        }

        const title = this.title;
        if (title && title !== this.split.title && title !== this.split.url) {
            this.workspace?.updateSplit({ title });
        }
    }

    /** The header's slot for the pane's page's own controls: drawn before the pane boots, which registers it. */
    @action registerControlsSlot(element) {
        this.#controlsSlot = element;
    }

    @action unregisterControlsSlot() {
        this.#controlsSlot = null;
    }

    /** The pane's place in the main top row's centre slot, lent to the pane's page for its view switch. */
    @action registerSwitchSlot(element) {
        this.#switchSlot = element;
        if (this.instance && !this.instance.isDestroyed) {
            setPaneCenterSlot(this.instance, element);
        }
    }

    @action unregisterSwitchSlot() {
        this.#switchSlot = null;
        if (this.instance && !this.instance.isDestroyed) {
            setPaneCenterSlot(this.instance, null);
        }
    }

    #teardown() {
        if (this.instance && !this.instance.isDestroyed) {
            setWindowControlsSlot(this.instance, null);
            setPaneCenterSlot(this.instance, null);
        }
        this.#router?.off('routeWillChange', this, this.paneRouteWillChange);
        this.#router?.off('routeDidChange', this, this.paneRouteDidChange);
        this.#router = null;
        // A booted pane is kept for the next split, out of the document (utils/split-pane).
        // Destroyed, the instance removes what it rendered later in the run loop;
        // clearing the element here first would make that teardown fail halfway.
        if (this.args.boot) {
            destroySplitPane(this.instance);
        } else {
            parkSplitPane(rootInstanceOf(getOwner(this)), this.instance);
        }
        this.instance = null;
    }

    // ── Pane controls ─────────────────────────────────────────────────────

    @action focusPane() {
        if (this.split && !this.isFocused) {
            this.workspace?.updateSplit({ focus: 'split' });
        }
    }

    /** ↗ The right window's page in a tab of its own; a record keeps to itself, in a record window. */
    @action openAsTab() {
        const split = this.split;
        if (this.isRecord && typeof this.workspace?.openRecordWindow === 'function') {
            this.workspace.closeSplit();
            return this.workspace.openRecordWindow(split.url, { title: this.title || /* istanbul ignore next -- a record has a URL, which names it when nothing else does */ undefined });
        }
        this.workspace?.openSplitAsTab();
    }

    /**
     * × closes the pane: it slides out while the main window grows into its
     * place (canvas.css `is-split-closing-split`), then the split is gone.
     */
    @action close() {
        const workspace = this.workspace;
        const tab = workspace?.activeTab;
        if (!this.split || shellState.splitClosing) {
            return;
        }

        if (prefersReducedMotion()) {
            return workspace?.closeSplit();
        }

        shellState.splitClosing = 'split';
        later(() => {
            if (shellState.splitClosing === 'split') {
                shellState.splitClosing = null;
            }
            // Only the tab whose split was closing, not one focused since.
            if (tab && workspace.activeTab?.id === tab.id && workspace.activeTab.split) {
                workspace.closeSplit();
            }
        }, SPLIT_CLOSE_MS);
    }

    /** ↙ The record goes back to the main window, as a sheet over its list. */
    @action dockBack() {
        const url = this.split?.url;
        /* istanbul ignore if -- ↙ is drawn only for a record, which has a URL */
        if (!url) {
            return;
        }

        this.workspace?.closeSplit();
        return this.router.transitionTo(url);
    }

    // ── The divider ───────────────────────────────────────────────────────

    #setRatio(ratio) {
        this.workspace?.updateSplit({ ratio: clamp(ratio) });
    }

    @action onSeparatorKeydown(event) {
        const ratio = this.split?.ratio ?? 0.5;
        const moves = {
            ArrowLeft: ratio - SPLIT_KEY_STEP,
            ArrowRight: ratio + SPLIT_KEY_STEP,
            Home: SPLIT_LIMITS.min,
            End: SPLIT_LIMITS.max,
        };

        if (!(event.key in moves)) {
            return;
        }

        event.preventDefault();
        this.#setRatio(moves[event.key]);
    }

    @action startDrag(event) {
        const separator = event.currentTarget;
        // The main window's share is measured from the content area's left edge, not the stage's: the stage spans the canvas.
        const content = separator.parentElement?.querySelector(':scope > .fb-canvas-stage > .fb-canvas-content');
        const pane = separator.nextElementSibling;
        if (!content || !pane) {
            return;
        }

        event.preventDefault();
        const left = content.getBoundingClientRect().left;
        const right = pane.getBoundingClientRect().right;
        this.#drag = { left, width: right - left - SPLIT_GAP };
        try {
            separator.setPointerCapture?.(event.pointerId);
        } catch {
            // A pointer the browser no longer tracks: the drag still follows moves over the divider.
        }
        separator.classList.add('is-dragging');
    }

    @action drag(event) {
        if (!this.#drag || this.#drag.width <= 0) {
            return;
        }

        this.#setRatio((event.clientX - this.#drag.left - SPLIT_GAP / 2) / this.#drag.width);
    }

    @action endDrag(event) {
        if (!this.#drag) {
            return;
        }

        this.#drag = null;
        try {
            event.currentTarget.releasePointerCapture?.(event.pointerId);
        } catch {
            // Not captured.
        }
        event.currentTarget.classList.remove('is-dragging');
    }
}
