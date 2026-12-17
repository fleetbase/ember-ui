import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { htmlSafe } from '@ember/template';
import { isSplitPane } from '../../utils/split-pane';
import { shellState } from '../../services/shell';
import { hasOwnSaveBar, isSettingsRoute } from '../../utils/settings-page';

/** The inset from the screen edge plus the gap kept between top-row bars. */
export const TOP_ROW_GAPS = 24;

/**
 * The narrowest a side bar of the top row can get before the centred item has to
 * move to its own row: the top bar with its search pill folded to an icon.
 */
export const TOP_ROW_MIN_SIDE = 280;

/** The most room the crumbs claim on the top row before the centred item gives way to them. */
export const TOP_ROW_MAX_SIDE = 440;

/** Beside the centred item's compact form the crumbs may be cut (ancestors first) down to this. */
export const TOP_ROW_CUT_SIDE = 320;

/** A bar's width with nothing capping it: what its contents would take. */
function naturalWidth(element) {
    if (!element) return 0;
    const capped = element.style.maxWidth;
    element.style.maxWidth = 'none';
    const width = Math.ceil(element.offsetWidth);
    element.style.maxWidth = capped;
    return width;
}

/**
 * `Layout::Canvas` — the canvas shell root: backdrop, content and chrome layers.
 *
 * Without a `<:backdrop>` block the backdrop layer renders
 * `Layout::Canvas::BackdropHost`, which shows the route's registered backdrop
 * (a live map) or the dot grid. While mounted it marks the `shell` service's
 * layout as `canvas`, so record panels render as sheets.
 *
 * The top row is the context bar (left), the centre slot (a page's view switch)
 * and the top bar (right). The canvas measures the centre slot and publishes its
 * width as `--fb-center-slot-width`, so the side bars stop short of it instead of
 * running under it. When the row is too narrow for all three, the canvas gets
 * `has-stacked-center`: the centred item drops to a row of its own and the
 * content inset grows to match.
 *
 * The page (backdrop and content) is in the stage. While the active workspace
 * tab has a split view (C2, `workspace.activeTab.split`), the stage stays whole,
 * its map behind everything: the page's window (`Layout::Window`) takes the
 * left share, and `Layout::Canvas::Split` renders the divider and the right
 * window, a second app instance without a map of its own. The page's window
 * bar swaps the two or maximizes its own. `@splitBoot` replaces how that
 * instance boots (tests).
 */
/**
 * Maximize the active tab's split (C2): its own window fills the area while the
 * split pane stays alive, hidden. Again to restore. Kept per tab.
 *
 * @param {Object} workspace The workspace service
 */
export function toggleSplitMaximized(workspace) {
    const tabId = workspace?.activeTab?.id ?? null;
    shellState.splitMaximizedTabId = tabId !== null && shellState.splitMaximizedTabId === tabId ? null : tabId;
}

export default class LayoutCanvasComponent extends Component {
    @service shell;
    @service router;
    @service docsPanel;
    @tracked centerWidth = 0;
    /** The top row's centre slot, where a split pane's view switch goes too. */
    @tracked centerSlot = null;
    @tracked isCenterStacked = false;
    @tracked isCenterCompact = false;

    /** The centred item's width in full and in its compact form, as last measured. */
    fullCenterWidth = 0;
    compactCenterWidth = 0;

    resizeObserver = null;

    constructor() {
        super(...arguments);
        this.shell.canvasDidMount();
        if (!this.isPane) {
            this.docsPanel.besideHost = this;
        }
    }

    willDestroy() {
        super.willDestroy(...arguments);
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        this.shell.canvasWillUnmount();
        if (this.docsPanel.besideHost === this) {
            this.docsPanel.besideHost = null;
        }
    }

    /** The taskbar workspace, when ember-core provides one. */
    /** Focus mode (E4, `Layout::Canvas::FocusMode`): the chrome steps aside. */
    get isFocusMode() {
        return this.shell.isFocusMode;
    }

    /**
     * A settings page (B1): the page sits beside the module's settings rail as a
     * column of cards, and `Layout::Canvas::SettingsBar` tracks its changes.
     */
    get isSettingsPage() {
        return isSettingsRoute(this.router.currentRouteName);
    }

    /** The unsaved-changes bar, unless the page's scope keeps its own save bars (System admin's). */
    get showsSettingsBar() {
        return this.isSettingsPage && !hasOwnSaveBar(this.router.currentRouteName);
    }

    get workspace() {
        return getOwner(this)?.lookup('service:workspace') ?? null;
    }

    /**
     * The active tab's split view (C2), `{ url, title, ratio, focus }`, or null.
     * A canvas inside a split pane never splits again.
     */
    /** A split pane's page (C2) shares the main canvas's map, so it has no backdrop of its own. */
    get isPane() {
        return isSplitPane(getOwner(this));
    }

    get hasBackdrop() {
        return !this.isPane;
    }

    get split() {
        if (this.isPane) {
            return null;
        }

        return this.workspace?.activeTab?.split ?? null;
    }

    get isSplit() {
        return this.split !== null;
    }

    /** The split is kept, and its pane stays alive, but the tab's own page has the canvas. */
    get isMaximized() {
        const tabId = shellState.splitMaximizedTabId;
        return this.isSplit && tabId !== null && tabId === this.workspace?.activeTab?.id;
    }

    /** Which window of the split is closing, `main` or `split`: the other grows into its place. */
    get splitClosing() {
        return this.isSplit ? shellState.splitClosing : null;
    }

    /** The guide (📖) is open beside the page's window, as the split's right window. */
    get isDocsBeside() {
        return !this.isPane && !this.isSplit && this.docsPanel.isOpen;
    }

    /** The main pane's share of the width, for the stage's CSS. */
    get splitStyle() {
        if (this.isDocsBeside) {
            return htmlSafe('--fb-split-ratio: 0.62;');
        }
        if (!this.isSplit) {
            return null;
        }

        return htmlSafe(`--fb-split-ratio: ${this.split.ratio};`);
    }

    get isMainFocused() {
        return this.split?.focus !== 'split';
    }

    @action focusMain() {
        if (this.split && this.split.focus !== 'main') {
            this.workspace.updateSplit({ focus: 'main' });
        }
    }

    @action swapSplit() {
        this.workspace?.swapSplit();
    }

    @action toggleMaximized() {
        toggleSplitMaximized(this.workspace);
    }

    get centerWidthPx() {
        return this.centerWidth ? `${this.centerWidth}px` : null;
    }

    @action registerCenterSlot(slot) {
        this.centerSlot = slot;
        const canvas = slot.parentElement;
        const measure = () => this.measureTopRow(canvas, slot);
        measure();

        /* istanbul ignore if -- ResizeObserver exists in every browser this suite runs in; the guard is for FastBoot/SSR */
        if (typeof ResizeObserver === 'undefined') return;

        this.resizeObserver = new ResizeObserver(() => requestAnimationFrame(measure));
        this.resizeObserver.observe(canvas);
        this.resizeObserver.observe(slot);
    }

    /**
     * Lay out the top row. The crumbs keep the room they need (up to
     * `TOP_ROW_MAX_SIDE`); short of it the centred item takes its compact form
     * (`has-compact-center`: the dashboard bar's buttons fold to icons), beside
     * which the crumbs may be cut down to `TOP_ROW_CUT_SIDE`; only when that
     * still does not fit does it drop to a row of its own.
     */
    measureTopRow(canvas, slot) {
        /* istanbul ignore if -- a frame queued in the same turn the canvas goes away */
        if (this.isDestroying || this.isDestroyed) return;

        const width = Math.ceil(slot.offsetWidth);
        if (this.isCenterCompact) {
            this.compactCenterWidth = width;
        } else {
            this.fullCenterWidth = width;
        }

        const crumbs = Math.max(TOP_ROW_MIN_SIDE, naturalWidth(canvas.querySelector('.fb-context-bar')));
        const fits = (centerWidth, need) => canvas.clientWidth / 2 - centerWidth / 2 - TOP_ROW_GAPS >= need;
        let compact = false;
        let stacked = false;
        if (width > 0 && !fits(this.fullCenterWidth, Math.min(crumbs, TOP_ROW_MAX_SIDE))) {
            // The compact form is measured the frame after it is first tried.
            if (!this.compactCenterWidth || fits(this.compactCenterWidth, Math.min(crumbs, TOP_ROW_CUT_SIDE))) {
                compact = true;
            } else {
                stacked = true;
            }
        }

        if (width !== this.centerWidth) {
            this.centerWidth = width;
        }
        if (compact !== this.isCenterCompact) {
            this.isCenterCompact = compact;
        }
        if (stacked !== this.isCenterStacked) {
            this.isCenterStacked = stacked;
        }
        // The compact form is measured the frame after it is first tried. Ask for that frame:
        // a centred item whose compact form is no narrower resizes nothing, so the observer
        // would never call back and the row would stay compact even though it does not fit.
        if (compact && !this.compactCenterWidth) {
            requestAnimationFrame(() => this.measureTopRow(canvas, slot));
        }
    }
}
