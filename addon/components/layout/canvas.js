import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';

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
 */
export default class LayoutCanvasComponent extends Component {
    @service shell;
    @tracked centerWidth = 0;
    @tracked isCenterStacked = false;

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
