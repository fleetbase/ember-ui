import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { htmlSafe } from '@ember/template';
import { isSplitPane } from '../../utils/split-pane';
import { isSettingsRoute } from '../../utils/settings-page';

/** The inset from the screen edge plus the gap kept between top-row bars. */
export const TOP_ROW_GAPS = 24;

/**
 * The narrowest a side bar of the top row can get before the centred item has to
 * move to its own row: the top bar with its search pill folded to an icon.
 */
export const TOP_ROW_MIN_SIDE = 280;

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
 * tab has a split view (C2, `workspace.activeTab.split`), the stage becomes the
 * left pane, with a header to swap the panes or maximize this one, and
 * `Layout::Canvas::Split` renders the divider and the right pane, a second app
 * instance. `@splitBoot` replaces how that instance boots (tests).
 */
export default class LayoutCanvasComponent extends Component {
    @service shell;
    @service router;
    @tracked centerWidth = 0;
    @tracked isCenterStacked = false;

    /** The tab whose split pane is hidden, its own page taking the canvas (the split is kept). */
    @tracked maximizedTabId = null;

    resizeObserver = null;

    constructor() {
        super(...arguments);
        this.shell.canvasDidMount();
    }

    willDestroy() {
        super.willDestroy(...arguments);
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        this.shell.canvasWillUnmount();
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

    get workspace() {
        return getOwner(this)?.lookup('service:workspace') ?? null;
    }

    /**
     * The active tab's split view (C2), `{ url, title, ratio, focus }`, or null.
     * A canvas inside a split pane never splits again.
     */
    get split() {
        if (isSplitPane(getOwner(this))) {
            return null;
        }

        return this.workspace?.activeTab?.split ?? null;
    }

    get isSplit() {
        return this.split !== null;
    }

    /** The split is kept, and its pane stays alive, but the tab's own page has the canvas. */
    get isMaximized() {
        return this.isSplit && this.maximizedTabId !== null && this.maximizedTabId === this.workspace?.activeTab?.id;
    }

    /** The main pane's share of the width, for the stage's CSS. */
    get splitStyle() {
        if (!this.isSplit) {
            return null;
        }

        return htmlSafe(`--fb-split-ratio: ${this.split.ratio};`);
    }

    get mainTitle() {
        return this.workspace?.activeTab?.title ?? '';
    }

    get mainColor() {
        const color = this.workspace?.activeTab?.color;
        return color ? htmlSafe(`background-color: ${color};`) : null;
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
        this.maximizedTabId = this.isMaximized ? null : (this.workspace?.activeTab?.id ?? null);
    }

    get centerWidthPx() {
        return this.centerWidth ? `${this.centerWidth}px` : null;
    }

    @action registerCenterSlot(slot) {
        const canvas = slot.parentElement;
        const measure = () => this.measureTopRow(canvas, slot);
        measure();

        /* istanbul ignore if -- ResizeObserver exists in every browser this suite runs in; the guard is for FastBoot/SSR */
        if (typeof ResizeObserver === 'undefined') return;

        this.resizeObserver = new ResizeObserver(() => requestAnimationFrame(measure));
        this.resizeObserver.observe(canvas);
        this.resizeObserver.observe(slot);
    }

    measureTopRow(canvas, slot) {
        /* istanbul ignore if -- a frame queued in the same turn the canvas goes away */
        if (this.isDestroying || this.isDestroyed) return;

        const width = Math.ceil(slot.offsetWidth);
        const side = canvas.clientWidth / 2 - width / 2 - TOP_ROW_GAPS;
        const stacked = width > 0 && side < TOP_ROW_MIN_SIDE;

        if (width !== this.centerWidth) {
            this.centerWidth = width;
        }
        if (stacked !== this.isCenterStacked) {
            this.isCenterStacked = stacked;
        }
    }
}
